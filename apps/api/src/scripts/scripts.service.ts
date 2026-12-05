import { Injectable, NotFoundException, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { ScreenplayParserService } from './screenplay-parser.service';
import { ActivityService } from '../activity/activity.service';
import { UpdateScriptDto } from './dto/update-script.dto';
import { v4 as uuidv4 } from 'uuid';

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
        const parsedScenes = parsed.scenes;
        for (const w of parsed.warnings) this.logger.warn(`"${versionLabel}": ${w}`);

        if (parsedScenes.length > 0) {
            this.logger.log(
                `Parsed ${parsedScenes.length} scenes from "${versionLabel}"`,
            );

            // Fetch previous scenes if this is a new version
            let prevScenes: any[] = [];
            if (prevScript) {
                prevScenes = await this.prisma.scene.findMany({
                    where: { scriptId: prevScript.id, deletedAt: null, parentSceneId: null },
                    include: {
                        assetAssignments: true,
                        characters: true,
                        children: {
                            include: {
                                assetAssignments: true,
                                characters: true,
                            }
                        }
                    }
                });
            }

            const prevScenesMap = new Map(prevScenes.map(s => [s.sceneNumber, s]));
            const handledPrevSceneNumbers = new Set<string>();

            // --- Batch all scene data before writing to DB ---
            const allSceneData: any[] = [];
            const allCharacterJoins: { sceneId: string; characterId: string }[] = [];
            const allAssetJoins: { sceneId: string; assetId: string }[] = [];
            const parsedCharacters: { sceneId: string; names: string[] }[] = [];

            // Build parent scenes from parsed data
            for (const s of parsedScenes) {
                // A repeated number never inherits from the previous version twice.
                const prevNode = handledPrevSceneNumbers.has(s.sceneNumber)
                    ? undefined
                    : prevScenesMap.get(s.sceneNumber);
                handledPrevSceneNumbers.add(s.sceneNumber);

                let flag = 'NONE';
                if (!prevScript) {
                    flag = 'NONE';
                } else if (!prevNode) {
                    flag = 'ADDED';
                } else if (prevNode.sceneText !== s.sceneText) {
                    flag = 'MODIFIED';
                }

                const newSceneId = uuidv4();
                allSceneData.push({
                    id: newSceneId,
                    scriptId: script.id,
                    productionId,
                    sceneNumber: s.sceneNumber,
                    sceneNumberNeedsReview: s.sceneNumberNeedsReview,
                    intExt: s.intExt as any,
                    scriptedLocationName: s.scriptedLocationName,
                    timeOfDay: s.timeOfDay as any,
                    sceneText: s.sceneText || null,
                    changeFlag: flag as any,
                    setId: prevNode?.setId ?? null,
                    synopsis: prevNode?.synopsis ?? null,
                    notes: prevNode?.notes ?? null,
                    pageCount: prevNode?.pageCount ?? null,
                    wizardStatus: prevNode ? prevNode.wizardStatus : 'PENDING',
                });

                parsedCharacters.push({ sceneId: newSceneId, names: s.characters });

                // Collect character and asset joins from previous version
                if (prevNode) {
                    for (const sc of prevNode.characters) {
                        allCharacterJoins.push({ sceneId: newSceneId, characterId: sc.characterId });
                    }
                    for (const sa of prevNode.assetAssignments) {
                        allAssetJoins.push({ sceneId: newSceneId, assetId: sa.assetId });
                    }

                    // Collect manually split sub-scenes (A/B/C)
                    if (prevNode.children && prevNode.children.length > 0) {
                        for (const child of prevNode.children) {
                            const newChildId = uuidv4();
                            allSceneData.push({
                                id: newChildId,
                                scriptId: script.id,
                                productionId,
                                sceneNumber: child.sceneNumber,
                                parentSceneId: newSceneId,
                                intExt: child.intExt,
                                scriptedLocationName: child.scriptedLocationName,
                                timeOfDay: child.timeOfDay,
                                sceneText: child.sceneText,
                                changeFlag: 'NONE',
                                setId: child.setId,
                                synopsis: child.synopsis,
                                notes: child.notes,
                                pageCount: child.pageCount,
                                wizardStatus: child.wizardStatus,
                            });

                            for (const sc of child.characters) {
                                allCharacterJoins.push({ sceneId: newChildId, characterId: sc.characterId });
                            }
                            for (const sa of child.assetAssignments) {
                                allAssetJoins.push({ sceneId: newChildId, assetId: sa.assetId });
                            }
                        }
                    }
                }
            }

            // Build OMITTED scenes (existed in prev version, not in new version)
            const omittedScenes = prevScenes.filter(s => !handledPrevSceneNumbers.has(s.sceneNumber));
            for (const prevNode of omittedScenes) {
                const newOmittedId = uuidv4();
                allSceneData.push({
                    id: newOmittedId,
                    scriptId: script.id,
                    productionId,
                    sceneNumber: prevNode.sceneNumber,
                    intExt: prevNode.intExt,
                    scriptedLocationName: prevNode.scriptedLocationName,
                    timeOfDay: prevNode.timeOfDay,
                    sceneText: prevNode.sceneText,
                    changeFlag: 'OMITTED',
                    setId: prevNode.setId,
                    synopsis: prevNode.synopsis,
                    notes: prevNode.notes,
                    pageCount: prevNode.pageCount,
                    wizardStatus: prevNode.wizardStatus,
                });

                for (const sc of prevNode.characters) {
                    allCharacterJoins.push({ sceneId: newOmittedId, characterId: sc.characterId });
                }
                for (const sa of prevNode.assetAssignments) {
                    allAssetJoins.push({ sceneId: newOmittedId, assetId: sa.assetId });
                }
            }

            // Characters named in the new version (created if new to the production).
            const { newCharacters, joins } = await this.resolveParsedCharacters(productionId, parsedCharacters);
            allCharacterJoins.push(...joins);

            // --- Write everything in a single transaction ---
            await this.prisma.$transaction([
                ...(newCharacters.length > 0
                    ? [this.prisma.character.createMany({ data: newCharacters })]
                    : []),
                this.prisma.scene.createMany({ data: allSceneData }),
                ...(allCharacterJoins.length > 0
                    ? [this.prisma.sceneCharacter.createMany({ data: allCharacterJoins, skipDuplicates: true })]
                    : []),
                ...(allAssetJoins.length > 0
                    ? [this.prisma.sceneAsset.createMany({ data: allAssetJoins })]
                    : []),
            ]);

            this.logger.log(
                `Created ${allSceneData.length} scenes, ${newCharacters.length} new characters, ${allCharacterJoins.length} character joins, ${allAssetJoins.length} asset joins`,
            );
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
            scenesCreated: parsedScenes.length,
            scenesNeedingNumberReview: parsedScenes.filter((s) => s.sceneNumberNeedsReview).length,
            omittedSceneNumbers: parsed.omitted,
            parseWarnings: parsed.warnings,
            isFirstScript: prevScript === null,
        };
    }

    /**
     * Map parsed character names to Character rows, matching existing ones
     * case-insensitively. Characters an AD deleted are not recreated.
     */
    private async resolveParsedCharacters(
        productionId: string,
        parsed: { sceneId: string; names: string[] }[],
    ): Promise<{
        newCharacters: { id: string; productionId: string; name: string }[];
        joins: { sceneId: string; characterId: string }[];
    }> {
        const key = (name: string) => name.trim().replace(/\s+/g, ' ').toUpperCase();
        const existing = await this.prisma.character.findMany({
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
     * Re-parse the script PDF and update scene numbers (and heading fields) for
     * existing scenes that were uploaded before the scene-number fix.
     *
     * Strategy: sort DB scenes by their current sequential number (ascending), then
     * match them positionally to the freshly parsed scenes (which appear in script order).
     * Only top-level, non-deleted, non-OMITTED scenes are re-numbered.
     */
    async reparseSceneNumbers(
        productionId: string,
        scriptId: string,
    ): Promise<{ updated: number; skipped: number }> {
        const script = await this.prisma.script.findFirst({
            where: { id: scriptId, productionId },
        });
        if (!script) throw new NotFoundException('Script not found');

        // Fetch the PDF bytes from R2
        const pdfBuffer = await this.storage.getObject(script.storageKey);

        // Re-parse with the current (fixed) parser
        const parsedScenes = (await this.parser.parse(pdfBuffer)).scenes;
        if (parsedScenes.length === 0) {
            return { updated: 0, skipped: 0 };
        }

        // Load DB scenes: top-level, non-deleted, not OMITTED
        const dbScenes = await this.prisma.scene.findMany({
            where: {
                scriptId,
                deletedAt: null,
                parentSceneId: null,
                changeFlag: { not: 'OMITTED' },
            },
            select: { id: true, sceneNumber: true },
        });

        // Sort DB scenes by their current (sequential) number so they are in
        // script order — same order the parser produces.
        dbScenes.sort((a, b) => {
            const numA = parseInt(a.sceneNumber, 10) || 0;
            const numB = parseInt(b.sceneNumber, 10) || 0;
            if (numA !== numB) return numA - numB;
            return a.sceneNumber.localeCompare(b.sceneNumber);
        });

        const count = Math.min(dbScenes.length, parsedScenes.length);
        const updates: Promise<any>[] = [];

        for (let i = 0; i < count; i++) {
            const dbScene = dbScenes[i];
            const parsed = parsedScenes[i];

            // Skip if already correct
            if (dbScene.sceneNumber === parsed.sceneNumber) continue;

            updates.push(
                this.prisma.scene.update({
                    where: { id: dbScene.id },
                    data: {
                        sceneNumber: parsed.sceneNumber,
                        sceneNumberNeedsReview: parsed.sceneNumberNeedsReview,
                        intExt: parsed.intExt as any,
                        scriptedLocationName: parsed.scriptedLocationName,
                        timeOfDay: parsed.timeOfDay as any,
                    },
                }),
            );
        }

        await Promise.all(updates);

        const skipped = dbScenes.length - count;
        this.logger.log(
            `reparseSceneNumbers: updated ${updates.length} scenes, ${skipped} skipped (count mismatch)`,
        );

        return { updated: updates.length, skipped };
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
            this.prisma.scene.deleteMany({ where: { scriptId } }),
            this.prisma.script.delete({ where: { id: scriptId } }),
        ]);

        // Remove the PDF from R2 (best effort — don't fail the request if this errors)
        try {
            await this.storage.deleteObject(script.storageKey);
        } catch (err: any) {
            this.logger.warn(`Could not remove script file from storage: ${err.message}`);
        }
    }
}
