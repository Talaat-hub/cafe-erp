import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { MongoServerError } from 'mongodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { StoreHealth, StoreNodeClientConfig } from '@cafe-erp/contracts/store-node';
import { dataPaths } from '../../src/infrastructure/config.ts';
import { createMongoClient } from '../../src/infrastructure/mongo.ts';
import { MIGRATIONS, runMigrations } from '../../src/infrastructure/migrations/runner.ts';
import { provision } from '../../src/infrastructure/provisioning.ts';
import { startStoreNode, type StoreNode } from '../../src/runtime.ts';
import { openBackupKey, readRecoveryKit } from '../../src/infrastructure/backup/recovery-kit.ts';
import { TEST_PASSPHRASE, mongod, provisionTestStore, type TestStore } from './harness.ts';

let store: TestStore;
beforeAll(async () => {
  store = await provisionTestStore();
});
afterAll(async () => {
  await store.cleanup();
});

describe('provisioning on the installed official MongoDB (demo 1)', () => {
  it('starts mongod, initiates rs0 and writes the configs', async () => {
    expect(store.result.startedMongod).toBe(true);
    const c = await store.adminClient();
    const status = await c.db('admin').command({ replSetGetStatus: 1 });
    expect(status['set']).toBe('rs0');
    const client = StoreNodeClientConfig.parse(
      JSON.parse(readFileSync(dataPaths(store.root).client, 'utf8')),
    );
    expect(client.port).toBe(store.result.storeNodePort);
  });

  it('stores only the token hash for the Store Node, never the token', () => {
    const paths = dataPaths(store.root);
    const { token } = StoreNodeClientConfig.parse(JSON.parse(readFileSync(paths.client, 'utf8')));
    expect(readFileSync(paths.storeNode, 'utf8')).not.toContain(token);
  });

  it('is idempotent: a re-run reuses mongod, users, passwords and token', async () => {
    const paths = dataPaths(store.root);
    const before = [paths.client, paths.storeNode, paths.provision].map((p) =>
      readFileSync(p, 'utf8'),
    );
    const again = await store.provisionAgain();
    expect(again.startedMongod).toBe(false);
    const after = [paths.client, paths.storeNode, paths.provision].map((p) =>
      readFileSync(p, 'utf8'),
    );
    expect(after).toEqual(before);
    const c = await store.adminClient();
    const users = await c.db('admin').command({ usersInfo: 1 });
    const names = (users['users'] as { user: string }[]).map((u) => u.user).sort();
    expect(names).toEqual(['cafe_admin', 'cafe_app', 'cafe_backup', 'cafe_migrator']);
  });

  it('restricts the data root ACL to the user, SYSTEM and Administrators', () => {
    const acl = execFileSync('icacls', [store.root], { encoding: 'utf8' });
    expect(acl).not.toMatch(/BUILTIN\\Users|Everyone|Authenticated Users/i);
    expect(acl).toMatch(/NT AUTHORITY\\SYSTEM/);
    // No inherited entries: proves `/inheritance:r` ran (a temp folder alone would pass the rest).
    expect(acl).not.toMatch(/\(I\)/);
  });

  it('mongod listens on loopback only', async () => {
    const c = await store.adminClient();
    const opts = await c.db('admin').command({ getCmdLineOpts: 1 });
    expect((opts['parsed'] as { net: { bindIp: string } }).net.bindIp).toBe('127.0.0.1');
  });

  it('refuses to provision against a MongoDB it did not start and cannot authenticate to', async () => {
    const other = join(dirname(store.root), 'Other');
    await expect(
      provision({
        root: other,
        mongod,
        mongoPort: store.config.mongo.port,
        storeNodePort: 4999,
        recoveryPassphrase: () => Promise.resolve(TEST_PASSPHRASE),
      }),
    ).rejects.toMatchObject({ code: 'CONFIG_INVALID' });
  });
});

describe('least-privilege application user (11-SECURITY §5)', () => {
  beforeAll(async () => {
    const m = createMongoClient({
      port: store.config.mongo.port,
      credentials: store.config.mongo.migrator,
    });
    await m.connect();
    await runMigrations(m.db(store.config.mongo.dbName));
    await m.close();
  });

  const denied = (p: Promise<unknown>) =>
    expect(p).rejects.toSatisfy((e) => e instanceof MongoServerError && e.code === 13);

  it('can insert into audit_log but never update or delete it', async () => {
    const app = createMongoClient({
      port: store.config.mongo.port,
      credentials: store.config.mongo.app,
    });
    try {
      const audit = app.db(store.config.mongo.dbName).collection<{ _id: string }>('audit_log');
      const doc = {
        _id: '01JAUDIT0000000000000000001',
        storeId: 's1',
        at: '2026-11-09T12:00:00.000Z',
        actorId: 'system',
        action: 'test',
        entityType: 'test',
        entityId: 'x',
        seq: 1,
        prevHash: '0'.repeat(64),
        hash: '1'.repeat(64),
      };
      await audit.insertOne(doc);
      await denied(audit.updateOne({ _id: doc._id }, { $set: { action: 'tampered' } }));
      await denied(audit.deleteOne({ _id: doc._id }));
      await denied(
        app
          .db(store.config.mongo.dbName)
          .collection('schema_migrations')
          .insertOne({ _id: 'x' as never }),
      );
      await denied(app.db(store.config.mongo.dbName).createCollection('rogue'));
      await denied(app.db('admin').command({ usersInfo: 1 }));
    } finally {
      await app.close();
    }
  });
});

describe('Store Node on the provisioned database (demo 2)', () => {
  let node: StoreNode;
  beforeAll(async () => {
    node = await startStoreNode(store.config, store.nodeOptions());
    await node.ready;
  });
  afterAll(async () => {
    await node.close();
  });

  const health = (token?: string) => {
    const { client } = dataPaths(store.root);
    const t = token ?? StoreNodeClientConfig.parse(JSON.parse(readFileSync(client, 'utf8'))).token;
    return fetch(`http://127.0.0.1:${String(store.config.port)}/api/v1/health`, {
      headers: { authorization: `Bearer ${t}` },
    });
  };

  it('health is green over loopback HTTP with the per-install token', async () => {
    const res = await health();
    expect(res.status).toBe(200);
    expect(StoreHealth.parse(await res.json())).toMatchObject({
      status: 'ok',
      db: 'up',
      schemaVersion: MIGRATIONS.at(-1)?.id,
    });
  });

  it('rejects a wrong token', async () => {
    expect((await health('W'.repeat(43))).status).toBe(401);
  });

  it('the Store Node listens on 127.0.0.1 only', () => {
    expect(node.server.addresses().map((a) => a.address)).toEqual(['127.0.0.1']);
  });

  it('a second Store Node cannot take the same port (FND-005: no duplicate writers)', async () => {
    await expect(startStoreNode(store.config, store.nodeOptions())).rejects.toMatchObject({
      code: 'STORE_NODE_PORT_IN_USE',
    });
  });
});

describe('recovery kit (CR-002 item 3 as amended by CR-004)', () => {
  const paths = () => dataPaths(store.root);

  it('holds the backup key only encrypted: no raw key in any encoding', () => {
    const raw = readFileSync(paths().backupKey, 'utf8').trim();
    const key = Buffer.from(raw, 'base64');
    const kit = readFileSync(paths().recoveryKit, 'utf8');
    for (const form of [raw, key.toString('base64url'), key.toString('hex')]) {
      expect(kit).not.toContain(form);
    }
    expect(openBackupKey(readRecoveryKit(paths().recoveryKit), TEST_PASSPHRASE)).toEqual(key);
  });

  it('a wrong passphrase fails with RECOVERY_PASSPHRASE_WRONG', () => {
    expect(() =>
      openBackupKey(readRecoveryKit(paths().recoveryKit), 'not the recovery passphrase'),
    ).toThrow(expect.objectContaining({ code: 'RECOVERY_PASSPHRASE_WRONG' }));
  });

  it('re-running setup never asks for the passphrase again and keeps the kit', async () => {
    const before = readFileSync(paths().recoveryKit, 'utf8');
    const r = await provision({
      root: store.root,
      mongod,
      mongoPort: store.config.mongo.port,
      storeNodePort: store.config.port,
      recoveryPassphrase: () => Promise.reject(new Error('must not be asked')),
    });
    expect(r.recoveryKit).toBeNull();
    expect(readFileSync(paths().recoveryKit, 'utf8')).toBe(before);
  });
});
