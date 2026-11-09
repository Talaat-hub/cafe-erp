import { defineConfig } from 'vitest/config';

// Integration tests run against a real single-node replica set started from the MongoDB that is
// already installed on the machine (ADR-019: never downloaded). Missing MongoDB fails the run.
export default defineConfig({
  test: {
    include: ['**/*.int.test.ts'],
    exclude: ['**/node_modules/**', '**/dist/**'],
    fileParallelism: false,
    testTimeout: 120_000,
    hookTimeout: 180_000,
    coverage: {
      provider: 'v8',
      include: ['apps/store-node/src/**'],
      reportsDirectory: 'coverage/integration',
      reporter: ['text', 'html', 'json-summary'],
    },
  },
});
