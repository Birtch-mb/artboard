/**
 * Matches the scenes of a newly uploaded script version to the production's
 * logical scenes (SceneKeys). Pure: no database access.
 *
 * Order of precedence:
 *   1. exact     - identical heading and text to exactly one previous scene
 *                  (unchanged, renumbered or previously unnumbered; not a guess)
 *   2. number    - the scene's number was read cleanly and a key already has it
 *   3. suggested - similar heading and text; an AD must confirm or reject
 *   4. none      - a new scene
 */

export interface IncomingScene {
    sceneNumber: string;
    sceneNumberNeedsReview: boolean;
    intExt: string;
    scriptedLocationName: string;
    timeOfDay: string;
    sceneText: string | null;
}

export interface PreviousScene {
    sceneKeyId: string;
    sceneNumber: string;
    intExt: string;
    scriptedLocationName: string;
    timeOfDay: string;
    sceneText: string | null;
}

export type SceneMatch =
    | { kind: 'number'; sceneKeyId: string }
    | { kind: 'exact'; sceneKeyId: string }
    | { kind: 'suggested'; sceneKeyId: string; score: number }
    | { kind: 'none' };

/** Below this a pair is not worth an AD's time. */
export const SUGGESTION_THRESHOLD = 0.6;

const tokens = (s: string | null): string[] =>
    (s ?? '').toLowerCase().split(/[^a-z0-9']+/).filter(Boolean);

const normalize = (s: string | null) => tokens(s).join(' ');

const signature = (s: IncomingScene | PreviousScene) =>
    `${s.intExt}|${normalize(s.scriptedLocationName)}|${s.timeOfDay}|${normalize(s.sceneText)}`;

function jaccard(a: string[], b: string[]): number {
    const A = new Set(a);
    const B = new Set(b);
    if (A.size === 0 && B.size === 0) return 1;
    let inter = 0;
    for (const t of A) if (B.has(t)) inter++;
    return inter / (A.size + B.size - inter);
}

function cosine(a: string[], b: string[]): number {
    if (a.length === 0 && b.length === 0) return 1;
    if (a.length === 0 || b.length === 0) return 0;
    const count = (ts: string[]) => {
        const m = new Map<string, number>();
        for (const t of ts) m.set(t, (m.get(t) ?? 0) + 1);
        return m;
    };
    const A = count(a);
    const B = count(b);
    let dot = 0;
    for (const [t, n] of A) dot += n * (B.get(t) ?? 0);
    const norm = (m: Map<string, number>) => Math.sqrt([...m.values()].reduce((s, n) => s + n * n, 0));
    return dot / (norm(A) * norm(B));
}

/** 0..1 likelihood that two scenes are versions of the same logical scene. */
export function sceneSimilarity(a: IncomingScene | PreviousScene, b: IncomingScene | PreviousScene): number {
    const location = jaccard(tokens(a.scriptedLocationName), tokens(b.scriptedLocationName));
    const text = cosine(tokens(a.sceneText), tokens(b.sceneText));
    const intExt = a.intExt === b.intExt ? 1 : 0;
    // A rewritten scene usually keeps its setting; a different setting with similar
    // words (a repeated beat in another room) is a weak candidate.
    return Math.round((0.25 * location + 0.65 * text + 0.1 * intExt) * 1000) / 1000;
}

export function matchScenes(
    incoming: IncomingScene[],
    keysByNumber: Map<string, string>,
    previous: PreviousScene[],
): SceneMatch[] {
    const result: SceneMatch[] = incoming.map(() => ({ kind: 'none' }));
    const claimed = new Set<string>();
    const open = () => incoming.map((_, i) => i).filter((i) => result[i].kind === 'none');
    const candidates = () => previous.filter((p) => !claimed.has(p.sceneKeyId));

    // 1. Identical heading and text, only when unambiguous on both sides. Stronger
    //    evidence than a number: writers' drafts renumber everything after an insert.
    const bySig = <T>(items: T[], sig: (t: T) => string) => {
        const m = new Map<string, T[]>();
        for (const it of items) m.set(sig(it), [...(m.get(sig(it)) ?? []), it]);
        return m;
    };
    const prevBySig = bySig<PreviousScene>(previous, signature);
    for (const [sig, idxs] of bySig(open(), (i) => signature(incoming[i]))) {
        const prev = prevBySig.get(sig);
        if (idxs.length === 1 && prev?.length === 1) {
            result[idxs[0]] = { kind: 'exact', sceneKeyId: prev[0].sceneKeyId };
            claimed.add(prev[0].sceneKeyId);
        }
    }

    // 2. Confirmed numbers.
    for (const i of open()) {
        const s = incoming[i];
        if (s.sceneNumberNeedsReview) continue;
        const key = keysByNumber.get(s.sceneNumber);
        if (key && !claimed.has(key)) {
            result[i] = { kind: 'number', sceneKeyId: key };
            claimed.add(key);
        }
    }

    // 3. Similar scenes, best pairs first, each previous scene suggested at most once.
    const pairs: { i: number; key: string; score: number }[] = [];
    for (const i of open()) {
        for (const p of candidates()) {
            const score = sceneSimilarity(incoming[i], p);
            if (score >= SUGGESTION_THRESHOLD) pairs.push({ i, key: p.sceneKeyId, score });
        }
    }
    pairs.sort((a, b) => b.score - a.score);
    for (const { i, key, score } of pairs) {
        if (result[i].kind !== 'none' || claimed.has(key)) continue;
        result[i] = { kind: 'suggested', sceneKeyId: key, score };
        claimed.add(key);
    }

    return result;
}
