import { createHash, randomBytes } from 'node:crypto';
import { PassThrough } from 'node:stream';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ErrorCode } from '@cafe-erp/contracts/errors';
import {
  ErrorEnvelope,
  SessionTokens,
  SetupOwnerResult,
  type StoreHealth,
} from '@cafe-erp/contracts';
import { AUTH_API, USER_TOKEN_HEADER } from '../src/api/auth-routes.ts';
import { buildServer } from '../src/api/server.ts';
import { LoginRateLimiter } from '../src/api/auth-routes.ts';
import { AuthService } from '../src/application/auth-service.ts';
import { argon2Hasher, jwtIssuer } from '../src/infrastructure/secrets.ts';
import { MemoryAuthRepo, MemoryKit } from './support/memory-auth-repo.ts';

const KIT_PASSPHRASE = 'api test recovery passphrase';

const PORT = 4780;
const SERVICE_TOKEN = 'S'.repeat(43);
const PASSWORD = 'correct horse 1';
const health: StoreHealth = {
  status: 'ok',
  code: null,
  db: 'up',
  disk: { status: 'ok', freeMb: 50_000 },
  backup: { status: 'ok', lastAt: '2026-11-09T03:00:00.000Z', code: null },
  audit: 'ok',
  schemaVersion: '202611100900_users_roles_sessions',
  serviceVersion: '0.1.0',
};

let logs = '';
let unavailable: ErrorCode | null = null;
let server: ReturnType<typeof buildServer>;

beforeEach(async () => {
  const repo = new MemoryAuthRepo();
  await repo.syncSystemRoles();
  const out = new PassThrough();
  logs = '';
  out.on('data', (b: Buffer) => (logs += b.toString()));
  unavailable = null;
  server = buildServer({
    port: PORT,
    tokenSha256: createHash('sha256').update(SERVICE_TOKEN).digest('hex'),
    getHealth: () => Promise.resolve(health),
    auth: new AuthService({
      repo,
      hasher: argon2Hasher,
      tokens: jwtIssuer(randomBytes(32).toString('base64url')),
      kit: new MemoryKit(KIT_PASSPHRASE),
      storeId: 'store-1',
    }),
    unavailable: () => unavailable,
    logStream: out,
    // Fixed clock: real hashing is slow enough that 12 sign-ins can cross a minute boundary.
    loginLimiter: new LoginRateLimiter(10, 60, () => 0),
  });
});

function call(method: 'GET' | 'POST' | 'PATCH', url: string, body?: unknown, userToken?: string) {
  return server.inject({
    method,
    url,
    headers: {
      host: `127.0.0.1:${String(PORT)}`,
      authorization: `Bearer ${SERVICE_TOKEN}`,
      ...(userToken === undefined ? {} : { [USER_TOKEN_HEADER]: userToken }),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(body === undefined ? {} : { payload: JSON.stringify(body) }),
  });
}
const code = (body: string) => ErrorEnvelope.parse(JSON.parse(body)).error.code;

async function setup() {
  const res = await call('POST', AUTH_API.setupOwner, {
    username: 'Mona',
    displayName: 'منى',
    password: PASSWORD,
    recoveryPassphrase: KIT_PASSPHRASE,
  });
  expect(res.statusCode).toBe(200);
  return SetupOwnerResult.parse(res.json());
}

describe('setup and login over HTTP', () => {
  it('reports setup required, then creates the owner (username normalised) and refuses a second setup', async () => {
    expect((await call('GET', AUTH_API.setup)).json()).toEqual({ setupRequired: true });
    const t = await setup();
    expect(t.user).toMatchObject({ username: 'mona', roles: ['owner'], method: 'password' });
    const again = await call('POST', AUTH_API.setupOwner, {
      username: 'x99',
      displayName: 'x',
      password: PASSWORD,
      recoveryPassphrase: KIT_PASSPHRASE,
    });
    expect(again.statusCode).toBe(409);
    expect(code(again.body)).toBe('SETUP_ALREADY_DONE');
  });

  it('login rejects unknown fields and bad shapes with VALIDATION_ERROR and details (GLB-006)', async () => {
    await setup();
    const extra = await call('POST', AUTH_API.login, {
      username: 'mona',
      password: PASSWORD,
      admin: true,
    });
    expect(extra.statusCode).toBe(400);
    expect(ErrorEnvelope.parse(extra.json()).error.details?.length).toBeGreaterThan(0);
    const short = await call('POST', AUTH_API.login, { username: 'mo', password: 'x' });
    expect(code(short.body)).toBe('VALIDATION_ERROR');
  });

  it('wrong password is 401 AUTH_INVALID_CREDENTIALS with the same message as an unknown user', async () => {
    await setup();
    const a = await call('POST', AUTH_API.login, { username: 'mona', password: 'wrong password' });
    const b = await call('POST', AUTH_API.login, { username: 'ghost', password: 'wrong password' });
    expect([a.statusCode, b.statusCode]).toEqual([401, 401]);
    expect(ErrorEnvelope.parse(a.json()).error.message).toBe(
      ErrorEnvelope.parse(b.json()).error.message,
    );
  });

  it('every user route requires the service token too (TB-2 unchanged)', async () => {
    const t = await setup();
    const res = await server.inject({
      method: 'GET',
      url: AUTH_API.me,
      headers: { host: `127.0.0.1:${String(PORT)}`, [USER_TOKEN_HEADER]: t.accessToken },
    });
    expect(res.statusCode).toBe(401);
    expect(code(res.body)).toBe('STORE_NODE_UNAUTHORIZED');
  });
});

describe('GLB-007 over HTTP: a cashier calling a manager-only API directly is denied', () => {
  it('403 AUTH_FORBIDDEN for list/create/update users; 401 without a user token', async () => {
    const owner = await setup();
    const created = await call(
      'POST',
      AUTH_API.users,
      { username: 'ali', displayName: 'Ali', password: PASSWORD, roles: ['cashier'], pin: '2468' },
      owner.accessToken,
    );
    expect(created.statusCode).toBe(201);
    const cashier = SessionTokens.parse(
      (await call('POST', AUTH_API.pin, { username: 'ali', pin: '2468' })).json(),
    );
    for (const [m, url, body] of [
      ['GET', AUTH_API.users, undefined],
      [
        'POST',
        AUTH_API.users,
        { username: 'eve', displayName: 'Eve', password: PASSWORD, roles: ['owner'] },
      ],
      ['PATCH', `${AUTH_API.users}/${cashier.user.userId}`, { roles: ['owner'] }],
      ['GET', AUTH_API.auditVerify, undefined],
    ] as const) {
      const res = await call(m, url, body, cashier.accessToken);
      expect(res.statusCode, `${m} ${url}`).toBe(403);
      expect(code(res.body)).toBe('AUTH_FORBIDDEN');
    }
    expect((await call('GET', AUTH_API.users)).statusCode).toBe(401);
  });
});

describe('rate limit, maintenance, logs', () => {
  it('more than 10 sign-ins per minute for one username is 429 RATE_LIMITED', async () => {
    await setup();
    const codes: number[] = [];
    for (let i = 0; i < 12; i++) {
      codes.push(
        (await call('POST', AUTH_API.login, { username: 'mona', password: 'wrong password' }))
          .statusCode,
      );
    }
    expect(codes.slice(-1)[0]).toBe(429);
  });

  it('user routes answer 503 with the reason while the store is starting or the disk is full', async () => {
    await setup();
    for (const reason of ['HEALTH_STARTING', 'DISK_LOW'] as const) {
      unavailable = reason;
      const res = await call('POST', AUTH_API.login, { username: 'mona', password: PASSWORD });
      expect(res.statusCode).toBe(503);
      expect(code(res.body)).toBe(reason);
    }
  });

  it('logout returns 204 and the access token stops working', async () => {
    const t = await setup();
    expect((await call('POST', AUTH_API.logout, undefined, t.accessToken)).statusCode).toBe(204);
    const me = await call('GET', AUTH_API.me, undefined, t.accessToken);
    expect(me.statusCode).toBe(401);
    expect(code(me.body)).toBe('AUTH_SESSION_EXPIRED');
  });

  it('no password, token, refresh token, recovery code or passphrase ever reaches the log', async () => {
    const t = await setup();
    await call('GET', AUTH_API.me, undefined, t.accessToken);
    await call('POST', AUTH_API.refresh, { refreshToken: t.refreshToken });
    await call('POST', AUTH_API.ownerRecovery, {
      action: 'reset-password',
      recoveryCode: t.recoveryCode,
      newPassword: 'new owner pass 1',
      recoveryPassphrase: KIT_PASSPHRASE,
    });
    for (const secret of [
      PASSWORD,
      t.accessToken,
      t.refreshToken,
      SERVICE_TOKEN,
      t.recoveryCode,
      KIT_PASSPHRASE,
      'new owner pass 1',
    ]) {
      expect(logs).not.toContain(secret);
    }
  });
});

describe('CR-004 over HTTP: ownership transfer and owner recovery', () => {
  it('setup returns the recovery code once; a wrong kit passphrase is 400 and creates nothing', async () => {
    const bad = await call('POST', AUTH_API.setupOwner, {
      username: 'mona',
      displayName: 'M',
      password: PASSWORD,
      recoveryPassphrase: 'not the kit passphrase',
    });
    expect(bad.statusCode).toBe(400);
    expect(code(bad.body)).toBe('RECOVERY_PASSPHRASE_WRONG');
    expect((await call('GET', AUTH_API.setup)).json()).toEqual({ setupRequired: true });
    const t = await setup();
    expect(t.recoveryCode).toMatch(/^([A-HJ-NP-Z2-9]{4}-){5}[A-HJ-NP-Z2-9]{4}$/);
    expect(
      JSON.stringify((await call('GET', AUTH_API.me, undefined, t.accessToken)).json()),
    ).not.toContain(t.recoveryCode);
  });

  it('the owner transfers ownership; a second owner is 409 USER_SINGLE_OWNER', async () => {
    const t = await setup();
    const hany = await call(
      'POST',
      AUTH_API.users,
      { username: 'hany', displayName: 'Hany', password: PASSWORD, roles: ['manager'] },
      t.accessToken,
    );
    const hanyId = hany.json<{ userId: string }>().userId;
    const second = await call(
      'PATCH',
      `${AUTH_API.users}/${hanyId}`,
      { roles: ['owner'] },
      t.accessToken,
    );
    expect(second.statusCode).toBe(409);
    expect(code(second.body)).toBe('USER_SINGLE_OWNER');
    const moved = await call(
      'POST',
      AUTH_API.ownerTransfer,
      { toUserId: hanyId, password: PASSWORD },
      t.accessToken,
    );
    expect(moved.statusCode).toBe(200);
    expect(moved.json()).toMatchObject({ username: 'hany', roles: ['owner'] });
  });

  it('the recovery code resets the owner password and returns a new code; a wrong code is 401', async () => {
    const t = await setup();
    const wrong = await call('POST', AUTH_API.ownerRecovery, {
      action: 'reset-password',
      recoveryCode: 'AAAA-BBBB-CCCC-DDDD-EEEE-FFFF',
      newPassword: 'new owner pass 1',
      recoveryPassphrase: KIT_PASSPHRASE,
    });
    expect(wrong.statusCode).toBe(401);
    expect(code(wrong.body)).toBe('AUTH_INVALID_CREDENTIALS');
    const ok = await call('POST', AUTH_API.ownerRecovery, {
      action: 'reset-password',
      recoveryCode: t.recoveryCode.toLowerCase(), // typed by hand: case does not matter
      newPassword: 'new owner pass 1',
      recoveryPassphrase: KIT_PASSPHRASE,
    });
    expect(ok.statusCode).toBe(200);
    const fresh = ok.json<{ recoveryCode: string }>().recoveryCode;
    expect(fresh).toMatch(/^([A-HJ-NP-Z2-9]{4}-){5}[A-HJ-NP-Z2-9]{4}$/);
    expect(fresh).not.toBe(t.recoveryCode);
    const login = await call('POST', AUTH_API.login, {
      username: 'mona',
      password: 'new owner pass 1',
    });
    expect(login.statusCode).toBe(200);
  });
});
