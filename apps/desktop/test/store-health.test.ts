import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import type { CafeBridge, StoreHealth } from '@cafe-erp/contracts';
import { clientConfigPath, fetchStoreHealth } from '../src/main/store-node-client.ts';
import { backupWarning, loadStoreHealth } from '../src/renderer/store-health.ts';
import { AUTH_STUBS } from './stubs.ts';

const healthy: StoreHealth = {
  status: 'ok',
  code: null,
  db: 'up',
  disk: { status: 'ok', freeMb: 50_000 },
  backup: { status: 'ok', lastAt: '2026-11-09T03:00:00.000Z', code: null },
  audit: 'ok',
  schemaVersion: '202611091200_init',
  serviceVersion: '0.1.0',
};
const TOKEN = 'k'.repeat(43);

const dir = mkdtempSync(join(tmpdir(), 'cafe-client-'));
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});
const cfg = join(dir, 'client.json');
writeFileSync(cfg, JSON.stringify({ port: 4780, token: TOKEN }));

function respond(
  status: number,
  body: unknown,
): { fetch: typeof fetch; calls: [string, RequestInit][] } {
  const calls: [string, RequestInit][] = [];
  const fake = (url: string | URL | Request, init?: RequestInit) => {
    calls.push([url instanceof Request ? url.url : url.toString(), init ?? {}]);
    return Promise.resolve(new Response(JSON.stringify(body), { status }));
  };
  return { fetch: fake, calls };
}

describe('fetchStoreHealth (main process, TB-2)', () => {
  it('calls loopback only, with the bearer token, and returns validated health', async () => {
    const f = respond(200, healthy);
    await expect(fetchStoreHealth(cfg, f.fetch)).resolves.toEqual({ ok: true, data: healthy });
    const [url, init] = f.calls[0] ?? ['', {}];
    expect(url).toBe('http://127.0.0.1:4780/api/v1/health');
    expect(new Headers(init.headers).get('authorization')).toBe(`Bearer ${TOKEN}`);
  });

  it('passes 503 maintenance health through as data', async () => {
    const down = { ...healthy, status: 'maintenance', code: 'HEALTH_DB_DOWN', db: 'down' };
    await expect(fetchStoreHealth(cfg, respond(503, down).fetch)).resolves.toEqual({
      ok: true,
      data: down,
    });
  });

  it('maps a missing config to STORE_NODE_UNAVAILABLE (not set up)', async () => {
    await expect(
      fetchStoreHealth(join(dir, 'none.json'), respond(200, healthy).fetch),
    ).resolves.toMatchObject({
      ok: false,
      error: { code: 'STORE_NODE_UNAVAILABLE' },
    });
  });

  it('maps a connection failure to STORE_NODE_UNAVAILABLE', async () => {
    const refuse = (() => Promise.reject(new TypeError('fetch failed'))) as typeof fetch;
    await expect(fetchStoreHealth(cfg, refuse)).resolves.toMatchObject({
      ok: false,
      error: { code: 'STORE_NODE_UNAVAILABLE' },
    });
  });

  it('passes a typed Store Node error envelope through without details', async () => {
    const env = {
      error: {
        code: 'STORE_NODE_UNAUTHORIZED',
        message: 'Unauthorized.',
        correlationId: 'c',
        retryable: false,
      },
    };
    await expect(fetchStoreHealth(cfg, respond(401, env).fetch)).resolves.toEqual({
      ok: false,
      error: { code: 'STORE_NODE_UNAUTHORIZED', message: 'Unauthorized.' },
    });
  });

  it('rejects an unexpected response shape instead of trusting it', async () => {
    await expect(
      fetchStoreHealth(cfg, respond(200, { ...healthy, token: TOKEN }).fetch),
    ).resolves.toMatchObject({
      ok: false,
      error: { code: 'RPC_INTERNAL_ERROR' },
    });
  });

  it('locates client.json like the Store Node does', () => {
    expect(clientConfigPath({ CAFE_ERP_DATA_DIR: 'X:\\d' })).toBe(
      join('X:\\d', 'config', 'client.json'),
    );
  });
});

describe('loadStoreHealth (renderer, FND-002)', () => {
  const bridge = (r: Awaited<ReturnType<CafeBridge['getStoreHealth']>>): CafeBridge => ({
    getAppInfo: () => Promise.reject(new Error('unused')),
    getStoreHealth: () => Promise.resolve(r),
    ...AUTH_STUBS,
  });

  it('ok only when the Store Node confirms ok', async () => {
    await expect(loadStoreHealth(bridge({ ok: true, data: healthy }))).resolves.toEqual({
      kind: 'ok',
      health: healthy,
    });
  });

  it('DB down is a blocking maintenance state with the support code', async () => {
    const down: StoreHealth = {
      ...healthy,
      status: 'maintenance',
      code: 'HEALTH_DB_DOWN',
      db: 'down',
    };
    await expect(loadStoreHealth(bridge({ ok: true, data: down }))).resolves.toMatchObject({
      kind: 'maintenance',
      code: 'HEALTH_DB_DOWN',
    });
  });

  it('an RPC error is maintenance, never a blank or ok screen', async () => {
    const r = await loadStoreHealth(
      bridge({ ok: false, error: { code: 'STORE_NODE_UNAVAILABLE', message: 'x' } }),
    );
    expect(r).toMatchObject({ kind: 'maintenance', code: 'STORE_NODE_UNAVAILABLE' });
  });

  it('a missing bridge or rejected call is maintenance', async () => {
    await expect(loadStoreHealth(undefined)).resolves.toMatchObject({
      code: 'RPC_BRIDGE_UNAVAILABLE',
    });
    const broken: CafeBridge = {
      getAppInfo: () => Promise.reject(new Error('x')),
      getStoreHealth: () => Promise.reject(new Error('ipc down')),
      ...AUTH_STUBS,
    };
    await expect(loadStoreHealth(broken)).resolves.toMatchObject({ code: 'RPC_TRANSPORT_FAILED' });
  });
});

describe('backupWarning (OPS-003: loud, never blocking)', () => {
  it('is silent when the last backup is fine', () => {
    expect(backupWarning(healthy)).toBeNull();
  });

  it.each([
    [
      { status: 'failed', lastAt: null, code: 'BACKUP_DESTINATION_UNAVAILABLE' },
      'BACKUP_DESTINATION_UNAVAILABLE',
    ],
    [{ status: 'stale', lastAt: '2026-11-01T03:00:00.000Z', code: null }, 'more than a day old'],
    [{ status: 'never', lastAt: null, code: null }, 'No backup'],
  ] as const)('warns for %j', (backup, text) => {
    expect(backupWarning({ ...healthy, backup })).toContain(text);
  });

  it('DISK_LOW is a blocking maintenance state with a plain message', async () => {
    const full: StoreHealth = {
      ...healthy,
      status: 'maintenance',
      code: 'DISK_LOW',
      disk: { status: 'low', freeMb: 100 },
    };
    const bridge: CafeBridge = {
      getAppInfo: () => Promise.reject(new Error('unused')),
      getStoreHealth: () => Promise.resolve({ ok: true, data: full }),
      ...AUTH_STUBS,
    };
    await expect(loadStoreHealth(bridge)).resolves.toMatchObject({
      kind: 'maintenance',
      code: 'DISK_LOW',
      message: expect.stringContaining('disk is almost full') as string,
    });
  });
});
