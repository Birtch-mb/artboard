import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { ChangeFlag, Prisma } from '@prisma/client';
import { v4 as uuidv4 } from 'uuid';
import { PrismaService } from '../prisma/prisma.service';

type Tx = Prisma.TransactionClient;

/** What a new version of a scene inherits from the previous one. */
export const CARRY_OVER_INCLUDE = {
    assetAssignments: { select: { assetId: true } },
    characters: { select: { characterId: true } },
    departmentNotes: { select: { department: true, items: true } },
    children: {
        where: { deletedAt: null },
        include: {
            assetAssignments: { select: { assetId: true } },
            characters: { select: { characterId: true } },
            departmentNotes: { select: { department: true, items: true } },
        },
    },
} satisfies Prisma.SceneInclude;

export type CarrySource = Prisma.SceneGetPayload<{ include: typeof CARRY_OVER_INCLUDE }>;
type CarryChild = CarrySource['children'][number];

export interface CarryRows {
    children: Prisma.SceneCreateManyInput[];
    assets: { sceneId: string; assetId: string }[];
    characters: { sceneId: string; characterId: string }[];
    departmentNotes: { sceneId: string; department: any; items: string[] }[];
}

/** Breakdown rows that copy one scene version's joins (and manual sub-scenes) onto another. */
export function carryOverRows(prev: CarrySource | CarryChild, sceneId: string, scriptId: string, withChildren = true): CarryRows {
    const rows: CarryRows = {
        children: [],
        assets: prev.assetAssignments.map((a) => ({ sceneId, assetId: a.assetId })),
        characters: prev.characters.map((c) => ({ sceneId, characterId: c.characterId })),
        departmentNotes: prev.departmentNotes.map((n) => ({ sceneId, department: n.department, items: n.items })),
    };
    if (!withChildren || !('children' in prev)) return rows;
    for (const child of prev.children) {
        const id = uuidv4();
        rows.children.push({
            id,
            scriptId,
            productionId: child.productionId,
            sceneKeyId: child.sceneKeyId,
            sceneNumber: child.sceneNumber,
            parentSceneId: sceneId,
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
        const sub = carryOverRows(child, id, scriptId, false);
        rows.assets.push(...sub.assets);
        rows.characters.push(...sub.characters);
        rows.departmentNotes.push(...sub.departmentNotes);
    }
    return rows;
}

/**
 * Change flag of a scene against its previous version. RENUMBERED only when both
 * numbers were read cleanly or confirmed; placeholder numbers say nothing.
 */
export function changeFlagFor(
    scene: { sceneNumber: string; sceneNumberNeedsReview: boolean; sceneText: string | null },
    prev: { sceneNumber: string; sceneNumberNeedsReview: boolean; sceneText: string | null } | null | undefined,
    hasPreviousScript: boolean,
): ChangeFlag {
    if (!hasPreviousScript) return 'NONE';
    if (!prev) return 'ADDED';
    if (!scene.sceneNumberNeedsReview && !prev.sceneNumberNeedsReview && scene.sceneNumber !== prev.sceneNumber) {
        return 'RENUMBERED';
    }
    return (prev.sceneText ?? '') !== (scene.sceneText ?? '') ? 'MODIFIED' : 'NONE';
}

/**
 * Logical scene identity: confirming numbers, accepting or rejecting suggested
 * matches, and keeping each script version's scenes on the right SceneKey.
 */
@Injectable()
export class SceneKeysService {
    constructor(private readonly prisma: PrismaService) { }

    /** The key that owns a confirmed number, created if this is the first scene with it. */
    keyForNumber(tx: Tx, productionId: string, canonicalNumber: string): Promise<{ id: string }> {
        return tx.sceneKey.upsert({
            where: { productionId_canonicalNumber: { productionId, canonicalNumber } },
            update: {},
            create: { productionId, canonicalNumber },
            select: { id: true },
        });
    }

    /** An AD sets or confirms a scene's number. */
    async confirmNumber(tx: Tx, productionId: string, sceneId: string, sceneNumber: string): Promise<void> {
        const scene = await this.loadScene(tx, productionId, sceneId);
        await tx.scene.update({ where: { id: sceneId }, data: { sceneNumber, sceneNumberNeedsReview: false } });

        const owner = await tx.sceneKey.findUnique({
            where: { productionId_canonicalNumber: { productionId, canonicalNumber: sceneNumber } },
        });
        if (owner && owner.id !== scene.sceneKeyId) {
            await this.moveSceneToKey(tx, sceneId, owner.id);
        } else if (!owner) {
            await this.renameKey(tx, scene.sceneKeyId, sceneNumber);
            await this.refreshFlag(tx, sceneId);
        } else {
            await this.refreshFlag(tx, sceneId);
        }
    }

    /** An AD confirms ("same scene") or rejects ("new scene") a suggested match. */
    async resolveSuggestion(productionId: string, sceneId: string, accept: boolean): Promise<void> {
        await this.prisma.$transaction(async (tx) => {
            const scene = await this.loadScene(tx, productionId, sceneId);
            const target = scene.suggestedSceneKeyId;
            if (!target) throw new BadRequestException('This scene has no suggested match');

            if (!accept) {
                await tx.scene.update({ where: { id: sceneId }, data: { suggestedSceneKeyId: null, suggestedMatchScore: null } });
                await this.omitIfMissing(tx, scene.scriptId, target);
                return;
            }

            await this.moveSceneToKey(tx, sceneId, target);
            if (!scene.sceneNumberNeedsReview) await this.renameKey(tx, target, scene.sceneNumber);
        });
    }

    /**
     * Make a scene the current version of another logical scene: re-points it,
     * recomputes its change flag, carries over breakdown it doesn't have yet, and
     * tidies up the key it leaves behind.
     */
    async moveSceneToKey(tx: Tx, sceneId: string, targetKeyId: string): Promise<void> {
        const scene = await tx.scene.findUniqueOrThrow({
            where: { id: sceneId },
            include: { script: { select: { diffFromId: true } }, ...CARRY_OVER_INCLUDE },
        });
        const oldKeyId = scene.sceneKeyId;

        const clash = await tx.scene.findFirst({
            where: { scriptId: scene.scriptId, sceneKeyId: targetKeyId, deletedAt: null, changeFlag: { not: 'OMITTED' }, id: { not: sceneId } },
            select: { sceneNumber: true },
        });
        if (clash) throw new BadRequestException(`Scene ${clash.sceneNumber} in this script is already that scene`);

        // The scene is present after all: drop the placeholder OMITTED row.
        await tx.scene.updateMany({
            where: { scriptId: scene.scriptId, sceneKeyId: targetKeyId, changeFlag: 'OMITTED', deletedAt: null },
            data: { deletedAt: new Date() },
        });

        await tx.scene.update({
            where: { id: sceneId },
            data: { sceneKeyId: targetKeyId, suggestedSceneKeyId: null, suggestedMatchScore: null },
        });

        const prev = scene.script.diffFromId
            ? await tx.scene.findFirst({
                where: { scriptId: scene.script.diffFromId, sceneKeyId: targetKeyId, deletedAt: null },
                include: CARRY_OVER_INCLUDE,
            })
            : null;
        if (prev) await this.carryOver(tx, scene, prev);
        await this.refreshFlag(tx, sceneId);

        const leftBehind = await tx.scene.count({ where: { sceneKeyId: oldKeyId } });
        if (leftBehind === 0) {
            await tx.continuityEvent.updateMany({ where: { sceneKeyId: oldKeyId }, data: { sceneKeyId: targetKeyId } });
            await tx.sceneKey.delete({ where: { id: oldKeyId } });
        } else {
            await this.omitIfMissing(tx, scene.scriptId, oldKeyId);
        }
    }

    private async carryOver(tx: Tx, scene: CarrySource, prev: CarrySource): Promise<void> {
        await tx.scene.update({
            where: { id: scene.id },
            data: {
                setId: scene.setId ?? prev.setId,
                synopsis: scene.synopsis ?? prev.synopsis,
                notes: scene.notes ?? prev.notes,
                pageCount: scene.pageCount ?? prev.pageCount,
                wizardStatus: scene.wizardStatus === 'PENDING' ? prev.wizardStatus : scene.wizardStatus,
            },
        });
        const rows = carryOverRows(prev, scene.id, scene.scriptId, scene.children.length === 0);
        if (rows.children.length) await tx.scene.createMany({ data: rows.children });
        if (rows.assets.length) await tx.sceneAsset.createMany({ data: rows.assets, skipDuplicates: true });
        if (rows.characters.length) await tx.sceneCharacter.createMany({ data: rows.characters, skipDuplicates: true });
        if (rows.departmentNotes.length) await tx.sceneDepartmentNote.createMany({ data: rows.departmentNotes, skipDuplicates: true });
    }

    /** If a logical scene was in the previous version but has no row in this one, record it as OMITTED. */
    private async omitIfMissing(tx: Tx, scriptId: string, sceneKeyId: string): Promise<void> {
        const script = await tx.script.findUniqueOrThrow({ where: { id: scriptId }, select: { diffFromId: true } });
        if (!script.diffFromId) return;
        const present = await tx.scene.count({ where: { scriptId, sceneKeyId, deletedAt: null } });
        if (present > 0) return;
        const prev = await tx.scene.findFirst({
            where: { scriptId: script.diffFromId, sceneKeyId, deletedAt: null, parentSceneId: null },
            include: CARRY_OVER_INCLUDE,
        });
        if (!prev) return;

        const id = uuidv4();
        await tx.scene.create({
            data: {
                id,
                scriptId,
                productionId: prev.productionId,
                sceneKeyId,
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
            },
        });
        const rows = carryOverRows(prev, id, scriptId, false);
        if (rows.assets.length) await tx.sceneAsset.createMany({ data: rows.assets, skipDuplicates: true });
        if (rows.characters.length) await tx.sceneCharacter.createMany({ data: rows.characters, skipDuplicates: true });
        if (rows.departmentNotes.length) await tx.sceneDepartmentNote.createMany({ data: rows.departmentNotes, skipDuplicates: true });
    }

    /** Give a logical scene its confirmed number, unless another logical scene already holds it. */
    private async renameKey(tx: Tx, sceneKeyId: string, canonicalNumber: string): Promise<void> {
        const key = await tx.sceneKey.findUniqueOrThrow({ where: { id: sceneKeyId } });
        if (key.canonicalNumber === canonicalNumber) return;
        const taken = await tx.sceneKey.findUnique({
            where: { productionId_canonicalNumber: { productionId: key.productionId, canonicalNumber } },
        });
        if (taken) return;
        await tx.sceneKey.update({ where: { id: sceneKeyId }, data: { canonicalNumber } });
        await tx.continuityEvent.updateMany({ where: { sceneKeyId }, data: { sceneNumber: canonicalNumber } });
    }

    private async refreshFlag(tx: Tx, sceneId: string): Promise<void> {
        const scene = await tx.scene.findUniqueOrThrow({ where: { id: sceneId }, include: { script: { select: { diffFromId: true } } } });
        if (scene.changeFlag === 'OMITTED' || scene.parentSceneId) return;
        const prev = scene.script.diffFromId
            ? await tx.scene.findFirst({ where: { scriptId: scene.script.diffFromId, sceneKeyId: scene.sceneKeyId, deletedAt: null } })
            : null;
        const changeFlag = changeFlagFor(scene, prev, !!scene.script.diffFromId);
        // Reviewing a change clears its flag; don't raise it again for the same edit.
        if (scene.changeReviewed && changeFlag === 'MODIFIED') return;
        if (changeFlag !== scene.changeFlag) {
            await tx.scene.update({ where: { id: sceneId }, data: { changeFlag, changeReviewed: false } });
        }
    }

    private async loadScene(tx: Tx, productionId: string, sceneId: string) {
        const scene = await tx.scene.findFirst({ where: { id: sceneId, productionId, deletedAt: null } });
        if (!scene) throw new NotFoundException('Scene not found');
        return scene;
    }
}
