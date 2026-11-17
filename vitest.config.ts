import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['**/*.test.ts'],
    // *.int.test.ts need a real MongoDB: `npm run test:integration`.
    exclude: ['**/node_modules/**', '**/dist/**', '**/*.int.test.ts'],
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
