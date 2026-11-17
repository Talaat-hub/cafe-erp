import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { Double, MongoServerError, type Db } from 'mongodb';
import { EXIT_CONFIG } from '../../src/cli.ts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { M0001_INIT } from '../../src/infrastructure/migrations/0001-init.ts';
import { MIGRATIONS, runMigrations } from '../../src/infrastructure/migrations/runner.ts';

const ALL_IDS = MIGRATIONS.map((m) => m.id);
const LATEST = MIGRATIONS.at(-1)?.id ?? null;
import { startStoreNode } from '../../src/runtime.ts';
import { freshDbName, provisionTestStore, type TestStore } from './harness.ts';

let store: TestStore;
let db: Db;
beforeAll(async () => {
  store = await provisionTestStore();
});
afterAll(async () => {
  await store.cleanup();
});

const rejectedByValidator = (p: Promise<unknown>) =>
  expect(p).rejects.toSatisfy((e) => e instanceof MongoServerError && e.code === 121);

describe('migration 0001 from an empty database (FND-003)', () => {
  beforeAll(async () => {
    db = (await store.adminClient()).db(freshDbName());
  });

  it('creates the collections of every migration with strict validators, indexes and records', async () => {
    const r = await runMigrations(db);
    expect(r).toEqual({ applied: ALL_IDS, schemaVersion: LATEST });
    const cols = await db.listCollections().toArray();
    expect(cols.map((c) => c.name).sort()).toEqual(
      [...new Set(MIGRATIONS.flatMap((m) => m.collections.map((c) => c.name)))].sort(),
    );
    for (const c of cols) {
      const options = (c as { options?: { validationLevel?: string; validationAction?: string } })
        .options;
      expect(options, c.name).toMatchObject({
        validationLevel: 'strict',
        validationAction: 'error',
      });
    }
    const indexes = (await db.collection('audit_log').indexes()).map((i) => i.name);
    expect(indexes).toEqual(
      expect.arrayContaining(['audit_log_at', 'audit_log_actorId', 'audit_log_entity']),
    );
    const settingsIx = await db.collection('settings').indexes();
    expect(settingsIx.find((i) => i.name === 'settings_storeId_unique')?.unique).toBe(true);
    const record = await db
      .collection('schema_migrations')
      .findOne({ _id: M0001_INIT.id as never });
    expect(record?.['checksum']).toMatch(/^[0-9a-f]{64}$/);
  });

  it('a second run is a no-op (forward-only, recorded version)', async () => {
    await expect(runMigrations(db)).resolves.toEqual({ applied: [], schemaVersion: LATEST });
  });

  it('validators reject unknown fields and floating-point integers', async () => {
    const seq = db.collection('sequences');
    await seq.insertOne({ _id: 'receipt:T1:2026' as never, storeId: 's1', value: 1 });
    await rejectedByValidator(
      seq.insertOne({ _id: 'x' as never, storeId: 's1', value: 1, extra: true }),
    );
    await rejectedByValidator(
      seq.insertOne({ _id: 'y' as never, storeId: 's1', value: new Double(1.5) }),
    );
    await rejectedByValidator(seq.insertOne({ _id: 'z' as never, storeId: 's1', value: -1 }));
  });

  it('converges when a previous run stopped after creating collections but before recording', async () => {
    const half = (await store.adminClient()).db(freshDbName());
    await half.createCollection('settings'); // no validator yet, as if interrupted
    await expect(runMigrations(half)).resolves.toMatchObject({ applied: ALL_IDS });
    await rejectedByValidator(
      half.collection('settings').insertOne({ _id: 'a' as never, bogus: 1 }),
    );
  });

  it('two concurrent runners converge on one record', async () => {
    const target = (await store.adminClient()).db(freshDbName());
    const results = await Promise.all([runMigrations(target), runMigrations(target)]);
    expect(results.flatMap((r) => r.applied).sort()).toEqual(ALL_IDS);
    expect(await target.collection('schema_migrations').countDocuments()).toBe(MIGRATIONS.length);
  });
});

describe('checksum mismatch blocks startup (rejection path)', () => {
  it('runMigrations throws MIGRATION_CHECKSUM_MISMATCH on a tampered record', async () => {
    const tampered = (await store.adminClient()).db(freshDbName());
    await runMigrations(tampered);
    await tampered
      .collection('schema_migrations')
      .updateOne({ _id: M0001_INIT.id as never }, { $set: { checksum: 'f'.repeat(64) } });
    await expect(runMigrations(tampered)).rejects.toMatchObject({
      code: 'MIGRATION_CHECKSUM_MISMATCH',
    });
  });

  it('the Store Node does not start serving: ready rejects with the typed error', async () => {
    const admin = await store.adminClient();
    const { dbName } = store.config.mongo;
    await runMigrations(admin.db(dbName));
    await admin
      .db(dbName)
      .collection('schema_migrations')
      .updateOne({ _id: M0001_INIT.id as never }, { $set: { checksum: 'e'.repeat(64) } });
    const node = await startStoreNode(store.config, store.nodeOptions());
    try {
      await expect(node.ready).rejects.toMatchObject({ code: 'MIGRATION_CHECKSUM_MISMATCH' });
    } finally {
      await node.close();
    }
  });

  it('the Store Node process exits once with EX_CONFIG and the typed code (no startup)', () => {
    // The configured database was tampered with in the previous test.
    const r = spawnSync(
      process.execPath,
      [join(import.meta.dirname, '..', '..', 'src', 'store-node.ts')],
      {
        env: { ...process.env, CAFE_ERP_DATA_DIR: store.root },
        encoding: 'utf8',
        timeout: 60_000,
      },
    );
    expect(r.status).toBe(EXIT_CONFIG);
    const last = JSON.parse(r.stderr.trim().split('\n').at(-1) ?? '{}') as Record<string, unknown>;
    expect(last).toMatchObject({ level: 'fatal', code: 'MIGRATION_CHECKSUM_MISMATCH' });
  });
});
