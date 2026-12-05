import * as fs from 'fs';
import * as path from 'path';
import { PrismaService } from '../../src/prisma/prisma.service';
import { ScriptsService } from '../../src/scripts/scripts.service';
import { ScreenplayParserService } from '../../src/scripts/screenplay-parser.service';
import { ActivityService } from '../../src/activity/activity.service';
import { StorageService } from '../../src/storage/storage.service';
import { SocketGateway } from '../../src/socket/socket.gateway';
import { SceneKeysService } from '../../src/scenes/scene-keys.service';
import { ScenesService } from '../../src/scenes/scenes.service';

const FIXTURES = path.join(__dirname, '../fixtures/scripts/synthetic');

/** In-memory stand-in for R2/MinIO. */
class MemoryStorage {
    objects = new Map<string, Buffer>();
    async putObject(key: string, body: Buffer) { this.objects.set(key, body); }
    async getObject(key: string) { return this.objects.get(key)!; }
    async deleteObject(key: string) { this.objects.delete(key); }
    async getPresignedGetUrl(key: string) { return `memory://${key}`; }
}

function pdfFile(name: string): Express.Multer.File {
    const buffer = fs.readFileSync(path.join(FIXTURES, `${name}.pdf`));
    return { buffer, originalname: `${name}.pdf`, mimetype: 'application/pdf', size: buffer.length } as Express.Multer.File;
}

describe('ScriptsService.uploadScript (Postgres)', () => {
    const prisma = new PrismaService();
    const scripts = new ScriptsService(
        prisma,
        new MemoryStorage() as unknown as StorageService,
        new ScreenplayParserService(),
        new ActivityService(prisma, {} as SocketGateway),
    );
    const scenesService = new ScenesService(prisma, new SceneKeysService(prisma));
    let userId: string;

    beforeAll(async () => {
        await prisma.$connect();
        userId = (await prisma.user.create({ data: { email: `ad-${Date.now()}@example.test`, name: 'Test AD' } })).id;
    });
    afterAll(() => prisma.$disconnect());

    const newProduction = async () => (await prisma.production.create({ data: { name: 'Fixture Production' } })).id;

    const scenesOf = (scriptId: string) =>
        prisma.scene.findMany({
            where: { scriptId, deletedAt: null },
            include: { characters: { include: { character: true } } },
            orderBy: { createdAt: 'asc' },
        });

    it('creates scenes with parsed numbers, review flags and characters', async () => {
        const productionId = await newProduction();
        const result = await scripts.uploadScript(productionId, pdfFile('numbering-problems'), 'White', userId);

        expect(result.scenesCreated).toBe(5);
        expect(result.scenesNeedingNumberReview).toBe(3);
        expect(result.parseWarnings.length).toBeGreaterThan(0);

        const scenes = await scenesOf(result.id);
        expect(scenes.map((s) => [s.sceneNumber, s.sceneNumberNeedsReview])).toEqual([
            ['7', false], ['7', true], ['8', true], ['S4', true], ['10', false],
        ]);

        const characters = await prisma.character.findMany({ where: { productionId } });
        expect(characters.map((c) => c.name)).toEqual(['NURSE OKAFOR']);
        const linked = scenes.filter((s) => s.characters.some((sc) => sc.character.name === 'NURSE OKAFOR'));
        expect(linked.map((s) => s.sceneNumber)).toEqual(['7', 'S4']);
    });

    it('flags only real changes between versions and reuses characters', async () => {
        const productionId = await newProduction();
        const v1 = await scripts.uploadScript(productionId, pdfFile('pair-v1'), 'White', userId);

        // An AD deletes a character; re-uploads must not bring it back.
        await prisma.character.updateMany({ where: { productionId, name: 'MARGUERITE' }, data: { deletedAt: new Date() } });
        // ...and assigns a non-speaking character by hand, which must carry over.
        const extra = await prisma.character.create({ data: { productionId, name: 'Harbour Master' } });
        const v1Scene6 = (await scenesOf(v1.id)).find((s) => s.sceneNumber === '6')!;
        await prisma.sceneCharacter.create({ data: { sceneId: v1Scene6.id, characterId: extra.id } });

        const v2 = await scripts.uploadScript(productionId, pdfFile('pair-v2'), 'Blue', userId);
        expect(v2.omittedSceneNumbers).toEqual(['5']);

        const flags = Object.fromEntries((await scenesOf(v2.id)).map((s) => [s.sceneNumber, s.changeFlag]));
        expect(flags).toEqual({
            '1': 'MODIFIED', // grew
            '2': 'MODIFIED', // new line of dialogue
            '3': 'MODIFIED', // dialogue changed
            '3A': 'ADDED',
            '4': 'NONE', // repaginated, page-split speech in v1 only
            '6': 'NONE',
            '5': 'OMITTED',
        });

        const names = (await prisma.character.findMany({ where: { productionId, deletedAt: null } })).map((c) => c.name).sort();
        expect(names).toEqual(['DECKHAND', 'Harbour Master', 'OTTO']);
        expect(await prisma.character.count({ where: { productionId, name: 'MARGUERITE' } })).toBe(1);

        const v2Scene6 = (await scenesOf(v2.id)).find((s) => s.sceneNumber === '6')!;
        expect(v2Scene6.characters.map((sc) => sc.character.name).sort()).toEqual(['Harbour Master', 'OTTO']);

        // Every version of a scene shares one logical scene.
        const v1Scenes = await scenesOf(v1.id);
        const v2Scenes = await scenesOf(v2.id);
        for (const n of ['1', '2', '3', '4', '5', '6']) {
            expect(v2Scenes.find((s) => s.sceneNumber === n)!.sceneKeyId).toBe(v1Scenes.find((s) => s.sceneNumber === n)!.sceneKeyId);
        }
        const keys = await prisma.sceneKey.findMany({ where: { productionId }, orderBy: { canonicalNumber: 'asc' } });
        expect(keys.map((k) => k.canonicalNumber)).toEqual(['1', '2', '3', '3A', '4', '5', '6']);
    });

    it('moves a scene onto the logical scene whose number an AD gives it', async () => {
        const productionId = await newProduction();
        await scripts.uploadScript(productionId, pdfFile('pair-v1'), 'White', userId);
        const v2 = await scripts.uploadScript(productionId, pdfFile('pair-v2'), 'Blue', userId);
        const scene3A = (await scenesOf(v2.id)).find((s) => s.sceneNumber === '3A')!;

        // "3A is really the old 5, rewritten": it takes over 5's logical scene.
        const updated = await scenesService.updateScene(productionId, scene3A.id, { sceneNumber: '5' });
        expect(updated.changeFlag).toBe('MODIFIED');

        const v2Scenes = await scenesOf(v2.id);
        expect(v2Scenes.filter((s) => s.sceneNumber === '5').map((s) => s.changeFlag)).toEqual(['MODIFIED']); // OMITTED row gone
        expect(await prisma.sceneKey.count({ where: { productionId, canonicalNumber: '3A' } })).toBe(0);
    });

    it('links an unnumbered draft to its previous version by text, and leaves the rest to the AD', async () => {
        const productionId = await newProduction();
        const v1 = await scripts.uploadScript(productionId, pdfFile('pair-unnumbered-v1'), 'Draft 1', userId);
        const v1Scenes = await scenesOf(v1.id);
        const v1Key = (n: string) => v1Scenes.find((s) => s.sceneNumber === n)!.sceneKeyId;

        // Breakdown done on draft 1.
        const lamp = await prisma.asset.create({ data: { productionId, name: 'Storm lamp', department: 'PROPS' } });
        await prisma.sceneAsset.create({ data: { sceneId: v1Scenes.find((s) => s.sceneNumber === 'S1')!.id, assetId: lamp.id } });
        await prisma.sceneDepartmentNote.create({ data: { sceneId: v1Scenes.find((s) => s.sceneNumber === 'S6')!.id, department: 'PROPS', items: ['Map'] } });

        const v2 = await scripts.uploadScript(productionId, pdfFile('pair-unnumbered-v2'), 'Draft 2', userId);
        expect(v2.scenesWithSuggestedMatch).toBe(3);
        const byNum = async () => Object.fromEntries((await scenesOf(v2.id)).filter((s) => s.changeFlag !== 'OMITTED').map((s) => [s.sceneNumber, s]));
        let v2s = await byNum();

        // Unchanged scenes follow their text, even though S4 became S5.
        expect([v2s.S5.sceneKeyId, v2s.S5.changeFlag]).toEqual([v1Key('S4'), 'NONE']);
        expect([v2s.S6.sceneKeyId, v2s.S6.changeFlag]).toEqual([v1Key('S6'), 'NONE']);
        expect(await prisma.sceneDepartmentNote.findMany({ where: { sceneId: v2s.S6.id }, select: { items: true } })).toEqual([{ items: ['Map'] }]);

        // Rewritten scenes are only suggested.
        expect(['S1', 'S2', 'S3'].map((n) => v2s[n].suggestedSceneKeyId)).toEqual([v1Key('S1'), v1Key('S2'), v1Key('S3')]);
        expect(['S1', 'S2', 'S3', 'S4'].map((n) => v2s[n].changeFlag)).toEqual(['ADDED', 'ADDED', 'ADDED', 'ADDED']);
        expect(v2s.S4.suggestedSceneKeyId).toBeNull();
        expect(await prisma.sceneAsset.count({ where: { sceneId: v2s.S1.id } })).toBe(0);

        // The cut cafe scene is recorded as omitted.
        const omitted = (await scenesOf(v2.id)).filter((s) => s.changeFlag === 'OMITTED');
        expect(omitted.map((s) => s.sceneKeyId)).toEqual([v1Key('S5')]);

        const review = await scenesService.listScenes(productionId, v2.id, { needsReview: true });
        expect(review.find((s: any) => s.id === v2s.S1.id).suggestedMatch).toMatchObject({ sceneNumber: 'S1', scriptedLocationName: 'FERRY TERMINAL' });

        // AD: S1 is the same scene; S2 is not.
        const s1 = await scenesService.resolveMatch(productionId, v2s.S1.id, true);
        expect([s1.changeFlag, s1.suggestedMatch]).toEqual(['MODIFIED', null]);
        await scenesService.resolveMatch(productionId, v2s.S2.id, false);
        v2s = await byNum();
        expect(v2s.S1.sceneKeyId).toBe(v1Key('S1'));
        expect(await prisma.sceneAsset.count({ where: { sceneId: v2s.S1.id, assetId: lamp.id } })).toBe(1);
        expect([v2s.S2.sceneKeyId === v1Key('S2'), v2s.S2.suggestedSceneKeyId, v2s.S2.changeFlag]).toEqual([false, null, 'ADDED']);
        const omittedNow = (await scenesOf(v2.id)).filter((s) => s.changeFlag === 'OMITTED').map((s) => s.sceneKeyId);
        expect(omittedNow.sort()).toEqual([v1Key('S2'), v1Key('S5')].sort());

        // AD numbers the scenes; the logical scene takes the number.
        await scenesService.updateScene(productionId, v2s.S5.id, { sceneNumber: '4' });
        const key = await prisma.sceneKey.findUniqueOrThrow({ where: { id: v1Key('S4') } });
        expect(key.canonicalNumber).toBe('4');
        expect((await prisma.scene.findUniqueOrThrow({ where: { id: v2s.S5.id } })).sceneNumberNeedsReview).toBe(false);
    });

    it('rebuilds a production\'s scenes from its stored PDFs, but not over breakdown work', async () => {
        const productionId = await newProduction();
        const v1 = await scripts.uploadScript(productionId, pdfFile('pair-v1'), 'White', userId);
        const v2 = await scripts.uploadScript(productionId, pdfFile('pair-v2'), 'Blue', userId);
        // Simulate rows from the old parser: positional numbers, no links between versions.
        for (const id of [v1.id, v2.id]) {
            const rows = await scenesOf(id);
            for (const [i, row] of rows.entries()) {
                const key = await prisma.sceneKey.create({ data: { productionId } });
                await prisma.scene.update({ where: { id: row.id }, data: { sceneNumber: `S${i + 1}`, sceneNumberNeedsReview: true, sceneKeyId: key.id, changeFlag: 'MODIFIED' } });
            }
        }
        await prisma.sceneKey.deleteMany({ where: { productionId, scenes: { none: {} } } });

        const summary = await scripts.rebuildProductionScenes(productionId);
        expect(summary).toEqual([
            { versionLabel: 'White', scenes: 6, needsReview: 0, suggested: 0 },
            { versionLabel: 'Blue', scenes: 6, needsReview: 0, suggested: 0 },
        ]);
        const flags = Object.fromEntries((await scenesOf(v2.id)).map((s) => [s.sceneNumber, s.changeFlag]));
        expect(flags).toMatchObject({ '1': 'MODIFIED', '3A': 'ADDED', '4': 'NONE', '5': 'OMITTED' });
        expect(await prisma.sceneKey.count({ where: { productionId } })).toBe(7);

        const scene = (await scenesOf(v2.id))[0];
        await prisma.scene.update({ where: { id: scene.id }, data: { synopsis: 'Otto arrives late.' } });
        await expect(scripts.rebuildProductionScenes(productionId)).rejects.toThrow(/breakdown work/);
    });

    it('stores the script and reports a warning when the PDF has no text', async () => {
        const productionId = await newProduction();
        const file = { buffer: Buffer.from('%PDF-1.4 broken'), originalname: 'scan.pdf' } as Express.Multer.File;
        const result = await scripts.uploadScript(productionId, file, 'Scan', userId);

        expect(result.scenesCreated).toBe(0);
        expect(result.parseWarnings[0]).toMatch(/Could not read text|No scene headings/);
        expect(await prisma.script.count({ where: { id: result.id } })).toBe(1);
    });
});
