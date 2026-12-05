#!/usr/bin/env node
/*
 * Draft an .expected.json for a real script so it can join the fixture corpus.
 *
 *   pnpm --filter @artboard/api fixtures:draft path/to/script.pdf
 *
 * Copies the PDF into test/fixtures/scripts/private/ (gitignored) and writes what the
 * parser currently produces. Review and correct the JSON by hand: it becomes the truth
 * the parser is tested against.
 */
const fs = require('fs');
const path = require('path');
const ts = require('typescript');
// Minimal on-the-fly TS loader (no ts-node dependency).
require.extensions['.ts'] = (m, file) => {
    const { outputText } = ts.transpileModule(fs.readFileSync(file, 'utf8'), {
        compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2021, experimentalDecorators: true, esModuleInterop: true },
    });
    m._compile(outputText, file);
};
const { ScreenplayParserService } = require('../../../src/scripts/screenplay-parser.service');

(async () => {
    const src = process.argv[2];
    if (!src) {
        console.error('usage: fixtures:draft <script.pdf>');
        process.exit(1);
    }
    const dir = path.join(__dirname, 'private');
    fs.mkdirSync(dir, { recursive: true });
    const base = path.basename(src, path.extname(src)).replace(/[^\w.-]+/g, '-');
    const pdf = path.join(dir, `${base}.pdf`);
    if (path.resolve(src) !== pdf) fs.copyFileSync(src, pdf);

    const result = await new ScreenplayParserService().parse(fs.readFileSync(pdf));
    const expected = {
        description: `DRAFT from parser output — review every scene before trusting this file.`,
        scenes: result.scenes.map(({ sceneText, ...s }) => s),
        omitted: result.omitted,
    };
    fs.writeFileSync(path.join(dir, `${base}.expected.json`), JSON.stringify(expected, null, 2) + '\n');
    console.log(`${result.scenes.length} scenes, ${result.omitted.length} omitted -> private/${base}.expected.json`);
    for (const w of result.warnings) console.log(`  warning: ${w}`);
})();
