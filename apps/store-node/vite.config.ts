import { builtinModules } from 'node:module';
import { resolve } from 'node:path';
import { defineConfig, type UserConfig } from 'vite';

// Self-contained bundles: the installer ships no node_modules. Only Node built-ins and the MongoDB
// driver's optional peers (loaded inside try/catch, absent by design) stay external.
const external = [
  ...builtinModules,
  ...builtinModules.map((m) => `node:${m}`),
  'kerberos',
  'snappy',
  'socks',
  'gcp-metadata',
  'mongodb-client-encryption',
  '@mongodb-js/zstd',
  '@aws-sdk/credential-providers',
];

// One entry per CLI: `vite build --mode <store-node|provision|backup|restore|support-bundle>`.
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
  // Resolve packages for Node, never their `browser` builds (pino's browser build has no
  // `symbols`, which broke the bundled Store Node at startup).
  resolve: { mainFields: ['module', 'main'], conditions: ['node', 'module'] },
}));
