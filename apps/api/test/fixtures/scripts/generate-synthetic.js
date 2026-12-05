#!/usr/bin/env node
/*
 * Renders the synthetic screenplay fixtures in synthetic-specs.js to PDF, plus an
 * .expected.json describing the scenes the parser should produce.
 *
 *   pnpm --filter @artboard/api fixtures:generate
 *
 * Layout follows US screenplay conventions (Courier 12, 1.5" left margin) and mimics
 * the way different writing apps place scene numbers, page furniture and revision marks.
 */
const fs = require('fs');
const path = require('path');
const PDFDocument = require('pdfkit');
const specs = require('./synthetic-specs');

const OUT = path.join(__dirname, 'synthetic');
const LINE = 12;
const TOP = 72;
const BOTTOM = 720;
const X = { leftNum: 54, heading: 108, action: 108, paren: 216, dialogue: 180, cue: 252, rightNum: 540, star: 562 };

function wrap(text, width) {
    const out = [];
    let line = '';
    for (const word of text.split(/\s+/)) {
        if ((line + ' ' + word).trim().length > width) {
            out.push(line);
            line = word;
        } else line = (line + ' ' + word).trim();
    }
    if (line) out.push(line);
    return out;
}

function render(spec) {
    const doc = new PDFDocument({ size: 'LETTER', margin: 0, info: { CreationDate: new Date(0), Title: spec.name } });
    const chunks = [];
    doc.on('data', (c) => chunks.push(c));
    doc.font('Courier').fontSize(12);

    let page = 1;
    let y = TOP;
    let currentNum = null;
    const text = (x, t, yy = y) => doc.text(t, x, yy, { lineBreak: false });
    const star = (yy = y) => spec.revision && text(X.star, '*', yy);

    const header = () => {
        if (page > 1) text(504, `${page}.`, 36);
        if (spec.revision) text(72, spec.revision, 36);
    };

    const numbers = (num, yy, rightNum) => {
        if (!num || spec.numbering === 'none') return;
        const dy = spec.numbering === 'both-offset' ? -14 : 0;
        text(X.leftNum, num, yy + dy);
        if (spec.numbering !== 'left') text(X.rightNum, rightNum ?? num, yy + dy);
    };

    const newPage = (midScene) => {
        if (midScene && spec.continueds) text(432, '(CONTINUED)', BOTTOM + LINE);
        doc.addPage();
        page++;
        y = TOP;
        header();
        if (midScene && spec.continueds) {
            text(X.heading, page > 2 ? `CONTINUED: (${page - 1})` : 'CONTINUED:');
            numbers(currentNum, y);
            y += 2 * LINE;
        }
    };

    const ensure = (lines, midScene = true) => {
        if (y + lines * LINE > BOTTOM) newPage(midScene);
    };

    header();
    for (const scene of spec.scenes) {
        if (scene.omitted) {
            ensure(2, false);
            const n = scene.omitted;
            if (spec.numbering !== 'none') text(X.leftNum, n);
            text(X.heading, 'OMITTED');
            if (spec.numbering === 'both' || spec.numbering === 'both-offset') text(X.rightNum, n);
            y += 2 * LINE;
            continue;
        }

        ensure(4, false);
        currentNum = scene.num ?? null;
        text(X.heading, scene.heading);
        numbers(scene.num, y, scene.rightNum);
        if (scene.revised) star();
        y += 2 * LINE;

        for (const block of scene.blocks) {
            const revised = block.revised || scene.revised;
            if (block.action) {
                const lines = wrap(block.action, 60);
                ensure(lines.length);
                for (const l of lines) { text(X.action, l); if (revised) star(); y += LINE; }
                y += LINE;
            } else if (block.say) {
                const cue = block.ext ? `${block.say} ${block.ext}` : block.say;
                const lines = wrap(block.line, 35);
                const extra = block.paren ? 1 : 0;
                const room = Math.floor((BOTTOM - y) / LINE) - 1 - extra - 1; // cue + paren + (MORE)
                const at = block.breakAfter ?? (lines.length >= 4 && room >= 2 && room < lines.length ? room : 0);
                if (at > 0) {
                    // Split dialogue across pages: (MORE) / NAME (CONT'D)
                    text(X.cue, cue); y += LINE;
                    if (block.paren) { text(X.paren, block.paren); y += LINE; }
                    for (const l of lines.slice(0, at)) { text(X.dialogue, l); if (revised) star(); y += LINE; }
                    text(X.cue, '(MORE)'); y += LINE;
                    newPage(true);
                    text(X.cue, `${block.say} (CONT'D)`); y += LINE;
                    for (const l of lines.slice(at)) { text(X.dialogue, l); if (revised) star(); y += LINE; }
                } else {
                    ensure(1 + extra + lines.length);
                    text(X.cue, cue); y += LINE;
                    if (block.paren) { text(X.paren, block.paren); y += LINE; }
                    for (const l of lines) { text(X.dialogue, l); if (revised) star(); y += LINE; }
                }
                y += LINE;
            } else if (block.transition) {
                ensure(1);
                text(432, block.transition);
                y += 2 * LINE;
            }
        }
    }

    doc.end();
    return new Promise((resolve) => doc.on('end', () => resolve(Buffer.concat(chunks))));
}

function expected(spec) {
    const scenes = [];
    const omitted = [];
    for (const scene of spec.scenes) {
        if (scene.omitted) {
            omitted.push(scene.omitted);
            continue;
        }
        const e = scene.expect;
        const characters = [...new Set(scene.blocks.filter((b) => b.say).map((b) => b.say))].sort();
        const noNumber = !scene.num || spec.numbering === 'none';
        scenes.push({
            sceneNumber: e.number ?? (noNumber ? `S${scenes.length + 1}` : scene.num),
            sceneNumberNeedsReview: e.review ?? noNumber,
            intExt: e.intExt ?? 'INT',
            scriptedLocationName: e.location,
            timeOfDay: e.tod ?? 'DAY',
            characters: e.characters ?? characters,
        });
    }
    return { description: spec.description, scenes, omitted };
}

(async () => {
    fs.mkdirSync(OUT, { recursive: true });
    for (const spec of specs) {
        fs.writeFileSync(path.join(OUT, `${spec.name}.pdf`), await render(spec));
        fs.writeFileSync(path.join(OUT, `${spec.name}.expected.json`), JSON.stringify(expected(spec), null, 2) + '\n');
        console.log(`wrote ${spec.name}`);
    }
})();
