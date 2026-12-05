/** @type {import('jest').Config} */
const base = {
    preset: 'ts-jest',
    testEnvironment: 'node',
    moduleFileExtensions: ['ts', 'js', 'json'],
    transform: { '^.+\\.ts$': ['ts-jest', { tsconfig: 'tsconfig.json', isolatedModules: true }] },
};

module.exports = {
    projects: [
        { ...base, displayName: 'unit', testMatch: ['<rootDir>/src/**/*.spec.ts'] },
        {
            ...base,
            displayName: 'integration',
            testMatch: ['<rootDir>/test/**/*.int-spec.ts'],
            globalSetup: '<rootDir>/test/setup/global-setup.js',
            globalTeardown: '<rootDir>/test/setup/global-teardown.js',
        },
    ],
};
