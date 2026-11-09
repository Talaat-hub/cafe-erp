import { builtinModules } from 'node:module';
import { resolve } from 'node:path';
import react from '@vitejs/plugin-react';
import { defineConfig, type UserConfig } from 'vite';

const external = ['electron', ...builtinModules, ...builtinModules.map((m) => `node:${m}`)];

// One config, three targets: `vite build` (renderer), `--mode main`, `--mode preload`.
export default defineConfig(({ mode }): UserConfig => {
  if (mode === 'main' || mode === 'preload') {
    return {
      build: {
        outDir: `dist/${mode}`,
        emptyOutDir: true,
        target: 'node22',
        minify: false,
        lib: {
          entry: resolve(import.meta.dirname, `src/${mode}/${mode}.ts`),
          formats: ['cjs'],
          fileName: () => `${mode}.cjs`,
        },
        rolldownOptions: { external },
      },
    };
  }
  return {
    root: resolve(import.meta.dirname, 'src/renderer'),
    base: './',
    plugins: [react()],
    build: {
      outDir: resolve(import.meta.dirname, 'dist/renderer'),
      emptyOutDir: true,
      target: 'chrome140',
      sourcemap: false,
    },
  };
});
