import { Injectable, Logger } from '@nestjs/common';
import { IntExt, TimeOfDay } from '@prisma/client';

// pdf-parse v2.x exports a PDFParse class; LoadParameters.data accepts Buffer/Uint8Array
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { PDFParse } = require('pdf-parse') as {
    PDFParse: new (options: {
        data: Uint8Array | Buffer;
        verbosity?: number;
    }) => {
        getText(params?: Record<string, unknown>): Promise<{ text: string }>;
        destroy(): Promise<void>;
    };
};

export interface ParsedScene {
    sceneNumber: string;
    /**
     * True when the number was not read cleanly from the script: no number printed
     * (placeholder `S<n>` assigned), left/right margin numbers disagree, or the
     * number repeats an earlier scene. An AD must confirm these.
     */
    sceneNumberNeedsReview: boolean;
    intExt: IntExt;
    scriptedLocationName: string;
    timeOfDay: TimeOfDay;
    sceneText: string;
    characters: string[];
}

export interface ParseResult {
    scenes: ParsedScene[];
    /** Scene numbers the script explicitly marks as OMITTED. */
    omitted: string[];
    /** Human-readable problems found while parsing. Never silently swallowed. */
    warnings: string[];
}

// ─── Patterns ────────────────────────────────────────────────────────────────

// A scene number token: 12, 12A, 12AB, A12 (prefix-letter inserts).
const NUM = String.raw`(?:\d+[A-Z]{0,3}|[A-Z]\d+[A-Z]?)`;
const NUM_ONLY_RE = new RegExp(`^${NUM}$`);

// Heading prefix. Upper-case only: real headings are caps, action lines are not.
const PREFIX_RE =
    /^(INT\.?\s*\/\s*EXT\.?|EXT\.?\s*\/\s*INT\.?|I\s*\/\s*E\.?|INT\.|EXT\.|INT|EXT|EST\.?)(?=\s|$)/;

// "15 15" on its own line (number pair split from its heading by the PDF layout).
const NUM_PAIR_RE = new RegExp(`^(${NUM})\\s+\\1$`);

// OMITTED markers: "14 OMITTED 14", "OMITTED", "20-21 OMITTED 20-21", "SCENES 20 AND 21 OMITTED".
const NUM_LIST = String.raw`${NUM}(?:\s*(?:[-–,&]|AND|THRU)\s*${NUM})*`;
const OMITTED_RE = new RegExp(`^(?:SCENES?\\s+)?(${NUM_LIST})?\\s*\\bOMIT(?:TED)?\\b\\s*(${NUM_LIST})?$`);

// Page furniture that must never become scene text (it changes with pagination,
// which would otherwise flag unchanged scenes as MODIFIED between versions).
const FURNITURE_RES: RegExp[] = [
    /^\d+[A-Z]?\.?$/, // page number
    /^-- \d+ of \d+ --$/, // pdf-parse page joiner
    /^\(?CONTINUED\)?:?(\s*\(\d+\))?$/,
    new RegExp(`^CONTINUED:?(\\s*\\(\\d+\\))?\\s+${NUM}(\\s+${NUM})?$`),
    new RegExp(`^${NUM}\\s+CONTINUED:?(\\s*\\(\\d+\\))?\\s+${NUM}$`),
    new RegExp(`^${NUM}\\s+CONTINUED:?(\\s*\\(\\d+\\))?$`),
    /^\*+$/,
    // Revision page headers: "BLUE REV. 11/20/26", "Pink Revisions (12/01/26) 23."
    /^(\d+[A-Z]?\.\s+)?(WHITE|BLUE|PINK|YELLOW|GREEN|GOLDENROD|BUFF|SALMON|CHERRY|TAN|GR[AE]Y|IVORY|DOUBLE\s+\w+)\s+(REV(ISION)?S?\.?|PAGES?)\b.*$/i,
    /^REV(ISED|ISION)?S?\.?\s*[(\d].*$/i,
    // "BAVARIAN SALMON (07.21.26) 2.": title, colour and date of the revision, then the page number.
    /^[A-Z0-9 '&.:-]{0,60}\b(WHITE|BLUE|PINK|YELLOW|GREEN|GOLDENROD|BUFF|SALMON|CHERRY|TAN|GR[AE]Y|IVORY)\b[A-Z0-9 '&.:-]*\(\d{1,2}[./-]\d{1,2}[./-]\d{2,4}\)\s*(\d+[A-Z]?\.?)?$/,
];

// ALL-CAPS lines that look like character cues but are directions.
const NOT_A_CHARACTER = new Set([
    'ANGLE ON', 'BACK TO', 'BACK TO SCENE', 'BLACK', 'CLOSE ON', 'CLOSE UP', 'CLOSE-UP',
    'CONTINUED', 'CONTINUOUS', 'CUT TO', 'CUT TO BLACK', 'DISSOLVE TO', 'END FLASHBACK',
    'END MONTAGE', 'END OF FLASHBACK', 'ESTABLISHING', 'EXTREME CLOSE UP', 'FADE IN',
    'FADE OUT', 'FADE TO BLACK', 'FLASH CUT', 'FLASHBACK', 'FREEZE FRAME', 'HARD CUT',
    'INSERT', 'INTERCUT', 'INTERCUT WITH', 'IRIS IN', 'IRIS OUT', 'JUMP CUT', 'LATER',
    'MATCH CUT', 'MOMENTS LATER', 'MONTAGE', 'OMITTED', 'OVER BLACK', 'POV', 'REVERSE ANGLE',
    'SERIES OF SHOTS', 'SMASH CUT', 'SMASH CUT TO', 'SPLIT SCREEN', 'SUPER', 'THE END',
    'TIME CUT', 'TITLE', 'TITLE CARD', 'WIDE', 'WIDE ON', 'WIDE SHOT', 'WIPE TO',
]);

const TIME_OF_DAY_MAP: Record<string, TimeOfDay> = {
    DAY: TimeOfDay.DAY,
    NIGHT: TimeOfDay.NIGHT,
    DAWN: TimeOfDay.DAWN,
    DUSK: TimeOfDay.DUSK,
    CONTINUOUS: TimeOfDay.CONTINUOUS,
    'MOMENTS LATER': TimeOfDay.MOMENTS_LATER,
    LATER: TimeOfDay.LATER,
    // common aliases
    MORNING: TimeOfDay.DAY,
    AFTERNOON: TimeOfDay.DAY,
    NOON: TimeOfDay.DAY,
    EVENING: TimeOfDay.NIGHT,
    MIDNIGHT: TimeOfDay.NIGHT,
    SUNSET: TimeOfDay.DUSK,
    SUNRISE: TimeOfDay.DAWN,
    'MAGIC HOUR': TimeOfDay.DUSK,
    MAGIC: TimeOfDay.DUSK,
    'SAME TIME': TimeOfDay.CONTINUOUS,
    SAME: TimeOfDay.CONTINUOUS,
};
// Longest keys first so "MOMENTS LATER" wins over "LATER".
const TIME_KEYS = Object.keys(TIME_OF_DAY_MAP).sort((a, b) => b.length - a.length);

// ─── Helpers ─────────────────────────────────────────────────────────────────

const normalizeSpace = (s: string) => s.replace(/[\t ]+/g, ' ').replace(/ {2,}/g, ' ').trim();
const stripRevisionMarks = (s: string) => s.replace(/(\s+\*+)+$/, '').trim();
const isFurniture = (line: string) => FURNITURE_RES.some((re) => re.test(line));

/** Story-day codes production drafts add to headings: "D1", "N2", "D12A", "DAY 3". */
const STORY_DAY_RE = /^(D|N|DAY|NIGHT)\s?\d{1,3}[A-Z]?$/i;

function matchTimeOfDay(segment: string): { tod: TimeOfDay; rest: string } | null {
    const seg = segment.trim().toUpperCase();
    for (const key of TIME_KEYS) {
        if (seg === key) return { tod: TIME_OF_DAY_MAP[key], rest: '' };
        if (seg.startsWith(key + ' ')) return { tod: TIME_OF_DAY_MAP[key], rest: seg.slice(key.length).trim() };
    }
    return null;
}

function mapIntExt(raw: string): IntExt {
    const norm = raw.toUpperCase().replace(/[.\s]/g, '');
    if (norm.includes('/')) return IntExt.INT_EXT;
    if (norm === 'EXT') return IntExt.EXT;
    return IntExt.INT;
}

interface HeadingParts {
    leadingNum: string | null;
    trailingNum: string | null;
    intExt: IntExt;
    location: string;
    timeOfDay: TimeOfDay;
    hasTimeOfDay: boolean;
}

/** Parse a heading line, or return null if the line is not a scene heading. */
export function parseHeadingLine(rawLine: string): HeadingParts | null {
    let raw = rawLine.replace(/\u00a0/g, ' ').replace(/([ \t]+\*+)+[ \t]*$/, '');

    // Margin numbers that extraction placed after a tab: "INT. ROOM - NIGHT\t1 \t1", "... DAY\t12 12".
    let tailNums: string[] = [];
    const tabTail = raw.match(new RegExp(`\\t[ \\t]*(${NUM}(?:[ \\t]+${NUM})?)[ \\t]*$`));
    if (tabTail && tabTail.index !== undefined) {
        tailNums = tabTail[1].trim().split(/[ \t]+/);
        raw = raw.slice(0, tabTail.index);
    }

    let line = normalizeSpace(raw);
    if (line.length > 160) return null;

    let leadingNum: string | null = null;
    const lead = line.match(new RegExp(`^(${NUM})\\s+(?=[A-Z])`));
    if (lead && PREFIX_RE.test(line.slice(lead[0].length))) {
        leadingNum = lead[1];
        line = line.slice(lead[0].length);
    }

    const prefix = line.match(PREFIX_RE);
    if (!prefix) return null;
    let rest = line.slice(prefix[0].length).trim();
    if (!rest) return null;

    // Headings are upper-case; tolerate the odd proper noun ("McDONALD'S").
    const letters = rest.replace(/[^A-Za-z]/g, '');
    if (letters.length === 0) return null;
    const upperRatio = letters.replace(/[^A-Z]/g, '').length / letters.length;
    if (upperRatio < 0.8) return null;

    // Space-separated margin numbers at the end. Only accepted when they repeat the
    // leading number or follow a time of day / parenthetical, so "EXT. HIGHWAY 101"
    // is never read as scene 101.
    if (tailNums.length === 0) {
        const plausible = (before: string) => {
            const lastSeg = before.split(/\s[-–—]+\s/).pop() ?? '';
            return before.endsWith(')') || (/\s[-–—]+\s/.test(before) && matchTimeOfDay(lastSeg) !== null);
        };
        const pair = rest.match(new RegExp(`\\s(${NUM})\\s+(${NUM})$`));
        const single = rest.match(new RegExp(`\\s(${NUM})$`));
        if (pair && pair.index !== undefined && (leadingNum || plausible(rest.slice(0, pair.index)))) {
            tailNums = [pair[1], pair[2]];
            rest = rest.slice(0, pair.index).trim();
        } else if (single && single.index !== undefined) {
            const before = rest.slice(0, single.index).trim();
            if ((leadingNum && single[1] === leadingNum) || plausible(before)) {
                tailNums = [single[1]];
                rest = before;
            }
        }
    }

    let trailingNum: string | null = tailNums.length ? tailNums[tailNums.length - 1] : null;
    if (!leadingNum && tailNums.length === 2) {
        leadingNum = tailNums[0];
    } else if (!leadingNum && tailNums.length === 1) {
        trailingNum = tailNums[0];
    }

    // Peel trailing parentheticals: "(FLASHBACK)", "(1985)". Story-day codes like "(N1)"
    // or "(D2A)" are scheduling marks, not part of the location, and are dropped.
    const modifiers: string[] = [];
    let m: RegExpMatchArray | null;
    while ((m = rest.match(/\s*\(([^()]*)\)$/))) {
        if (!STORY_DAY_RE.test(m[1].trim())) modifiers.unshift(m[1].trim());
        rest = rest.slice(0, rest.length - m[0].length).trim();
    }

    // Split on spaced dashes (keeps hyphenated words like SEMI-TRUCK intact).
    const segments = rest.split(/\s+[-–—]+\s+|\s*[-–—]{2,}\s*/).map((s) => s.trim()).filter(Boolean);
    let todIndex = -1;
    let tod: TimeOfDay = TimeOfDay.DAY;
    for (let i = 1; i < segments.length; i++) {
        const hit = matchTimeOfDay(segments[i]);
        if (hit) {
            todIndex = i;
            tod = hit.tod;
            if (hit.rest) modifiers.unshift(hit.rest); // "DAY 2" → keep "2"
            break;
        }
    }

    let locationSegs = segments;
    if (todIndex > 0) {
        locationSegs = segments.slice(0, todIndex);
        // Segments after the time of day that aren't themselves times ("FLASHBACK").
        for (const extra of segments.slice(todIndex + 1)) {
            if (!matchTimeOfDay(extra)) modifiers.push(extra);
        }
    }

    let location = locationSegs.join(' - ');
    if (modifiers.length) location += ' ' + modifiers.map((x) => `(${x})`).join(' ');

    return {
        leadingNum,
        trailingNum,
        intExt: mapIntExt(prefix[1]),
        location: location.slice(0, 500),
        timeOfDay: tod,
        hasTimeOfDay: todIndex > 0,
    };
}

/** Normalise a character cue line to a name, or null if it isn't a cue. */
function cueName(line: string): string | null {
    // Strip all trailing parentheticals: "JOHN (V.O.) (CONT'D)".
    let s = line;
    while (/\s*\([^)]*\)\s*$/.test(s)) s = s.replace(/\s*\([^)]*\)\s*$/, '');
    s = s.replace(/\s*\^$/, '').trim(); // dual-dialogue caret
    if (s.length < 2 || s.length > 40) return null;
    if (s !== s.toUpperCase()) return null;
    if (!/^[A-Z][A-Z0-9 \-'.#&]*$/.test(s)) return null;
    if ((s.match(/[A-Z]/g) ?? []).length < 2) return null;
    if (/[!?:]$/.test(s)) return null;
    if (/\.$/.test(s) && !/\b(JR|SR|DR|MR|MRS|MS|ST)\.$/.test(s)) return null;
    if (NOT_A_CHARACTER.has(s.replace(/\.$/, ''))) return null;
    if (parseHeadingLine(s)) return null;
    return s;
}

function looksLikeDialogue(next: string | undefined): boolean {
    if (!next) return false;
    if (/^\(.*\)$/.test(next)) return true; // parenthetical "(beat)"
    if (/[a-z]/.test(next)) return true;
    return /[!?.,…-]/.test(next) && !cueName(next); // shouted all-caps dialogue
}

// ─── Parser ──────────────────────────────────────────────────────────────────

/**
 * Turn extracted screenplay text into scenes. Pure function: exported for tests.
 */
export function parseScreenplayText(rawText: string): ParseResult {
    const lines = rawText
        .split('\n')
        .map((l) => l.replace(/^\s*\[S\d+\s*[-–—]\s*fallback\]\s*/i, '').trim()) // keep tabs: they mark margin numbers
        .filter((l) => l.length > 0);

    const scenes: ParsedScene[] = [];
    const omitted: string[] = [];
    const warnings: string[] = [];

    interface Building {
        sceneNumber: string | null; // null until read (may arrive on the line after the heading)
        mismatch: boolean;
        hasTimeOfDay: boolean;
        intExt: IntExt;
        scriptedLocationName: string;
        timeOfDay: TimeOfDay;
        body: string[];
    }
    let current: Building | null = null;
    let pendingNum: string | null = null; // from a "15 15" or lone "15" line just before a heading
    let skipEchoNum: string | null = null; // right-margin number emitted on its own line after the heading
    let generated = 0;
    let afterMore = false;

    const flush = () => {
        if (!current) return;
        const c = current;
        current = null;
        let needsReview = c.mismatch;
        let sceneNumber = c.sceneNumber;
        if (!sceneNumber) {
            generated++;
            sceneNumber = `S${scenes.length + 1}`;
            needsReview = true;
        } else if (scenes.some((s) => s.sceneNumber === sceneNumber)) {
            needsReview = true;
            warnings.push(`Scene number ${sceneNumber} appears more than once; both kept for review.`);
        }
        if (!c.hasTimeOfDay) warnings.push(`Scene ${sceneNumber}: no time of day in heading; defaulted to DAY.`);
        scenes.push({
            sceneNumber,
            sceneNumberNeedsReview: needsReview,
            intExt: c.intExt,
            scriptedLocationName: c.scriptedLocationName,
            timeOfDay: c.timeOfDay,
            sceneText: c.body.join('\n').trim(),
            characters: extractCharacters(c.body),
        });
    };

    for (let i = 0; i < lines.length; i++) {
        const line = lines[i];
        const heading = parseHeadingLine(line);

        if (heading) {
            flush();
            const { leadingNum, trailingNum } = heading;
            const mismatch = !!(leadingNum && trailingNum && leadingNum !== trailingNum);
            if (mismatch) {
                warnings.push(`Scene ${leadingNum}: margin numbers disagree (${leadingNum} / ${trailingNum}); using ${leadingNum}.`);
            }
            skipEchoNum = pendingNum && !leadingNum && !trailingNum ? pendingNum : null;
            current = {
                sceneNumber: leadingNum ?? trailingNum ?? pendingNum,
                mismatch,
                hasTimeOfDay: heading.hasTimeOfDay,
                intExt: heading.intExt,
                scriptedLocationName: heading.location,
                timeOfDay: heading.timeOfDay,
                body: [],
            };
            pendingNum = null;
            continue;
        }

        const stripped = stripRevisionMarks(normalizeSpace(line));

        // Scene-number-only lines from PDFs that put margin numbers on their own baseline.
        const pair = stripped.match(NUM_PAIR_RE);
        if (pair || (NUM_ONLY_RE.test(stripped) && /\d/.test(stripped))) {
            const num = pair ? pair[1] : stripped;
            if (skipEchoNum && num === skipEchoNum) {
                skipEchoNum = null;
                continue;
            }
            // Number printed just below its heading.
            if (current && current.sceneNumber === null && current.body.length === 0) {
                current.sceneNumber = num;
                continue;
            }
            // Number printed just above the next heading.
            if (lines[i + 1] && parseHeadingLine(lines[i + 1])) {
                pendingNum = num;
                continue;
            }
            // Otherwise it's a page number: furniture.
            continue;
        }
        skipEchoNum = null;

        const omit = stripped.match(OMITTED_RE);
        if (omit && stripped.length < 60) {
            flush();
            const nums = `${omit[1] ?? ''} ${omit[2] ?? ''}`.match(/\d+[A-Z]{0,3}(?:\s*[-–]\s*\d+[A-Z]{0,3})?/g) ?? [];
            for (const n of new Set(nums.map((x) => x.replace(/\s+/g, '')))) omitted.push(n);
            pendingNum = null;
            continue;
        }

        // Dialogue continued across a page: drop "(MORE)" and the repeated "NAME (CONT'D)" cue.
        if (stripped === '(MORE)') {
            afterMore = true;
            continue;
        }
        if (isFurniture(stripped)) continue;
        if (afterMore) {
            afterMore = false;
            if (/\(CONT['’]D\)/i.test(stripped) && cueName(stripped)) continue;
        }
        if (!current) continue; // title page / preamble

        // Pagination artefacts that would make unchanged scenes look modified.
        const clean = stripRevisionMarks(stripped.replace(/\s*\(CONT['’]D\)/gi, ''));
        if (clean) current.body.push(clean);
    }
    flush();

    if (generated > 0) {
        warnings.push(`${generated} scene(s) have no printed scene number; placeholder numbers assigned for AD review.`);
    }
    return { scenes, omitted, warnings };
}

function extractCharacters(lines: string[]): string[] {
    const chars = new Set<string>();
    for (let i = 0; i < lines.length; i++) {
        const name = cueName(lines[i]);
        if (name && looksLikeDialogue(lines[i + 1])) chars.add(name.replace(/\s+/g, ' '));
    }
    return Array.from(chars).sort();
}

@Injectable()
export class ScreenplayParserService {
    private readonly logger = new Logger(ScreenplayParserService.name);

    async parse(buffer: Buffer): Promise<ParseResult> {
        let text: string;
        const parser = new PDFParse({ data: buffer, verbosity: 0 });
        try {
            text = (await parser.getText()).text;
        } catch (err: any) {
            this.logger.warn(`PDF text extraction failed: ${err?.message ?? err}`);
            return { scenes: [], omitted: [], warnings: [`Could not read text from the PDF (${err?.message ?? 'unknown error'}).`] };
        } finally {
            await parser.destroy().catch(() => { /* ignore cleanup errors */ });
        }

        const result = this.parseText(text);
        if (result.scenes.length === 0) {
            result.warnings.push('No scene headings found. The PDF may be a scan or use a non-standard format.');
        }
        this.logger.log(`Parsed ${result.scenes.length} scenes, ${result.omitted.length} omitted, ${result.warnings.length} warnings`);
        return result;
    }

    parseText(text: string): ParseResult {
        return parseScreenplayText(text);
    }
}
