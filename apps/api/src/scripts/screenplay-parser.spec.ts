import * as fs from 'fs';
import * as path from 'path';
import { ScreenplayParserService, parseHeadingLine, parseScreenplayText, ParsedScene } from './screenplay-parser.service';

const FIXTURES = path.join(__dirname, '../../test/fixtures/scripts');
const parser = new ScreenplayParserService();

interface Expected {
    description?: string;
    scenes: Array<Omit<ParsedScene, 'sceneText'>>;
    omitted: string[];
}

const comparable = (s: ParsedScene) => ({
    sceneNumber: s.sceneNumber,
    sceneNumberNeedsReview: s.sceneNumberNeedsReview,
    intExt: s.intExt,
    scriptedLocationName: s.scriptedLocationName,
    timeOfDay: s.timeOfDay,
    characters: s.characters,
});

function fixturePairs(dir: string, ext: string): Array<[string, string, Expected]> {
    const full = path.join(FIXTURES, dir);
    if (!fs.existsSync(full)) return [];
    return fs
        .readdirSync(full)
        .filter((f) => f.endsWith(ext))
        .map((f) => {
            const base = f.slice(0, -ext.length);
            const expectedPath = path.join(full, `${base}.expected.json`);
            if (!fs.existsSync(expectedPath)) return null;
            return [base, path.join(full, f), JSON.parse(fs.readFileSync(expectedPath, 'utf8'))] as [string, string, Expected];
        })
        .filter((x): x is [string, string, Expected] => x !== null);
}

// Page furniture and pagination artefacts that must never reach scene text.
const FURNITURE = [/^\(?CONTINUED\)?/m, /^\(MORE\)$/m, /CONT'D/, /^\d+\.$/m, /^\*$/m, /\s\*$/m, /^-- \d+ of \d+ --$/m, /REV\. \d/];

describe('parseHeadingLine', () => {
    it.each([
        ['INT. KITCHEN - DAY', { intExt: 'INT', location: 'KITCHEN', timeOfDay: 'DAY' }],
        ['12 INT. KITCHEN - DAY 12', { leadingNum: '12', trailingNum: '12', location: 'KITCHEN' }],
        ['INT. KITCHEN - DAY\t12 \t12', { leadingNum: '12', trailingNum: '12', location: 'KITCHEN' }],
        ['INT. KITCHEN - NIGHT\t4A 4A', { leadingNum: '4A', trailingNum: '4A', location: 'KITCHEN', timeOfDay: 'NIGHT' }],
        ['EXT. ROAD - NIGHT 13 13', { leadingNum: '13', trailingNum: '13', location: 'ROAD' }],
        ['EXT. HIGHWAY 101', { leadingNum: null, trailingNum: null, location: 'HIGHWAY 101' }],
        ['EXT. HIGHWAY 101\t5 5', { leadingNum: '5', location: 'HIGHWAY 101' }],
        ['INT. HOUSE - DAY (FLASHBACK)', { location: 'HOUSE (FLASHBACK)', timeOfDay: 'DAY' }],
        ['INT. HOUSE - DAY (FLASHBACK) 9 9', { leadingNum: '9', location: 'HOUSE (FLASHBACK)' }],
        ['INT. CAR (MOVING) - NIGHT', { location: 'CAR (MOVING)', timeOfDay: 'NIGHT' }],
        ['EXT. FIELD - NIGHT - CONTINUOUS', { location: 'FIELD', timeOfDay: 'NIGHT' }],
        ['INT./EXT. VAN - DAY', { intExt: 'INT_EXT', location: 'VAN' }],
        ['EXT./INT. VAN - DAY', { intExt: 'INT_EXT' }],
        ['I/E VAN - DAY', { intExt: 'INT_EXT' }],
        ['INT. HALL - MOMENTS LATER', { timeOfDay: 'MOMENTS_LATER' }],
        ['INT. HALL - DAY *', { location: 'HALL', timeOfDay: 'DAY' }],
        ['INT. BARN', { location: 'BARN', timeOfDay: 'DAY', hasTimeOfDay: false }],
        ['INT. PRIMARY BEDROOM - NIGHT (N1)', { location: 'PRIMARY BEDROOM', timeOfDay: 'NIGHT' }],
        ['INT. HALL - DAY (D12A) (FLASHBACK) 9 9', { leadingNum: '9', location: 'HALL (FLASHBACK)' }],
    ])('%s', (line, expected) => {
        expect(parseHeadingLine(line)).toMatchObject(expected);
    });

    it.each([
        'Interior shots are tricky.',
        'INT. the kitchen is warm and bright',
        'SARAH',
        'CUT TO:',
        'INT.',
        'INTERCUT WITH:',
    ])('rejects %s', (line) => {
        expect(parseHeadingLine(line)).toBeNull();
    });
});

describe('parseScreenplayText', () => {
    it('keeps duplicate scene numbers and flags them instead of dropping one', () => {
        const r = parseScreenplayText('3 INT. A - DAY 3\nOne.\n3 INT. B - DAY 3\nTwo.');
        expect(r.scenes.map((s) => [s.sceneNumber, s.sceneNumberNeedsReview])).toEqual([['3', false], ['3', true]]);
        expect(r.warnings.join(' ')).toMatch(/3 appears more than once/);
    });

    it('flags unnumbered scenes in a numbered script for review', () => {
        const r = parseScreenplayText('1 INT. A - DAY 1\nOne.\nINT. B - DAY\nTwo.\n2 INT. C - DAY 2\nThree.');
        expect(r.scenes.map((s) => [s.sceneNumber, s.sceneNumberNeedsReview])).toEqual([['1', false], ['S2', true], ['2', false]]);
        expect(r.warnings.join(' ')).toMatch(/no printed scene number/);
    });

    it('warns when a heading has no time of day', () => {
        expect(parseScreenplayText('1 INT. BARN 1\nHay.').warnings.join(' ')).toMatch(/Scene 1: no time of day/);
    });

    it('stops a scene at an OMITTED marker so it does not leak into the previous scene', () => {
        const r = parseScreenplayText('1 INT. A - DAY 1\nOne.\n2 OMITTED 2\n3 INT. B - DAY 3\nTwo.');
        expect(r.scenes[0].sceneText).toBe('One.');
        expect(r.omitted).toEqual(['2']);
    });

    it('does not mistake an all-caps action line mentioning OMITTED for a marker', () => {
        const r = parseScreenplayText('1 INT. A - DAY 1\nTHE BRIDGE IS OMITTED\nSo is the rest.\n2 OMITTED 2\n3 - 4 OMITTED');
        expect(r.scenes[0].sceneText).toBe('THE BRIDGE IS OMITTED\nSo is the rest.');
        expect(r.omitted).toEqual(['2', '3-4']);
    });

    it('drops "TITLE COLOUR (date) page." revision headers and stray revision marks', () => {
        const r = parseScreenplayText(
            ['1 INT. A - DAY 1', 'Rain.', 'BAVARIAN SALMON (07.21.26) 2.', 'More rain.', 'SHOW CHERRY (24.07.26) 95.', "TRIX * (CONT'D)", 'Still raining.'].join('\n'),
        );
        expect(r.scenes[0].sceneText).toBe('Rain.\nMore rain.\nTRIX\nStill raining.');
    });

    it('keeps dialogue that merely mentions a colour and a date', () => {
        const r = parseScreenplayText('1 INT. A - DAY 1\nShe wore the blue dress (06.12.24) to court.');
        expect(r.scenes[0].sceneText).toBe('She wore the blue dress (06.12.24) to court.');
    });

    it('extracts character cues only when dialogue follows', () => {
        const r = parseScreenplayText(
            [
                '1 INT. A - DAY 1',
                'ANGLE ON',
                'the door.',
                'BOOM.',
                'The wall goes.',
                'DR. KIM (V.O.) (CONT\'D)',
                'Stay down.',
                'COP #2',
                'GET DOWN!',
                'THE CROWD GASPS AND FALLS SILENT',
                'CUT TO:',
            ].join('\n'),
        );
        expect(r.scenes[0].characters).toEqual(['COP #2', 'DR. KIM']);
    });

    it('returns a warning, not an exception, for unreadable PDFs', async () => {
        const r = await parser.parse(Buffer.from('not a pdf'));
        expect(r.scenes).toEqual([]);
        expect(r.warnings[0]).toMatch(/Could not read text/);
    });
});

describe.each(fixturePairs('text', '.txt'))('text fixture %s', (_name, file, expected) => {
    const result = parseScreenplayText(fs.readFileSync(file, 'utf8'));

    it('produces the expected scenes', () => {
        expect(result.scenes.map(comparable)).toEqual(expected.scenes);
        expect(result.omitted).toEqual(expected.omitted);
    });
});

describe.each([
    ...fixturePairs('synthetic', '.pdf'),
    // Real scripts dropped into test/fixtures/scripts/private/ (gitignored) with a reviewed
    // .expected.json. Draft one with: pnpm --filter @artboard/api fixtures:draft <file.pdf>
    ...fixturePairs('private', '.pdf'),
])('PDF fixture %s', (_name, file, expected) => {
    let result: Awaited<ReturnType<ScreenplayParserService['parse']>>;
    beforeAll(async () => {
        result = await parser.parse(fs.readFileSync(file));
    });

    it('produces the expected scenes', () => {
        expect(result.scenes.map(comparable)).toEqual(expected.scenes);
        expect(result.omitted).toEqual(expected.omitted);
    });

    it('keeps page furniture out of scene text', () => {
        for (const scene of result.scenes) {
            for (const re of FURNITURE) {
                if (re.test(scene.sceneText)) {
                    throw new Error(`Scene ${scene.sceneNumber} text matches ${re}:\n${scene.sceneText}`);
                }
            }
        }
    });
});

describe('version pair', () => {
    it('only changes scene text where the script changed, despite repagination', async () => {
        const [v1, v2] = await Promise.all(
            ['pair-v1', 'pair-v2'].map((n) => parser.parse(fs.readFileSync(path.join(FIXTURES, 'synthetic', `${n}.pdf`)))),
        );
        const text = (r: typeof v1, n: string) => r.scenes.find((s) => s.sceneNumber === n)?.sceneText;
        for (const n of ['4', '6']) expect(text(v2, n)).toBe(text(v1, n));
        for (const n of ['1', '2', '3']) expect(text(v2, n)).not.toBe(text(v1, n));
    });
});
