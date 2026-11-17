import { builtinModules } from 'node:module';
import { resolve } from 'node:path';
import { defineConfig, type UserConfig } from 'vite';

// Runtime dependencies stay in node_modules: the MongoDB driver loads optional peers at runtime.
const external = [
  'fastify',
  'mongodb',
  ...builtinModules,
  ...builtinModules.map((m) => `node:${m}`),
];

// Two entry points: `--mode store-node` (the service) and `--mode provision` (the setup CLI).
export default defineConfig(({ mode }): UserConfig => ({
  build: {
    outDir: 'dist',
    emptyOutDir: false,
    target: 'node24',
    minify: false,
    lib: {
      entry: resolve(import.meta.dirname, `src/${mode}.ts`),
      formats: ['cjs'],
      fileName: () => `${mode}.cjs`,
    },
    rolldownOptions: { external },
  },
}));
