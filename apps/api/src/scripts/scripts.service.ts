import { Injectable, NotFoundException, BadRequestException, Logger } from '@nestjs/common';
import { IntExt, Prisma, TimeOfDay } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { ScreenplayParserService, ParsedScene } from './screenplay-parser.service';
import { matchScenes } from './scene-matching';
import { CARRY_OVER_INCLUDE, CarryRows, carryOverRows, changeFlagFor } from '../scenes/scene-keys.service';
import { ActivityService } from '../activity/activity.service';
import { UpdateScriptDto } from './dto/update-script.dto';
import { v4 as uuidv4 } from 'uuid';

type Tx = Prisma.TransactionClient;

/** Interactive-transaction budget for writing one script version's scenes. */
const INGEST_TIMEOUT_MS = 30_000;

function mergeRows(into: CarryRows, rows: CarryRows) {
    into.children.push(...rows.children);
    into.assets.push(...rows.assets);
    into.characters.push(...rows.characters);
    into.departmentNotes.push(...rows.departmentNotes);
}

@Injectable()
export class ScriptsService {
    private readonly logger = new Logger(ScriptsService.name);

    constructor(
        private readonly prisma: PrismaService,
        private readonly storage: StorageService,
        private readonly parser: ScreenplayParserService,
        private readonly activity: ActivityService,
    ) { }

    async uploadScript(
        productionId: string,
        file: Express.Multer.File,
        versionLabel: string,
        userId: string,
    ): Promise<any> {
        // Find the previous script to link as diffFrom
        const prevScript = await this.prisma.script.findFirst({
            where: { productionId },
            orderBy: { uploadedAt: 'desc' },
        });

        // Store PDF in R2
        const fileId = uuidv4();
        const storageKey = `productions/${productionId}/scripts/${fileId}.pdf`;

        await this.storage.putObject(storageKey, file.buffer, 'application/pdf');

        // Create the Script record
        const script = await this.prisma.script.create({
            data: {
                productionId,
                versionLabel,
                filename: file.originalname,
                storageKey,
                uploadedBy: userId,
                diffFromId: prevScript?.id ?? null,
            },
        });

        const parsed = await this.parser.parse(file.buffer);
        for (const w of parsed.warnings) this.logger.warn(`"${versionLabel}": ${w}`);

        let suggestedMatches = 0;
        if (parsed.scenes.length > 0) {
            ({ suggestedMatches } = await this.prisma.$transaction(
                (tx) => this.ingestScenes(tx, script, parsed.scenes),
                { timeout: INGEST_TIMEOUT_MS },
            ));
        }

        // Count flagged scenes for activity log metadata
        const flaggedSceneCount = await this.prisma.scene.count({
            where: { scriptId: script.id, changeFlag: { not: 'NONE' }, deletedAt: null },
        });

        await this.activity.logSafe({
            productionId,
            entityType: 'SCRIPT',
            entityId: script.id,
            entityName: versionLabel,
            action: flaggedSceneCount > 0 ? 'FLAGGED' : 'UPLOADED',
            actorId: userId,
            metadata: { versionLabel, flaggedSceneCount, parseWarningCount: parsed.warnings.length },
        });

        return {
            ...script,
            scenesCreated: parsed.scenes.length,
            scenesNeedingNumberReview: parsed.scenes.filter((s) => s.sceneNumberNeedsReview).length,
            scenesWithSuggestedMatch: suggestedMatches,
            omittedSceneNumbers: parsed.omitted,
            parseWarnings: parsed.warnings,
            isFirstScript: prevScript === null,
        };
    }

    /**
     * Create one script version's scenes, each attached to its logical scene
     * (SceneKey), with change flags and breakdown carried over from the previous
     * version. Scenes that only resemble an earlier one get a suggested match for
     * an AD to confirm. See scene-matching.ts for the matching rules.
     */
    private async ingestScenes(
        tx: Tx,
        script: { id: string; productionId: string; diffFromId: string | null },
        parsed: ParsedScene[],
    ): Promise<{ suggestedMatches: number }> {
        const { productionId } = script;
        const prevScenes = script.diffFromId
            ? await tx.scene.findMany({
                where: { scriptId: script.diffFromId, deletedAt: null, parentSceneId: null },
                include: CARRY_OVER_INCLUDE,
            })
            : [];
        const prevByKey = new Map(prevScenes.map((p) => [p.sceneKeyId, p]));
        const keys = await tx.sceneKey.findMany({ where: { productionId }, select: { id: true, canonicalNumber: true } });
        const keysByNumber = new Map(keys.filter((k) => k.canonicalNumber).map((k) => [k.canonicalNumber!, k.id]));
        const numberOfKey = new Map(keys.map((k) => [k.id, k.canonicalNumber]));

        const matches = matchScenes(parsed, keysByNumber, prevScenes);

        // Renumbered scenes: the logical scene takes its new number. A key that held
        // that number gives it up (its scene was renumbered too, or cut).
        const renames = new Map<string, string>(); // keyId -> new number
        parsed.forEach((s, i) => {
            const m = matches[i];
            if (m.kind === 'exact' && !s.sceneNumberNeedsReview && numberOfKey.get(m.sceneKeyId) !== s.sceneNumber) {
                renames.set(m.sceneKeyId, s.sceneNumber);
            }
        });
        const targets = new Set(renames.values());
        const released = keys.filter((k) => k.canonicalNumber && targets.has(k.canonicalNumber) && !renames.has(k.id)).map((k) => k.id);
        for (const id of [...renames.keys(), ...released]) {
            const n = numberOfKey.get(id);
            if (n && keysByNumber.get(n) === id) keysByNumber.delete(n);
        }
        for (const [id, n] of renames) keysByNumber.set(n, id);

        const newKeys: { id: string; productionId: string; canonicalNumber: string | null }[] = [];
        const placed = new Set<string>(); // logical scenes present (or possibly present) in this version
        const scenes: Prisma.SceneCreateManyInput[] = [];
        const carried: CarryRows = { children: [], assets: [], characters: [], departmentNotes: [] };
        const parsedCharacters: { sceneId: string; names: string[] }[] = [];

        parsed.forEach((s, i) => {
            const match = matches[i];
            let sceneKeyId: string;
            if (match.kind === 'number' || match.kind === 'exact') {
                sceneKeyId = match.sceneKeyId;
            } else {
                sceneKeyId = uuidv4();
                const canonicalNumber = !s.sceneNumberNeedsReview && !keysByNumber.has(s.sceneNumber) ? s.sceneNumber : null;
                newKeys.push({ id: sceneKeyId, productionId, canonicalNumber });
                if (canonicalNumber) keysByNumber.set(canonicalNumber, sceneKeyId);
            }
            placed.add(sceneKeyId);
            if (match.kind === 'suggested') placed.add(match.sceneKeyId);

            const prev = match.kind === 'number' || match.kind === 'exact' ? prevByKey.get(sceneKeyId) : undefined;
            const id = uuidv4();
            scenes.push({
                id,
                scriptId: script.id,
                productionId,
                sceneKeyId,
                suggestedSceneKeyId: match.kind === 'suggested' ? match.sceneKeyId : null,
                suggestedMatchScore: match.kind === 'suggested' ? match.score : null,
                sceneNumber: s.sceneNumber,
                sceneNumberNeedsReview: s.sceneNumberNeedsReview,
                intExt: s.intExt as IntExt,
                scriptedLocationName: s.scriptedLocationName,
                timeOfDay: s.timeOfDay as TimeOfDay,
                sceneText: s.sceneText || null,
                changeFlag: changeFlagFor({ ...s, sceneText: s.sceneText || null }, prev, !!script.diffFromId),
                setId: prev?.setId ?? null,
                synopsis: prev?.synopsis ?? null,
                notes: prev?.notes ?? null,
                pageCount: prev?.pageCount ?? null,
                wizardStatus: prev?.wizardStatus ?? 'PENDING',
            });
            parsedCharacters.push({ sceneId: id, names: s.characters });
            if (prev) mergeRows(carried, carryOverRows(prev, id, script.id));
        });

        // Logical scenes in the previous version with no counterpart here were cut.
        for (const prev of prevScenes.filter((p) => !placed.has(p.sceneKeyId))) {
            const id = uuidv4();
            scenes.push({
                id,
                scriptId: script.id,
                productionId,
                sceneKeyId: prev.sceneKeyId,
                sceneNumber: prev.sceneNumber,
                sceneNumberNeedsReview: prev.sceneNumberNeedsReview,
                intExt: prev.intExt,
                scriptedLocationName: prev.scriptedLocationName,
                timeOfDay: prev.timeOfDay,
                sceneText: prev.sceneText,
                changeFlag: 'OMITTED',
                setId: prev.setId,
                synopsis: prev.synopsis,
                notes: prev.notes,
                pageCount: prev.pageCount,
                wizardStatus: prev.wizardStatus,
            });
            mergeRows(carried, carryOverRows(prev, id, script.id, false));
        }

        const { newCharacters, joins } = await this.resolveParsedCharacters(tx, productionId, parsedCharacters);

        const renumbered = [...renames.keys(), ...released];
        if (renumbered.length) await tx.sceneKey.updateMany({ where: { id: { in: renumbered } }, data: { canonicalNumber: null } });
        for (const [id, canonicalNumber] of renames) {
            await tx.sceneKey.update({ where: { id }, data: { canonicalNumber } });
            await tx.continuityEvent.updateMany({ where: { sceneKeyId: id }, data: { sceneNumber: canonicalNumber } });
        }
        if (newKeys.length) await tx.sceneKey.createMany({ data: newKeys });
        if (newCharacters.length) await tx.character.createMany({ data: newCharacters });
        await tx.scene.createMany({ data: [...scenes, ...carried.children] });
        const characterJoins = [...carried.characters, ...joins];
        if (characterJoins.length) await tx.sceneCharacter.createMany({ data: characterJoins, skipDuplicates: true });
        if (carried.assets.length) await tx.sceneAsset.createMany({ data: carried.assets, skipDuplicates: true });
        if (carried.departmentNotes.length) await tx.sceneDepartmentNote.createMany({ data: carried.departmentNotes, skipDuplicates: true });

        const count = (kind: string) => matches.filter((m) => m.kind === kind).length;
        this.logger.log(
            `Script ${script.id}: ${parsed.length} scenes (${count('number')} by number, ${count('exact')} by text, ` +
            `${count('suggested')} suggested, ${count('none')} new), ${scenes.length - parsed.length} omitted, ` +
            `${newCharacters.length} new characters`,
        );
        return { suggestedMatches: count('suggested') };
    }

    /**
     * Map parsed character names to Character rows, matching existing ones
     * case-insensitively. Characters an AD deleted are not recreated.
     */
    private async resolveParsedCharacters(
        tx: Tx,
        productionId: string,
        parsed: { sceneId: string; names: string[] }[],
    ): Promise<{
        newCharacters: { id: string; productionId: string; name: string }[];
        joins: { sceneId: string; characterId: string }[];
    }> {
        const key = (name: string) => name.trim().replace(/\s+/g, ' ').toUpperCase();
        const existing = await tx.character.findMany({
            where: { productionId },
            select: { id: true, name: true, deletedAt: true },
            orderBy: { createdAt: 'asc' },
        });

        const byKey = new Map<string, string | null>(); // null = deleted, don't recreate
        for (const c of existing) {
            const k = key(c.name);
            if (!byKey.has(k) || (byKey.get(k) === null && !c.deletedAt)) byKey.set(k, c.deletedAt ? null : c.id);
        }

        const newCharacters: { id: string; productionId: string; name: string }[] = [];
        const joins: { sceneId: string; characterId: string }[] = [];
        for (const { sceneId, names } of parsed) {
            for (const name of names) {
                const k = key(name);
                if (!byKey.has(k)) {
                    const id = uuidv4();
                    newCharacters.push({ id, productionId, name: name.trim() });
                    byKey.set(k, id);
                }
                const id = byKey.get(k);
                if (id) joins.push({ sceneId, characterId: id });
            }
        }
        return { newCharacters, joins };
    }

    async listScripts(productionId: string): Promise<any[]> {
        const scripts = await this.prisma.script.findMany({
            where: { productionId },
            orderBy: { uploadedAt: 'desc' },
            include: {
                _count: {
                    select: { scenes: { where: { deletedAt: null } } },
                },
            },
        });

        const uploaderIds = [...new Set(scripts.map((s) => s.uploadedBy))];
        const uploaders = await this.prisma.user.findMany({
            where: { id: { in: uploaderIds } },
            select: { id: true, name: true, email: true },
        });
        const uploaderMap = Object.fromEntries(uploaders.map((u) => [u.id, u]));

        const scriptsWithFlags = await Promise.all(scripts.map(async (s) => {
            const unreviewedFlags = await this.prisma.scene.count({
                where: { scriptId: s.id, deletedAt: null, changeFlag: { not: 'NONE' }, changeReviewed: false }
            });
            return {
                ...s,
                unreviewedFlags,
            };
        }));

        return scriptsWithFlags.map((s, idx) => ({
            ...s,
            uploader: uploaderMap[s.uploadedBy] ?? null,
            isCurrent: idx === 0,
        }));
    }

    async getScript(productionId: string, scriptId: string): Promise<any> {
        const script = await this.prisma.script.findFirst({
            where: { id: scriptId, productionId },
            include: {
                _count: {
                    select: { scenes: { where: { deletedAt: null } } },
                },
            },
        });

        if (!script) throw new NotFoundException('Script not found');

        const uploader = await this.prisma.user.findUnique({
            where: { id: script.uploadedBy },
            select: { id: true, name: true, email: true },
        });

        return { ...script, uploader };
    }

    async getScriptUrl(
        productionId: string,
        scriptId: string,
    ): Promise<{ url: string }> {
        const script = await this.prisma.script.findFirst({
            where: { id: scriptId, productionId },
        });

        if (!script) throw new NotFoundException('Script not found');

        const url = await this.storage.getPresignedGetUrl(script.storageKey, 60 * 60);

        return { url };
    }

    async updateScript(
        productionId: string,
        scriptId: string,
        dto: UpdateScriptDto,
    ): Promise<any> {
        await this.prisma.script.findFirstOrThrow({
            where: { id: scriptId, productionId },
        });

        return this.prisma.script.update({
            where: { id: scriptId },
            data: dto,
        });
    }

    /**
     * Re-parse every script in a production with the current parser and rebuild
     * its scenes and scene keys from scratch, oldest version first. For scripts
     * uploaded before the parser could read their scene numbers. Refuses if any
     * scene already carries breakdown work, which a rebuild would discard.
     */
    async rebuildProductionScenes(productionId: string): Promise<{ versionLabel: string; scenes: number; needsReview: number; suggested: number }[]> {
        const scripts = await this.prisma.script.findMany({ where: { productionId }, orderBy: { uploadedAt: 'asc' } });
        const inProduction = { scene: { productionId } };
        const [assets, notes, scheduled, edited] = await Promise.all([
            this.prisma.sceneAsset.count({ where: inProduction }),
            this.prisma.sceneDepartmentNote.count({ where: inProduction }),
            this.prisma.sceneSchedule.count({ where: inProduction }),
            this.prisma.scene.count({
                where: {
                    productionId,
                    OR: [{ setId: { not: null } }, { synopsis: { not: null } }, { notes: { not: null } }, { pageCount: { not: null } }, { parentSceneId: { not: null } }],
                },
            }),
        ]);
        if (assets + notes + scheduled + edited > 0) {
            throw new BadRequestException(
                `Production has breakdown work on its scenes (${assets} asset links, ${notes} department notes, ` +
                `${scheduled} scheduled, ${edited} edited scenes); rebuilding would discard it.`,
            );
        }

        const parsedByScript = new Map<string, ParsedScene[]>();
        for (const script of scripts) {
            const parsed = await this.parser.parse(await this.storage.getObject(script.storageKey));
            parsedByScript.set(script.id, parsed.scenes);
        }

        return this.prisma.$transaction(async (tx) => {
            await tx.sceneCharacter.deleteMany({ where: inProduction });
            await tx.scene.deleteMany({ where: { productionId } });
            await tx.sceneKey.deleteMany({ where: { productionId } });

            const summary: { versionLabel: string; scenes: number; needsReview: number; suggested: number }[] = [];
            for (const script of scripts) {
                const parsed = parsedByScript.get(script.id)!;
                const { suggestedMatches } = parsed.length ? await this.ingestScenes(tx, script, parsed) : { suggestedMatches: 0 };
                summary.push({
                    versionLabel: script.versionLabel,
                    scenes: parsed.length,
                    needsReview: parsed.filter((s) => s.sceneNumberNeedsReview).length,
                    suggested: suggestedMatches,
                });
            }

            // Continuity events find their scene again by number.
            const events = await tx.continuityEvent.findMany({ where: { asset: { productionId } }, select: { id: true, sceneNumber: true } });
            for (const e of events) {
                const key = await tx.sceneKey.findUnique({ where: { productionId_canonicalNumber: { productionId, canonicalNumber: e.sceneNumber } } });
                await tx.continuityEvent.update({ where: { id: e.id }, data: { sceneKeyId: key?.id ?? null } });
            }
            return summary;
        }, { timeout: INGEST_TIMEOUT_MS * Math.max(1, scripts.length) });
    }

    async deleteScript(productionId: string, scriptId: string): Promise<void> {
        const script = await this.prisma.script.findFirst({
            where: { id: scriptId, productionId },
        });
        if (!script) throw new NotFoundException('Script not found');

        // Collect all scene IDs for this script
        const scenes = await this.prisma.scene.findMany({
            where: { scriptId },
            select: { id: true },
        });
        const sceneIds = scenes.map((s) => s.id);

        // Tear down in FK order inside a transaction:
        // SceneCharacter → SceneAsset → Scene → Script
        await this.prisma.$transaction([
            this.prisma.sceneCharacter.deleteMany({ where: { sceneId: { in: sceneIds } } }),
            this.prisma.sceneAsset.deleteMany({ where: { sceneId: { in: sceneIds } } }),
            this.prisma.sceneDepartmentNote.deleteMany({ where: { sceneId: { in: sceneIds } } }),
            this.prisma.scene.deleteMany({ where: { scriptId } }),
            this.prisma.script.delete({ where: { id: scriptId } }),
            // Logical scenes that only existed in this version.
            this.prisma.sceneKey.deleteMany({ where: { productionId, scenes: { none: {} } } }),
        ]);

        // Remove the PDF from R2 (best effort — don't fail the request if this errors)
        try {
            await this.storage.deleteObject(script.storageKey);
        } catch (err: any) {
            this.logger.warn(`Could not remove script file from storage: ${err.message}`);
        }
    }
}
