import { MongoServerError } from 'mongodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ErrorEnvelope, ROLE_NAMES, SessionTokens, StoreHealth } from '@cafe-erp/contracts';
import { AUTH_API, USER_TOKEN_HEADER } from '../../src/api/auth-routes.ts';
import { AuthService } from '../../src/application/auth-service.ts';
import { MongoAuthRepo } from '../../src/infrastructure/mongo-auth-repo.ts';
import { argon2Hasher, jwtIssuer } from '../../src/infrastructure/secrets.ts';
import { createMongoClient } from '../../src/infrastructure/mongo.ts';
import { startStoreNode, type StoreNode } from '../../src/runtime.ts';
import { provisionTestStore, type TestStore } from './harness.ts';

const PASSWORD = 'correct horse 1';
let store: TestStore;
let node: StoreNode;

beforeAll(async () => {
  store = await provisionTestStore();
  node = await startStoreNode(store.config, store.nodeOptions());
  await node.ready;
});
afterAll(async () => {
  await node.close();
  await store.cleanup();
});

function call(method: 'GET' | 'POST' | 'PATCH', url: string, body?: unknown, userToken?: string) {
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
const db = async () => (await store.adminClient()).db(store.config.mongo.dbName);
const healthOf = async () => StoreHealth.parse((await call('GET', '/api/v1/health')).json());

describe('migration 0002 and roles on a real replica set', () => {
  it('creates users, roles and auth_sessions, and syncs the seven system roles', async () => {
    const d = await db();
    const names = (await d.listCollections().toArray()).map((c) => c.name);
    expect(names).toEqual(expect.arrayContaining(['users', 'roles', 'auth_sessions']));
    const roles = await d.collection('roles').find({ storeId: store.config.storeId }).toArray();
    expect(roles.map((r) => r['name'] as string).sort()).toEqual([...ROLE_NAMES].sort());
    expect(await healthOf()).toMatchObject({ status: 'ok', audit: 'ok' });
  });
});

describe('users, sessions and audit through the Store Node', () => {
  let owner: SessionTokens;

  beforeAll(async () => {
    const res = await call('POST', AUTH_API.setupOwner, {
      username: 'mona',
      displayName: 'منى',
      password: PASSWORD,
    });
    owner = SessionTokens.parse(res.json());
  });

  it('setup, create a cashier, PIN login, and the cashier is denied user management', async () => {
    const created = await call(
      'POST',
      AUTH_API.users,
      { username: 'ali', displayName: 'علي', password: PASSWORD, roles: ['cashier'], pin: '2468' },
      owner.accessToken,
    );
    expect(created.statusCode).toBe(201);
    const cashier = SessionTokens.parse(
      (await call('POST', AUTH_API.pin, { username: 'ali', pin: '2468' })).json(),
    );
    const denied = await call('GET', AUTH_API.users, undefined, cashier.accessToken);
    expect(denied.statusCode).toBe(403);
    expect(ErrorEnvelope.parse(denied.json()).error.code).toBe('AUTH_FORBIDDEN');
  });

  it('the stored user has Argon2id hashes only', async () => {
    const u = await (await db()).collection('users').findOne({ username: 'ali' });
    expect(u?.['passwordHash']).toMatch(/^\$argon2id\$v=19\$/);
    expect(JSON.stringify(u)).not.toContain(PASSWORD);
  });

  it('a username differing only in case is refused (409) by the unique index', async () => {
    const dup = await call(
      'POST',
      AUTH_API.users,
      { username: 'ALI', displayName: 'x', password: PASSWORD, roles: ['cashier'] },
      owner.accessToken,
    );
    expect(dup.statusCode).toBe(409);
    expect(ErrorEnvelope.parse(dup.json()).error.code).toBe('USER_USERNAME_TAKEN');
  });

  it('concurrent failed logins still produce one unbroken chain (the counter serialises appends)', async () => {
    await Promise.all(
      Array.from({ length: 8 }, () =>
        call('POST', AUTH_API.login, { username: 'ali', password: 'wrong password' }),
      ),
    );
    const v = await call('GET', AUTH_API.auditVerify, undefined, owner.accessToken);
    expect(v.json()).toMatchObject({ ok: true, firstBadSeq: null });
    const count = v.json<{ count: number }>().count;
    const seqs = (
      await (await db()).collection('audit_log').find({ storeId: store.config.storeId }).toArray()
    )
      .map((e) => e['seq'] as number)
      .sort((a, b) => a - b);
    expect(seqs).toEqual(Array.from({ length: count }, (_, i) => i + 1));
    // Eight parallel wrong guesses (threshold 5) leave the account locked, not unlocked.
    const ali = await (await db()).collection('users').findOne({ username: 'ali' });
    expect(ali?.['lockedUntil']).not.toBeNull();
  });

  it('a transaction that fails after appending leaves no audit trace and no gap', async () => {
    const app = createMongoClient({
      port: store.config.mongo.port,
      credentials: store.config.mongo.app,
    });
    try {
      const repo = new MongoAuthRepo(app, app.db(store.config.mongo.dbName));
      const head = await repo.auditHead(store.config.storeId);
      await expect(
        repo.transaction(async (tx) => {
          await tx.appendAudit({
            storeId: store.config.storeId,
            at: new Date().toISOString(),
            actorId: 'system',
            action: 'test.rollback',
            entityType: 'test',
            entityId: 'x',
            payload: {},
          });
          throw new Error('fail after append');
        }),
      ).rejects.toThrow('fail after append');
      expect(await repo.auditHead(store.config.storeId)).toBe(head);
    } finally {
      await app.close();
    }
  });

  it('the app user can never delete users or sessions (deactivate and revoke only)', async () => {
    const app = createMongoClient({
      port: store.config.mongo.port,
      credentials: store.config.mongo.app,
    });
    try {
      const d = app.db(store.config.mongo.dbName);
      for (const coll of ['users', 'auth_sessions', 'roles', 'audit_log']) {
        await expect(d.collection(coll).deleteOne({})).rejects.toSatisfy(
          (e) => e instanceof MongoServerError && e.code === 13,
        );
      }
    } finally {
      await app.close();
    }
  });

  it('a tampered audit entry is reported by the API and, after a restart, by health', async () => {
    const d = await db();
    await d
      .collection('audit_log')
      .updateOne({ storeId: store.config.storeId, seq: 2 }, { $set: { action: 'tampered' } });
    const v = await call('GET', AUTH_API.auditVerify, undefined, owner.accessToken);
    expect(v.json()).toMatchObject({ ok: false, firstBadSeq: 2 });
    await node.close();
    node = await startStoreNode(store.config, store.nodeOptions());
    await node.ready;
    expect(await healthOf()).toMatchObject({ audit: 'broken' });
  });
});

describe('first-run race (review 1.4: setup write skew)', () => {
  it('five simultaneous setups on an empty store create exactly one owner', async () => {
    const app = createMongoClient({
      port: store.config.mongo.port,
      credentials: store.config.mongo.app,
    });
    try {
      const storeId = `race-${String(Date.now())}`;
      const repo = new MongoAuthRepo(app, app.db(store.config.mongo.dbName));
      await repo.syncSystemRoles(storeId, new Date().toISOString());
      const svc = new AuthService({
        repo,
        hasher: argon2Hasher,
        tokens: jwtIssuer(store.config.authSecret),
        storeId,
      });
      const results = await Promise.allSettled(
        Array.from({ length: 5 }, (_, i) =>
          svc.setupOwner(
            { username: `owner${String(i)}`, displayName: 'x', password: PASSWORD },
            'T1',
          ),
        ),
      );
      expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
      expect(await repo.countUsers(storeId)).toBe(1);
    } finally {
      await app.close();
    }
  });
});
