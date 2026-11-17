import { describe, expect, it } from 'vitest';
import {
  ErrorEnvelope,
  RPC_CHANNELS,
  RPC_SCHEMAS,
  StoreHealth,
  StoreNodeClientConfig,
} from './index.ts';

const healthy = {
  status: 'ok',
  code: null,
  db: 'up',
  disk: { status: 'ok', freeMb: 50_000 },
  backup: { status: 'ok', lastAt: '2026-11-09T03:00:00.000Z', code: null },
  audit: 'ok',
  schemaVersion: '202611091200_init',
  serviceVersion: '0.1.0',
};

describe('RPC contracts', () => {
  it('allowlist contains exactly the Slice 1.4 channels (owner recovery: CR-004)', () => {
    expect(Object.values(RPC_CHANNELS)).toEqual([
      'app:get-info',
      'store:get-health',
      'auth:get-state',
      'auth:setup-owner',
      'auth:login',
      'auth:login-pin',
      'auth:logout',
      'auth:recover-owner',
      'api:call',
    ]);
  });

  it('every allowlisted method has request and response schemas', () => {
    expect(Object.keys(RPC_SCHEMAS).sort()).toEqual(Object.keys(RPC_CHANNELS).sort());
  });

  it.each(Object.keys(RPC_SCHEMAS) as (keyof typeof RPC_SCHEMAS)[])(
    '%s request rejects unknown fields',
    (method) => {
      expect(RPC_SCHEMAS[method].request.safeParse({ extra: 1 }).success).toBe(false);
    },
  );

  it('AppInfo response rejects unknown fields', () => {
    const ok = { name: 'Cafe ERP', version: '0.1.0' };
    expect(RPC_SCHEMAS.getAppInfo.response.safeParse(ok).success).toBe(true);
    expect(RPC_SCHEMAS.getAppInfo.response.safeParse({ ...ok, token: 'x' }).success).toBe(false);
  });
});

describe('Store Node contracts', () => {
  it('StoreHealth accepts ok and maintenance, rejects unknown fields and codes', () => {
    expect(StoreHealth.safeParse(healthy).success).toBe(true);
    const down = { ...healthy, status: 'maintenance', code: 'HEALTH_DB_DOWN', db: 'down' };
    expect(StoreHealth.safeParse(down).success).toBe(true);
    expect(StoreHealth.safeParse({ ...healthy, token: 'x' }).success).toBe(false);
    expect(StoreHealth.safeParse({ ...down, code: 'SOMETHING_ELSE' }).success).toBe(false);
  });

  it('ErrorEnvelope rejects stack traces and unknown codes', () => {
    const env = {
      error: { code: 'VALIDATION_ERROR', message: 'x', correlationId: 'c', retryable: false },
    };
    expect(ErrorEnvelope.safeParse(env).success).toBe(true);
    expect(ErrorEnvelope.safeParse({ error: { ...env.error, stack: 'at x' } }).success).toBe(false);
    expect(ErrorEnvelope.safeParse({ error: { ...env.error, code: 'NOPE' } }).success).toBe(false);
  });

  it('client config requires a 43-character base64url token and a non-privileged port', () => {
    const token = 'A'.repeat(43);
    expect(StoreNodeClientConfig.safeParse({ port: 4780, token }).success).toBe(true);
    expect(StoreNodeClientConfig.safeParse({ port: 80, token }).success).toBe(false);
    expect(StoreNodeClientConfig.safeParse({ port: 4780, token: 'short' }).success).toBe(false);
    expect(StoreNodeClientConfig.safeParse({ port: 4780, token, extra: 1 }).success).toBe(false);
  });
});
