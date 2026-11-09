import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { checkEnvironment } from './check-env.mjs';

const base = { electronVersion: '45.2.3', expectedElectron: '45.2.3', nodeOnly: false };

describe('check-env', () => {
  it('passes on Node 24 with the pinned Electron', () => {
    expect(checkEnvironment({ ...base, nodeVersion: 'v24.19.0' })).toEqual([]);
  });

  it.each(['v22.12.0', 'v25.0.0', 'garbage'])('rejects Node %s with a typed code', (v) => {
    expect(checkEnvironment({ ...base, nodeVersion: v }).map((e) => e.code)).toEqual([
      'SETUP_NODE_VERSION_UNSUPPORTED',
    ]);
  });

  it('rejects missing Electron', () => {
    const errors = checkEnvironment({ ...base, nodeVersion: 'v24.1.0', electronVersion: null });
    expect(errors.map((e) => e.code)).toEqual(['SETUP_ELECTRON_MISSING']);
  });

  it('rejects an Electron version that differs from the pin', () => {
    const errors = checkEnvironment({ ...base, nodeVersion: 'v24.1.0', electronVersion: '44.0.0' });
    expect(errors.map((e) => e.code)).toEqual(['SETUP_ELECTRON_VERSION_MISMATCH']);
  });

  it('skips the Electron check in --node-only mode (preinstall)', () => {
    expect(
      checkEnvironment({ ...base, nodeVersion: 'v24.1.0', electronVersion: null, nodeOnly: true }),
    ).toEqual([]);
  });
});

describe('check-env CLI', () => {
  it('passes --node-only on the CI/runtime Node and prints nothing', () => {
    const r = spawnSync(
      process.execPath,
      [join(import.meta.dirname, 'check-env.mjs'), '--node-only'],
      {
        encoding: 'utf8',
      },
    );
    expect(r.status).toBe(0);
    expect(r.stderr).toBe('');
  });
});
