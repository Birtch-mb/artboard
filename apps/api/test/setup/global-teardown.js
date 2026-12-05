const { execFileSync } = require('child_process');
const path = require('path');

const DB_DIR = path.resolve(__dirname, '../../../../packages/db');

module.exports = async () => {
    const name = process.env.ARTBOARD_TEST_DB;
    if (!name || process.env.KEEP_TEST_DB) return;
    execFileSync(path.join(DB_DIR, 'node_modules/.bin/prisma'), ['db', 'execute', '--url', process.env.ARTBOARD_TEST_ADMIN_URL, '--stdin'], {
        cwd: DB_DIR,
        input: `DROP DATABASE IF EXISTS "${name}" WITH (FORCE)`,
        stdio: ['pipe', 'ignore', 'inherit'],
    });
};
