import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SetupOwnerResult, SessionTokens } from '@cafe-erp/contracts';
import { AUTH_API, USER_TOKEN_HEADER } from '../../src/api/auth-routes.ts';
import { startStoreNode, type StoreNode } from '../../src/runtime.ts';
import { TEST_PASSPHRASE, provisionTestStore, type TestStore } from './harness.ts';

const PASSWORD = 'correct horse 1';
let store: TestStore;
let node: StoreNode;
let owner = '';

beforeAll(async () => {
  store = await provisionTestStore();
  node = await startStoreNode(store.config, store.nodeOptions());
  await node.ready;
  const setup = await call('POST', AUTH_API.setupOwner, {
    username: 'mona',
    displayName: 'Mona',
    password: PASSWORD,
    recoveryPassphrase: TEST_PASSPHRASE,
  });
  owner = SetupOwnerResult.parse(setup.json()).accessToken;
});
afterAll(async () => {
  await node.close();
  await store.cleanup();
});

function call(method: 'GET' | 'POST', url: string, body?: unknown, userToken?: string) {
  return node.server.inject({
    method,
    url,
    headers: {
      host: `127.0.0.1:${String(store.config.port)}`,
      authorization: `Bearer ${store.token()}`,
      ...(userToken === undefined ? {} : { [USER_TOKEN_HEADER]: userToken }),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(body === undefined ? {} : { payload: JSON.stringify(body) }),
  });
}
const op = (name: string, input: unknown, token?: string) =>
  call('POST', `/api/v1/ops/${name}`, input, token);
const db = async () => (await store.adminClient()).db(store.config.mongo.dbName);

describe('Phase 2.0 ops channel on a real replica set', () => {
  it('refuses an unknown op (404) and an anonymous call (401)', async () => {
    expect((await op('nope.nothing', {}, owner)).statusCode).toBe(404);
    expect((await op('settings.get', {})).statusCode).toBe(401);
  });

  it('settings: defaults, validated update, persisted, audited in the chain', async () => {
    const before = await op('settings.get', {}, owner);
    expect(before.statusCode).toBe(200);
    expect(before.json()).toMatchObject({ companyName: 'Cafe ERP', currency: 'EGP' });
    const bad = await op('settings.update', { companyName: '' }, owner);
    expect(bad.statusCode).toBe(400);
    const extra = await op('settings.update', { companyName: 'X', secret: 1 }, owner);
    expect(extra.statusCode).toBe(400);
    const ok = await op(
      'settings.update',
      { companyName: 'مقهى النيل', phone: '0100', currency: 'EGP', locale: 'ar-EG' },
      owner,
    );
    expect(ok.statusCode).toBe(200);
    expect((await op('settings.get', {}, owner)).json()).toMatchObject({
      companyName: 'مقهى النيل',
      phone: '0100',
    });
    const audit = await (
      await db()
    )
      .collection('audit_log')
      .find({ action: 'settings.update' })
      .toArray();
    expect(audit).toHaveLength(1);
    const verify = await call('GET', AUTH_API.auditVerify, undefined, owner);
    expect(verify.json()).toMatchObject({ ok: true });
  });

  it('a cashier may read the profile but not change it (403)', async () => {
    await call(
      'POST',
      AUTH_API.users,
      { username: 'ali', displayName: 'Ali', password: PASSWORD, roles: ['cashier'] },
      owner,
    );
    const login = await call('POST', AUTH_API.login, { username: 'ali', password: PASSWORD });
    const cashier = SessionTokens.parse(login.json()).accessToken;
    expect((await op('settings.get', {}, cashier)).statusCode).toBe(200);
    const denied = await op('settings.update', { companyName: 'Hijack' }, cashier);
    expect(denied.statusCode).toBe(403);
  });
});

describe('Phase 2.1 roles on a real replica set (migration 0004)', () => {
  it('a custom role is stored, granted, archived; a Manager cannot see the Admin or make a Manager', async () => {
    const created = await op(
      'roles.create',
      { name: 'waiter', label: 'Waiter', permissions: ['sale.sell', 'catalog.view'] },
      owner,
    );
    expect(created.statusCode).toBe(200);
    expect(
      (
        await op(
          'users.create',
          { username: 'wael', displayName: 'Wael', password: PASSWORD, roles: ['waiter'] },
          owner,
        )
      ).statusCode,
    ).toBe(200);
    await op(
      'users.create',
      { username: 'hany', displayName: 'Hany', password: PASSWORD, roles: ['manager'] },
      owner,
    );
    const m = SessionTokens.parse(
      (await call('POST', AUTH_API.login, { username: 'hany', password: PASSWORD })).json(),
    ).accessToken;
    const seen = (await op('users.list', {}, m)).json<{ username: string }[]>();
    expect(seen.map((u) => u.username)).not.toContain('mona');
    const asManager = await op(
      'users.create',
      { username: 'kim', displayName: 'Kim', password: PASSWORD, roles: ['manager'] },
      m,
    );
    expect(asManager.statusCode).toBe(403);
    const managerRole = await op(
      'roles.create',
      { name: 'boss', label: 'Boss', permissions: ['users.manage'] },
      m,
    );
    expect(managerRole.statusCode).toBe(403);
    const doc = await (await db()).collection('roles').findOne({ _id: 'role:waiter' as never });
    expect(doc).toMatchObject({ name: 'waiter', system: false, archived: false });
  });
});
