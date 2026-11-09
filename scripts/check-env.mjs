// @ts-check
// Setup check: fails with a typed code when Node or Electron is missing or on the wrong version.
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

export const REQUIRED_NODE_MAJOR = 24;

/**
 * @param {{ nodeVersion: string, electronVersion: string | null, expectedElectron: string | null, nodeOnly: boolean }} input
 * @returns {{ code: string, message: string }[]}
 */
export function checkEnvironment({ nodeVersion, electronVersion, expectedElectron, nodeOnly }) {
  const errors = [];
  const major = Number(/^v?(\d+)\./.exec(nodeVersion)?.[1]);
  if (major !== REQUIRED_NODE_MAJOR) {
    errors.push({
      code: 'SETUP_NODE_VERSION_UNSUPPORTED',
      message: `Node ${REQUIRED_NODE_MAJOR}.x is required; found ${nodeVersion}. See .nvmrc.`,
    });
  }
  if (nodeOnly) return errors;
  if (electronVersion === null) {
    errors.push({
      code: 'SETUP_ELECTRON_MISSING',
      message: 'Electron is not installed. Run `npm ci` from the repository root.',
    });
  } else if (electronVersion !== expectedElectron) {
    errors.push({
      code: 'SETUP_ELECTRON_VERSION_MISMATCH',
      message: `Electron ${String(expectedElectron)} is pinned; found ${electronVersion}. Run \`npm ci\`.`,
    });
  }
  return errors;
}

/** @param {string} id */
function readVersion(id) {
  try {
    const pkg = /** @type {{ version: string }} */ (createRequire(import.meta.url)(id));
    return pkg.version;
  } catch {
    return null;
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const desktop = /** @type {{ devDependencies: Record<string, string> }} */ (
    createRequire(import.meta.url)('../apps/desktop/package.json')
  );
  const errors = checkEnvironment({
    nodeVersion: process.version,
    electronVersion: readVersion('electron/package.json'),
    expectedElectron: desktop.devDependencies['electron'] ?? null,
    nodeOnly: process.argv.includes('--node-only'),
  });
  for (const e of errors) console.error(`${e.code}: ${e.message}`);
  process.exitCode = errors.length > 0 ? 1 : 0;
}
