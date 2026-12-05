import { matchScenes, sceneSimilarity, IncomingScene, PreviousScene, SUGGESTION_THRESHOLD } from './scene-matching';

const KITCHEN = 'Sarah pours coffee and stares at the letter on the table. She does not open it.';
const ROAD = 'The truck idles at the crossroads. Headlights cut through the rain.';
const ROOF = 'Wind howls across the roof. Marcus edges toward the ledge, phone in hand.';

const scene = (n: string, loc: string, text: string, review = false): IncomingScene => ({
    sceneNumber: n,
    sceneNumberNeedsReview: review,
    intExt: 'INT',
    scriptedLocationName: loc,
    timeOfDay: 'DAY',
    sceneText: text,
});
const prev = (key: string, n: string, loc: string, text: string): PreviousScene => ({ sceneKeyId: key, ...scene(n, loc, text) });

describe('matchScenes', () => {
    it('matches confirmed numbers to existing keys even when the text changed', () => {
        const r = matchScenes([scene('1', 'KITCHEN', 'Totally rewritten.')], new Map([['1', 'k1']]), [prev('k1', '1', 'KITCHEN', KITCHEN)]);
        expect(r).toEqual([{ kind: 'number', sceneKeyId: 'k1' }]);
    });

    it('never matches a number that needs review, and gives a duplicate number to only one scene', () => {
        const r = matchScenes(
            [scene('1', 'KITCHEN', 'Rewritten.'), scene('1', 'ROAD', ROAD, true)],
            new Map([['1', 'k1']]),
            [prev('k1', '1', 'KITCHEN', KITCHEN)],
        );
        expect(r).toEqual([{ kind: 'number', sceneKeyId: 'k1' }, { kind: 'none' }]);
    });

    it('detects a renumbered scene by identical heading and text', () => {
        const r = matchScenes(
            [scene('1', 'KITCHEN', KITCHEN), scene('3', 'ROAD', ROAD)],
            new Map([['1', 'k1'], ['2', 'k2']]),
            [prev('k1', '1', 'KITCHEN', KITCHEN), prev('k2', '2', 'ROAD', ROAD)],
        );
        expect(r[1]).toEqual({ kind: 'exact', sceneKeyId: 'k2' });
    });

    it('follows scenes through a draft renumbered after an inserted scene', () => {
        // v1: 1 KITCHEN, 2 ROAD, 3 ROOF. v2 inserts a new 2 and renumbers the rest.
        const r = matchScenes(
            [scene('1', 'KITCHEN', KITCHEN), scene('2', 'BARN', 'Hay bales. A cat.'), scene('3', 'ROAD', ROAD), scene('4', 'ROOF', ROOF)],
            new Map([['1', 'k1'], ['2', 'k2'], ['3', 'k3']]),
            [prev('k1', '1', 'KITCHEN', KITCHEN), prev('k2', '2', 'ROAD', ROAD), prev('k3', '3', 'ROOF', ROOF)],
        );
        expect(r).toEqual([
            { kind: 'exact', sceneKeyId: 'k1' },
            { kind: 'none' },
            { kind: 'exact', sceneKeyId: 'k2' },
            { kind: 'exact', sceneKeyId: 'k3' },
        ]);
    });

    it('lets breakdown follow the text when old text moves to a new number', () => {
        const r = matchScenes(
            [scene('12', 'KITCHEN', 'Rewritten from scratch.'), scene('12A', 'KITCHEN', KITCHEN)],
            new Map([['12', 'k12']]),
            [prev('k12', '12', 'KITCHEN', KITCHEN)],
        );
        expect(r).toEqual([{ kind: 'none' }, { kind: 'exact', sceneKeyId: 'k12' }]);
    });

    it('links unnumbered drafts by identical text, ignoring whitespace and case', () => {
        const r = matchScenes(
            [scene('S1', 'KITCHEN', KITCHEN.toUpperCase().replace(/ /g, '\n'), true), scene('S2', 'ROAD', ROAD, true)],
            new Map(),
            [prev('kA', 'S1', 'KITCHEN', KITCHEN), prev('kB', 'S2', 'ROAD', ROAD)],
        );
        expect(r).toEqual([{ kind: 'exact', sceneKeyId: 'kA' }, { kind: 'exact', sceneKeyId: 'kB' }]);
    });

    it('does not auto-link identical scenes when the match is ambiguous', () => {
        const r = matchScenes(
            [scene('S1', 'CAR', 'They drive.', true), scene('S2', 'CAR', 'They drive.', true)],
            new Map(),
            [prev('kA', 'S1', 'CAR', 'They drive.'), prev('kB', 'S2', 'CAR', 'They drive.')],
        );
        expect(r.every((m) => m.kind !== 'exact')).toBe(true);
        // Still offered to the AD, one previous scene each.
        expect(new Set(r.map((m) => (m.kind === 'suggested' ? m.sceneKeyId : null))).size).toBe(2);
    });

    it('suggests, but does not assume, a match for a rewritten scene', () => {
        const rewritten = KITCHEN.replace('does not open it', 'tears it open and reads');
        const r = matchScenes([scene('S1', 'KITCHEN', rewritten, true)], new Map(), [
            prev('kRoad', 'S1', 'ROAD', ROAD),
            prev('kKitchen', 'S2', 'KITCHEN', KITCHEN),
        ]);
        expect(r[0]).toMatchObject({ kind: 'suggested', sceneKeyId: 'kKitchen' });
    });

    it('treats an unrelated scene as new', () => {
        const r = matchScenes([scene('4', 'ROOF', ROOF)], new Map([['1', 'k1']]), [prev('k1', '1', 'KITCHEN', KITCHEN)]);
        expect(r).toEqual([{ kind: 'none' }]);
    });

    it('does not suggest a previous scene already claimed by number', () => {
        const r = matchScenes(
            [scene('1', 'KITCHEN', KITCHEN), scene('S2', 'KITCHEN', KITCHEN + ' Again.', true)],
            new Map([['1', 'k1']]),
            [prev('k1', '1', 'KITCHEN', KITCHEN)],
        );
        expect(r[1]).toEqual({ kind: 'none' });
    });
});

describe('sceneSimilarity', () => {
    it('scores the same scene in a new setting below the suggestion threshold', () => {
        expect(sceneSimilarity(scene('1', 'KITCHEN', KITCHEN), scene('1', 'ROOF', ROOF))).toBeLessThan(SUGGESTION_THRESHOLD);
    });

    it('scores identical scenes 1', () => {
        expect(sceneSimilarity(scene('1', 'KITCHEN', KITCHEN), scene('9', 'KITCHEN', KITCHEN))).toBe(1);
    });
});
