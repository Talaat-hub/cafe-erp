import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['**/*.test.ts'],
    exclude: ['**/node_modules/**', '**/dist/**'],
    coverage: {
      provider: 'v8',
      include: [
        'packages/*/src/**',
        'apps/desktop/src/main/**',
        'apps/desktop/src/renderer/**/*.ts',
        'scripts/**',
      ],
      // main.ts and preload.ts are Electron wiring; covered by the E2E smoke instead.
      exclude: ['apps/desktop/src/main/main.ts'],
      reporter: ['text', 'html', 'json-summary'],
    },
  },
});
