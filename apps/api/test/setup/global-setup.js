/*
 * Integration tests run against a throwaway Postgres database, migrated with the real
 * migrations. Point TEST_DATABASE_URL at any Postgres server (default: local, current user).
 */
const { execFileSync } = require('child_process');
const os = require('os');
const path = require('path');

const DB_DIR = path.resolve(__dirname, '../../../../packages/db');
const PRISMA = path.join(DB_DIR, 'node_modules/.bin/prisma');

module.exports = async () => {
    const admin = new URL(process.env.TEST_DATABASE_URL || `postgresql://${os.userInfo().username}@localhost:5432/postgres`);
    const name = `artboard_test_${process.pid}_${Date.now()}`;
    const url = new URL(admin.toString());
    url.pathname = `/${name}`;

    execFileSync(PRISMA, ['db', 'execute', '--url', admin.toString(), '--stdin'], {
        cwd: DB_DIR,
        input: `CREATE DATABASE "${name}"`,
        stdio: ['pipe', 'ignore', 'inherit'],
    });
    execFileSync(PRISMA, ['migrate', 'deploy'], {
        cwd: DB_DIR,
        env: { ...process.env, DATABASE_URL: url.toString() },
        stdio: ['ignore', 'ignore', 'inherit'],
    });

    process.env.DATABASE_URL = url.toString();
    process.env.ARTBOARD_TEST_DB = name;
    process.env.ARTBOARD_TEST_ADMIN_URL = admin.toString();
};
