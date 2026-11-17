import { describe, expect, it } from 'vitest';
import type { RpcResult, StoreHealth } from '@cafe-erp/contracts';
import { SESSION_STUB } from '../../test/stubs.ts';
import { handleRpc, type RpcContext } from './rpc.ts';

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

function ctxWith(health: () => Promise<RpcResult<StoreHealth>>, appName = 'Cafe ERP'): RpcContext {
  return { appName, appVersion: '0.1.0', getStoreHealth: health, session: SESSION_STUB };
}
const ctx = ctxWith(() => Promise.resolve({ ok: true, data: healthy }));

describe('handleRpc', () => {
  it('returns typed AppInfo for a valid getAppInfo call', async () => {
    await expect(handleRpc('app:get-info', {}, ctx)).resolves.toEqual({
      ok: true,
      data: { name: 'Cafe ERP', version: '0.1.0' },
    });
  });

  it.each(['app:unknown', 'ipc:invoke', '', '__proto__', 'constructor'])(
    'rejects non-allowlisted channel %j',
    async (channel) => {
      await expect(handleRpc(channel, {}, ctx)).resolves.toMatchObject({
        ok: false,
        error: { code: 'RPC_CHANNEL_NOT_ALLOWED' },
      });
    },
  );

  it.each(['app:get-info', 'store:get-health'])(
    '%s rejects unknown payload fields with field details',
    async (channel) => {
      const r = await handleRpc(channel, { admin: true }, ctx);
      expect(r).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });
      expect(r.ok ? [] : (r.error.details ?? [])).not.toHaveLength(0);
    },
  );

  it.each([null, undefined, 'x', 42, [], ['a']])(
    'rejects malformed payload %j',
    async (payload) => {
      await expect(handleRpc('store:get-health', payload, ctx)).resolves.toMatchObject({
        ok: false,
        error: { code: 'VALIDATION_ERROR' },
      });
    },
  );

  it('returns RPC_INTERNAL_ERROR without details when the handler output fails its schema', async () => {
    // An empty app name violates AppInfo.name.min(1).
    const r = await handleRpc('app:get-info', {}, ctxWith(ctx.getStoreHealth, ''));
    expect(r).toEqual({
      ok: false,
      error: { code: 'RPC_INTERNAL_ERROR', message: 'Internal error.' },
    });
  });

  it('rejects a payload with thousands of unknown keys', async () => {
    const big = Object.fromEntries(Array.from({ length: 10_000 }, (_, i) => [`k${String(i)}`, i]));
    await expect(handleRpc('app:get-info', big, ctx)).resolves.toMatchObject({ ok: false });
  });

  it('passes Store Node health through after schema validation', async () => {
    await expect(handleRpc('store:get-health', {}, ctx)).resolves.toEqual({
      ok: true,
      data: healthy,
    });
  });

  it('strips error details from Store Node failures before they reach the renderer', async () => {
    const failing = ctxWith(() =>
      Promise.resolve({
        ok: false,
        error: {
          code: 'STORE_NODE_UNAVAILABLE',
          message: 'Store service is not running.',
          details: [{ path: 'x', message: 'internal' }],
        },
      }),
    );
    await expect(handleRpc('store:get-health', {}, failing)).resolves.toEqual({
      ok: false,
      error: { code: 'STORE_NODE_UNAVAILABLE', message: 'Store service is not running.' },
    });
  });

  it('rejects Store Node health carrying an extra field (e.g. a leaked secret)', async () => {
    const leaky = ctxWith(() =>
      Promise.resolve({ ok: true, data: { ...healthy, token: 'x' } as StoreHealth }),
    );
    await expect(handleRpc('store:get-health', {}, leaky)).resolves.toMatchObject({
      ok: false,
      error: { code: 'RPC_INTERNAL_ERROR' },
    });
  });

  it('maps a throwing handler to RPC_INTERNAL_ERROR', async () => {
    const broken = ctxWith(() => Promise.reject(new Error('boom: secret detail')));
    await expect(handleRpc('store:get-health', {}, broken)).resolves.toEqual({
      ok: false,
      error: { code: 'RPC_INTERNAL_ERROR', message: 'Internal error.' },
    });
  });
});
