import { describe, expect, it } from 'vitest';
import type { RpcResult, SessionTokens } from '@cafe-erp/contracts';
import { DesktopSession } from '../src/main/session.ts';
import type { StoreCall } from '../src/main/store-node-client.ts';

const user = {
  userId: 'u1',
  username: 'mona',
  displayName: 'Mona',
  roles: ['owner' as const],
  permissions: ['users.manage' as const],
  method: 'password' as const,
};
const tokens = (n: number, expiresAt: string): SessionTokens => ({
  accessToken: `access-${String(n)}`,
  refreshToken: `refresh-${String(n)}-${'x'.repeat(30)}`,
  accessExpiresAt: expiresAt,
  user,
});

/** A scripted Store Node: route → response; records every call. */
function fake(routes: Record<string, (body: unknown, userToken?: string) => RpcResult<unknown>>) {
  const calls: { path: string; body: unknown; userToken: string | undefined }[] = [];
  const call = ((
    _schema: unknown,
    _method: string,
    path: string,
    opts: { body?: unknown; userToken?: string } = {},
  ) => {
    calls.push({ path, body: opts.body, userToken: opts.userToken });
    const r = routes[path];
    return Promise.resolve(
      r === undefined
        ? { ok: false, error: { code: 'ROUTE_NOT_FOUND', message: 'x' } }
        : r(opts.body, opts.userToken),
    );
  }) as StoreCall;
  return { call, calls };
}

const T0 = Date.parse('2026-11-10T08:00:00.000Z');
const in15 = new Date(T0 + 15 * 60_000).toISOString();

describe('DesktopSession (tokens stay in main, 11-SECURITY §6)', () => {
  it('signed out: reports setup-required or signed-out from the Store Node', async () => {
    const s = new DesktopSession(
      fake({ '/api/v1/setup': () => ({ ok: true, data: { setupRequired: true } }) }).call,
    );
    await expect(s.state()).resolves.toEqual({
      ok: true,
      data: { state: 'setup-required', user: null },
    });
  });

  it('login keeps the tokens and returns only the user', async () => {
    const f = fake({ '/api/v1/auth/login': () => ({ ok: true, data: tokens(1, in15) }) });
    const s = new DesktopSession(f.call, () => T0);
    const r = await s.login({ username: 'mona', password: 'p' });
    expect(r).toEqual({ ok: true, data: { state: 'signed-in', user } });
    expect(JSON.stringify(r)).not.toContain('access-1');
    expect(JSON.stringify(r)).not.toContain('refresh-1');
    await expect(s.accessToken()).resolves.toBe('access-1');
  });

  it('refreshes (rotating) when the access token is about to expire', async () => {
    let now = T0;
    const f = fake({
      '/api/v1/auth/login': () => ({ ok: true, data: tokens(1, in15) }),
      '/api/v1/auth/refresh': () => ({
        ok: true,
        data: tokens(2, new Date(T0 + 30 * 60_000).toISOString()),
      }),
    });
    const s = new DesktopSession(f.call, () => now);
    await s.login({});
    now = T0 + 14.5 * 60_000; // within the last minute
    await expect(s.accessToken()).resolves.toBe('access-2');
    expect(f.calls.find((c) => c.path === '/api/v1/auth/refresh')?.body).toEqual({
      refreshToken: tokens(1, in15).refreshToken,
    });
  });

  it('a failed refresh signs out', async () => {
    let now = T0;
    const f = fake({
      '/api/v1/auth/login': () => ({ ok: true, data: tokens(1, in15) }),
      '/api/v1/auth/refresh': () => ({
        ok: false,
        error: { code: 'AUTH_SESSION_EXPIRED', message: 'x' },
      }),
      '/api/v1/setup': () => ({ ok: true, data: { setupRequired: false } }),
    });
    const s = new DesktopSession(f.call, () => now);
    await s.login({});
    now = T0 + 20 * 60_000;
    await expect(s.state()).resolves.toEqual({
      ok: true,
      data: { state: 'signed-out', user: null },
    });
  });

  it('state() asks the Store Node, so a deactivated user is signed out at once', async () => {
    const f = fake({
      '/api/v1/auth/login': () => ({ ok: true, data: tokens(1, in15) }),
      '/api/v1/auth/me': () => ({
        ok: false,
        error: { code: 'AUTH_SESSION_EXPIRED', message: 'x' },
      }),
      '/api/v1/setup': () => ({ ok: true, data: { setupRequired: false } }),
    });
    const s = new DesktopSession(f.call, () => T0);
    await s.login({});
    await expect(s.state()).resolves.toMatchObject({ data: { state: 'signed-out' } });
    await expect(s.accessToken()).resolves.toBeNull();
  });

  it('logout forgets the tokens even when the Store Node call fails', async () => {
    const f = fake({
      '/api/v1/auth/login': () => ({ ok: true, data: tokens(1, in15) }),
      '/api/v1/auth/logout': () => ({
        ok: false,
        error: { code: 'STORE_NODE_UNAVAILABLE', message: 'x' },
      }),
      '/api/v1/setup': () => ({ ok: true, data: { setupRequired: false } }),
    });
    const s = new DesktopSession(f.call, () => T0);
    await s.login({});
    await s.logout();
    expect(f.calls.find((c) => c.path === '/api/v1/auth/logout')?.userToken).toBe('access-1');
    await expect(s.accessToken()).resolves.toBeNull();
  });

  it('a maintenance answer (503) keeps the user signed in', async () => {
    const f = fake({
      '/api/v1/auth/login': () => ({ ok: true, data: tokens(1, in15) }),
      '/api/v1/auth/me': () => ({ ok: false, error: { code: 'HEALTH_DB_DOWN', message: 'x' } }),
    });
    const s = new DesktopSession(f.call, () => T0);
    await s.login({});
    await expect(s.state()).resolves.toMatchObject({
      ok: false,
      error: { code: 'HEALTH_DB_DOWN' },
    });
    await expect(s.accessToken()).resolves.toBe('access-1');
  });

  it('signing in again revokes the previous session first', async () => {
    let n = 0;
    const f = fake({
      '/api/v1/auth/login': () => ({ ok: true, data: tokens(++n, in15) }),
      '/api/v1/auth/logout': () => ({ ok: true, data: null }),
    });
    const s = new DesktopSession(f.call, () => T0);
    await s.login({});
    await s.login({});
    expect(f.calls.filter((c) => c.path === '/api/v1/auth/logout').map((c) => c.userToken)).toEqual(
      ['access-1'],
    );
    await expect(s.accessToken()).resolves.toBe('access-2');
  });
});
