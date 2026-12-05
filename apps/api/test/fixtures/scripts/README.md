# Screenplay parser fixtures

| Folder | What | Tracked |
|---|---|---|
| `synthetic/` | PDFs rendered from `synthetic-specs.js` (original placeholder content) + `.expected.json` | yes |
| `text/` | Extracted-text samples for layouts pdfkit can't reproduce (tab-separated margin numbers, number pairs on their own line) | yes |
| `private/` | Real scripts for local regression testing | **no** (gitignored) |

- Regenerate synthetic PDFs after editing specs: `pnpm --filter @artboard/api fixtures:generate`
- Add a real script: `pnpm --filter @artboard/api fixtures:draft ~/path/script.pdf`, then correct the drafted `private/<name>.expected.json` by hand. Every `private/*.pdf` with an expected file runs in `pnpm --filter @artboard/api test`.
