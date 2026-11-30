/** Firestore-emulator integration tests. Run via `npm run test:emulator`. */
/** @type {import('jest').Config} */
module.exports = {
  preset: 'ts-jest',
  testEnvironment: 'node',
  roots: ['<rootDir>/tests/emulator'],
  testMatch: ['**/*.test.ts'],
  moduleNameMapper: {
    '^server-only$': '<rootDir>/tests/helpers/server-only-stub.js',
    '^@/(.*)$': '<rootDir>/$1',
  },
  setupFilesAfterEnv: ['<rootDir>/tests/emulator/setup.ts'],
};
