import { describe, expect, it } from 'vitest';
import { handleRpc } from './rpc.ts';

const ctx = { appName: 'Cafe ERP', appVersion: '0.1.0' };

describe('handleRpc', () => {
  it('returns typed AppInfo for a valid getAppInfo call', () => {
    expect(handleRpc('app:get-info', {}, ctx)).toEqual({
      ok: true,
      data: { name: 'Cafe ERP', version: '0.1.0', health: 'not-connected' },
    });
  });

  it.each(['app:unknown', 'ipc:invoke', '', '__proto__', 'constructor'])(
    'rejects non-allowlisted channel %j',
    (channel) => {
      expect(handleRpc(channel, {}, ctx)).toMatchObject({
        ok: false,
        error: { code: 'RPC_CHANNEL_NOT_ALLOWED' },
      });
    },
  );

  it('rejects unknown payload fields with field details', () => {
    const r = handleRpc('app:get-info', { admin: true }, ctx);
    expect(r).toMatchObject({ ok: false, error: { code: 'VALIDATION_ERROR' } });
    expect(r.ok ? [] : (r.error.details ?? [])).not.toHaveLength(0);
  });

  it.each([null, undefined, 'x', 42, [], ['a']])('rejects malformed payload %j', (payload) => {
    expect(handleRpc('app:get-info', payload, ctx)).toMatchObject({
      ok: false,
      error: { code: 'VALIDATION_ERROR' },
    });
  });

  it('returns RPC_INTERNAL_ERROR without details when the handler output fails its schema', () => {
    // An empty app name violates AppInfo.name.min(1); response.parse would have thrown here.
    const r = handleRpc('app:get-info', {}, { appName: '', appVersion: '0.1.0' });
    expect(r).toEqual({
      ok: false,
      error: { code: 'RPC_INTERNAL_ERROR', message: 'Internal error.' },
    });
  });

  it('rejects an oversized payload', () => {
    const big = Object.fromEntries(Array.from({ length: 10_000 }, (_, i) => [`k${String(i)}`, i]));
    expect(handleRpc('app:get-info', big, ctx)).toMatchObject({ ok: false });
  });
});
