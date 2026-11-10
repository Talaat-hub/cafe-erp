import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['**/*.test.ts'],
    // *.int.test.ts need a real MongoDB: `npm run test:integration`.
    exclude: ['**/node_modules/**', '**/dist/**', '**/*.int.test.ts'],
    // Kit and auth tests run real Argon2id in pure JS (ADR-027): up to ~1.5 s a call, slower on CI.
    testTimeout: 30_000,
    coverage: {
      provider: 'v8',
      include: [
        'packages/*/src/**',
        'apps/desktop/src/main/**',
        'apps/desktop/src/renderer/**/*.ts',
        'apps/store-node/src/**',
        'scripts/**',
      ],
      // Entry points and Electron wiring: covered by the E2E smoke and CLI tests (child processes).
      exclude: [
        'apps/desktop/src/main/main.ts',
        'apps/store-node/src/store-node.ts',
        'apps/store-node/src/provision.ts',
      ],
      reporter: ['text', 'html', 'json-summary'],
    },
  },
});
