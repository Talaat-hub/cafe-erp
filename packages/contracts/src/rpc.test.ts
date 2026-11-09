import { describe, expect, it } from 'vitest';
import { RPC_CHANNELS, RPC_SCHEMAS } from './index.ts';

describe('RPC contracts', () => {
  it('allowlist contains exactly one channel in Slice 1.1', () => {
    expect(Object.values(RPC_CHANNELS)).toEqual(['app:get-info']);
  });

  it('every allowlisted method has request and response schemas', () => {
    expect(Object.keys(RPC_SCHEMAS).sort()).toEqual(Object.keys(RPC_CHANNELS).sort());
  });

  it('getAppInfo request rejects unknown fields', () => {
    expect(RPC_SCHEMAS.getAppInfo.request.safeParse({ extra: 1 }).success).toBe(false);
  });

  it('AppInfo response rejects unknown fields and wrong health values', () => {
    const ok = { name: 'Cafe ERP', version: '0.1.0', health: 'not-connected' };
    expect(RPC_SCHEMAS.getAppInfo.response.safeParse(ok).success).toBe(true);
    expect(RPC_SCHEMAS.getAppInfo.response.safeParse({ ...ok, token: 'x' }).success).toBe(false);
    expect(RPC_SCHEMAS.getAppInfo.response.safeParse({ ...ok, health: 'ok' }).success).toBe(false);
  });
});
