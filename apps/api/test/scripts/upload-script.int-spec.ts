import * as fs from 'fs';
import * as path from 'path';
import { PrismaService } from '../../src/prisma/prisma.service';
import { ScriptsService } from '../../src/scripts/scripts.service';
import { ScreenplayParserService } from '../../src/scripts/screenplay-parser.service';
import { ActivityService } from '../../src/activity/activity.service';
import { StorageService } from '../../src/storage/storage.service';
import { SocketGateway } from '../../src/socket/socket.gateway';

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
