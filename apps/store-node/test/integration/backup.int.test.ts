import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { join } from 'node:path';
import { Long, MongoServerError, type Db } from 'mongodb';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { parseKey } from '../../src/infrastructure/backup/archive.ts';
import { createBackup, listBackups } from '../../src/infrastructure/backup/backup.ts';
import { restoreBackup } from '../../src/infrastructure/backup/restore.ts';
import { dataPaths } from '../../src/infrastructure/config.ts';
import type { Migration } from '../../src/infrastructure/migrations/migration.ts';
import { MIGRATIONS, runMigrations } from '../../src/infrastructure/migrations/runner.ts';
import { createMongoClient } from '../../src/infrastructure/mongo.ts';
import { startStoreNode } from '../../src/runtime.ts';
import { TEST_PASSPHRASE, freshDbName, provisionTestStore, type TestStore } from './harness.ts';

let store: TestStore;
let key: Buffer;
beforeAll(async () => {
  store = await provisionTestStore();
  key = parseKey(readFileSync(dataPaths(store.root).backupKey, 'utf8'));
});
afterAll(async () => {
  await store.cleanup();
});

/** A realistic small store: Arabic text, Int64 counters, 1,000 audit events. */
async function seed(db: Db): Promise<void> {
  await runMigrations(db);
  await db.collection('settings').insertOne({
    _id: 'settings-1' as never,
    storeId: 's1',
    createdAt: '2026-11-09T00:00:00.000Z',
    createdBy: 'system',
    version: 1,
    storeProfile: { name: 'قهوة الصباح', city: 'القاهرة' },
    currency: 'EGP',
    timezone: 'Africa/Cairo',
    businessDayBoundary: '04:00',
  });
  await db.collection('sequences').insertMany([
    { _id: 'receipt:T1:2026' as never, storeId: 's1', value: Long.fromNumber(4_294_967_296) },
    { _id: 'invoice:T1:2026' as never, storeId: 's1', value: 12 },
  ]);
  await db.collection('audit_log').insertMany(
    Array.from({ length: 1000 }, (_, i) => ({
      _id: `audit-${String(i).padStart(4, '0')}` as never,
      storeId: 's1',
      at: new Date(Date.UTC(2026, 10, 9, 0, 0, i)).toISOString(),
      actorId: 'system',
      action: i % 2 === 0 ? 'sale.post' : 'شيفت.فتح',
      entityType: 'sale',
      entityId: `sale-${String(i)}`,
      payload: { totalMinor: 1250 + i },
      seq: i + 1,
      prevHash: '0'.repeat(64),
      hash: '1'.repeat(64),
    })),
  );
}

const backupUser = () =>
  createMongoClient({ port: store.config.mongo.port, credentials: store.config.mongo.backup });

describe('backup and restore (OPS-003, OPS-004 on one machine; CI repeats it across machines)', () => {
  let source: Db;
  let manifestPath: string;
  const dir = () => join(store.root, 'backups-test');

  beforeAll(async () => {
    const admin = await store.adminClient();
    source = admin.db(store.config.mongo.dbName);
    await seed(source);
  });

  it('the read-only backup user takes a consistent, verified, encrypted backup', async () => {
    const c = backupUser();
    try {
      const r = await createBackup({
        client: c,
        dbName: store.config.mongo.dbName,
        directory: dir(),
        key,
        appVersion: '0.1.0',
      });
      manifestPath = r.manifestPath;
      expect(r.manifest.collections).toMatchObject({
        audit_log: 1000,
        schema_migrations: MIGRATIONS.length,
        sequences: 2,
        settings: 1,
      });
      expect(r.manifest.schemaVersion).toBe(MIGRATIONS.at(-1)?.id);
      expect(readFileSync(r.archivePath).includes(Buffer.from('قهوة'))).toBe(false);
    } finally {
      await c.close();
    }
  });

  it('the backup user cannot write', async () => {
    const c = backupUser();
    try {
      await expect(
        c
          .db(store.config.mongo.dbName)
          .collection('audit_log')
          .insertOne({ _id: 'x' as never }),
      ).rejects.toSatisfy((e) => e instanceof MongoServerError && e.code === 13);
    } finally {
      await c.close();
    }
  });

  it('the restore command needs the right recovery passphrase and writes nothing without it', async () => {
    const restoreCli = fileURLToPath(new URL('../../src/restore.ts', import.meta.url));
    const snapshot = () =>
      ['config', 'backups', 'restore-work']
        .map((d) => join(store.root, d))
        .filter((d) => existsSync(d))
        .flatMap((d) => readdirSync(d).map((f) => `${f}:${String(statSync(join(d, f)).mtimeMs)}`));
    const admin = await store.adminClient();
    const dbsBefore = (await admin.db('admin').admin().listDatabases()).databases.map(
      (d) => d.name,
    );
    const filesBefore = snapshot();
    const run = (passphrase: string | undefined) => {
      const env: NodeJS.ProcessEnv = { ...process.env, CAFE_ERP_DATA_DIR: store.root };
      delete env['CAFE_ERP_RECOVERY_PASSPHRASE'];
      if (passphrase !== undefined) env['CAFE_ERP_RECOVERY_PASSPHRASE'] = passphrase;
      const kit = dataPaths(store.root).recoveryKit;
      return spawnSync(
        process.execPath,
        [restoreCli, '--manifest', manifestPath, '--recovery-kit', kit],
        { env, encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] },
      );
    };
    const wrong = run(`${TEST_PASSPHRASE}x`);
    expect(wrong.status, wrong.stderr).toBe(78);
    expect(wrong.stderr).toContain('RECOVERY_PASSPHRASE_WRONG');
    const missing = run(undefined); // stdin is a pipe: no terminal to ask at
    expect(missing.status, missing.stderr).toBe(78);
    expect(missing.stderr).toContain('RECOVERY_PASSPHRASE_REQUIRED');
    expect(snapshot()).toEqual(filesBefore);
    expect((await admin.db('admin').admin().listDatabases()).databases.map((d) => d.name)).toEqual(
      dbsBefore,
    );
  });

  it('restores into an empty database: same counts, documents, validators and indexes', async () => {
    const admin = await store.adminClient();
    const targetName = freshDbName();
    const r = await restoreBackup({
      client: admin,
      dbName: targetName,
      manifestPath,
      key,
      workDir: join(store.root, 'restore-work'),
    });
    expect(r.counts).toEqual(r.manifest.collections);
    const target = admin.db(targetName);
    for (const name of ['settings', 'sequences', 'audit_log', 'schema_migrations']) {
      const a = await source.collection(name).find({}).sort({ _id: 1 }).toArray();
      const b = await target.collection(name).find({}).sort({ _id: 1 }).toArray();
      expect(b, name).toEqual(a);
    }
    // The driver promotes safe Int64 values to numbers on read; check the stored BSON type instead.
    expect(
      await target
        .collection('sequences')
        .countDocuments({ _id: 'receipt:T1:2026' as never, value: { $type: 'long' } }),
    ).toBe(1);
    const audit = await target.listCollections({ name: 'audit_log' }).toArray();
    expect(audit[0]).toMatchObject({ options: { validationLevel: 'strict' } });
    const ix = (await target.collection('audit_log').indexes()).map((i) => i.name);
    expect(ix).toEqual(expect.arrayContaining(['audit_log_at', 'audit_log_entity']));
    // Validators came back too: an unknown field is still rejected.
    await expect(
      target
        .collection('sequences')
        .insertOne({ _id: 'bad' as never, storeId: 's', value: 1, x: 1 }),
    ).rejects.toSatisfy((e) => e instanceof MongoServerError && e.code === 121);
  });

  it('refuses to restore over data: RESTORE_TARGET_NOT_EMPTY, nothing changed', async () => {
    const admin = await store.adminClient();
    const before = await source.collection('audit_log').countDocuments();
    await expect(
      restoreBackup({
        client: admin,
        dbName: store.config.mongo.dbName,
        manifestPath,
        key,
        workDir: join(store.root, 'restore-work'),
      }),
    ).rejects.toMatchObject({ code: 'RESTORE_TARGET_NOT_EMPTY' });
    expect(await source.collection('audit_log').countDocuments()).toBe(before);
  });

  it('a wrong key is BACKUP_KEY_INVALID and writes nothing', async () => {
    const admin = await store.adminClient();
    const targetName = freshDbName();
    await expect(
      restoreBackup({
        client: admin,
        dbName: targetName,
        manifestPath,
        key: Buffer.alloc(32, 7),
        workDir: join(store.root, 'restore-work'),
      }),
    ).rejects.toMatchObject({ code: 'BACKUP_KEY_INVALID' });
    const dbs = await admin.db('admin').admin().listDatabases({ nameOnly: true });
    expect(dbs.databases.map((d) => d.name)).not.toContain(targetName);
  });

  it('a tampered archive is BACKUP_INTEGRITY_FAILED and writes nothing', async () => {
    const admin = await store.adminClient();
    const manifest = JSON.parse(readFileSync(manifestPath, 'utf8')) as { archive: string };
    const archive = join(dir(), manifest.archive);
    const bytes = readFileSync(archive);
    bytes[200] = (bytes[200] ?? 0) ^ 1;
    writeFileSync(archive, bytes);
    const targetName = freshDbName();
    await expect(
      restoreBackup({
        client: admin,
        dbName: targetName,
        manifestPath,
        key,
        workDir: join(store.root, 'restore-work'),
      }),
    ).rejects.toMatchObject({ code: 'BACKUP_INTEGRITY_FAILED' });
    const dbs = await admin.db('admin').admin().listDatabases({ nameOnly: true });
    expect(dbs.databases.map((d) => d.name)).not.toContain(targetName);
  });
});

const extraMigration: Migration = {
  id: '209911010000_test_extra',
  collections: [{ name: 'test_extra', validator: {}, indexes: [] }],
};

describe('Store Node backups (OPS-003, FND-004)', () => {
  const extra = extraMigration;

  it('takes a backup at startup when none exists, and reports it in health', async () => {
    const node = await startStoreNode(store.config, store.nodeOptions());
    try {
      await node.ready;
      await expect
        .poll(() => listBackups(store.config.backup.directory, key).length)
        .toBeGreaterThan(0);
      const res = await node.server.inject({
        method: 'GET',
        url: '/api/v1/health',
        headers: {
          host: `127.0.0.1:${String(store.config.port)}`,
          authorization: `Bearer ${store.token()}`,
        },
      });
      expect(res.json()).toMatchObject({ backup: { status: 'ok', code: null } });
    } finally {
      await node.close();
    }
  });

  it('FND-004: a verified backup of the old schema exists before a new migration is applied', async () => {
    const before = listBackups(store.config.backup.directory, key).length;
    const startedAt = new Date().toISOString();
    const node = await startStoreNode(store.config, {
      ...store.nodeOptions(),
      migrations: [...MIGRATIONS, extra],
    });
    try {
      await node.ready;
    } finally {
      await node.close();
    }
    const backups = listBackups(store.config.backup.directory, key);
    expect(backups.length).toBeGreaterThan(before);
    // Only backups taken by THIS startup count; the newest of them must be the pre-migration one.
    const fromThisStart = backups.filter((b) => b.manifest.createdAt >= startedAt);
    expect(fromThisStart.length).toBeGreaterThan(0);
    const preMigration = fromThisStart.at(-1); // oldest of this start: taken before migrating
    expect(preMigration?.manifest.schemaVersion).toBe(MIGRATIONS.at(-1)?.id);
    expect(Object.keys(preMigration?.manifest.collections ?? {})).not.toContain('test_extra');
    // ...and it restores.
    const admin = await store.adminClient();
    const r = await restoreBackup({
      client: admin,
      dbName: freshDbName(),
      manifestPath: preMigration?.manifestPath ?? '',
      key,
      workDir: join(store.root, 'restore-work'),
    });
    expect(r.counts['audit_log']).toBe(1000);
    // The live database moved on.
    const applied = await admin
      .db(store.config.mongo.dbName)
      .collection('schema_migrations')
      .findOne({ _id: extra.id as never });
    expect(applied).not.toBeNull();
  });

  it('FND-004 rejection: no backup possible → the migration is not applied, startup stops', async () => {
    const blocked = join(store.root, 'not-a-folder');
    writeFileSync(blocked, 'x');
    const another: Migration = { ...extra, id: '209912010000_test_blocked', collections: [] };
    const node = await startStoreNode(
      { ...store.config, backup: { directory: join(blocked, 'sub') } },
      { ...store.nodeOptions(), migrations: [...MIGRATIONS, extra, another] },
    );
    try {
      await expect(node.ready).rejects.toMatchObject({ code: 'BACKUP_DESTINATION_UNAVAILABLE' });
    } finally {
      await node.close();
    }
    const admin = await store.adminClient();
    const applied = await admin
      .db(store.config.mongo.dbName)
      .collection('schema_migrations')
      .findOne({ _id: another.id as never });
    expect(applied).toBeNull();
  });

  it('destination unavailable during normal running: health stays ok, backup is failed (sales continue)', async () => {
    const blocked = join(store.root, 'not-a-folder');
    const node = await startStoreNode(
      { ...store.config, backup: { directory: join(blocked, 'sub') } },
      { ...store.nodeOptions(), migrations: [...MIGRATIONS, extra] },
    );
    try {
      await node.ready;
      await node.backupNow();
      const res = await node.server.inject({
        method: 'GET',
        url: '/api/v1/health',
        headers: {
          host: `127.0.0.1:${String(store.config.port)}`,
          authorization: `Bearer ${store.token()}`,
        },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({
        status: 'ok',
        backup: { status: 'failed', code: 'BACKUP_DESTINATION_UNAVAILABLE' },
      });
    } finally {
      await node.close();
    }
    expect(existsSync(join(blocked, 'sub'))).toBe(false);
  });
});

describe('safe-stop, schedule and tampering (QA and security review)', () => {
  const healthOf = async (node: Awaited<ReturnType<typeof startStoreNode>>) =>
    (
      await node.server.inject({
        method: 'GET',
        url: '/api/v1/health',
        headers: {
          host: `127.0.0.1:${String(store.config.port)}`,
          authorization: `Bearer ${store.token()}`,
        },
      })
    ).json<Record<string, unknown>>();

  it('DISK_LOW: a nearly full data drive is a blocking maintenance state', async () => {
    const node = await startStoreNode(store.config, {
      ...store.nodeOptions(),
      migrations: [...MIGRATIONS, extraMigration],
      minFreeMb: Number.MAX_SAFE_INTEGER,
    });
    try {
      await node.ready;
      expect(await healthOf(node)).toMatchObject({
        status: 'maintenance',
        code: 'DISK_LOW',
        db: 'up',
        disk: { status: 'low' },
      });
    } finally {
      await node.close();
    }
  });

  it('scheduled backups: a due backup is taken on every check', async () => {
    const node = await startStoreNode(store.config, {
      ...store.nodeOptions(),
      migrations: [...MIGRATIONS, extraMigration],
      backupMaxAgeMs: 0,
      backupCheckMs: 200,
    });
    try {
      await node.ready;
      // Same-day retention prunes older backups, so count distinct backups taken (health.lastAt).
      const seen = new Set<string>();
      await expect
        .poll(
          async () => {
            const backup = (await healthOf(node))['backup'] as { lastAt: string | null };
            if (backup.lastAt !== null) seen.add(backup.lastAt);
            return seen.size;
          },
          { timeout: 30_000, interval: 100 },
        )
        .toBeGreaterThanOrEqual(3);
    } finally {
      await node.close();
    }
  });

  it('a planted, future-dated or unsigned manifest is ignored by health and retention', () => {
    const dir = store.config.backup.directory;
    const real = listBackups(dir, key)[0];
    expect(real).toBeDefined();
    const planted = { ...real?.manifest, createdAt: '2099-01-01T00:00:00.000Z' };
    writeFileSync(join(dir, 'cafe-erp-20990101T000000000Z.manifest.json'), JSON.stringify(planted));
    expect(listBackups(dir, key)[0]?.manifest.createdAt).toBe(real?.manifest.createdAt);
  });

  it('restore verifies and loads a private copy kept in the data root (security review M2)', async () => {
    const admin = await store.adminClient();
    const dir = join(store.root, 'swap-test');
    const c = backupUser();
    let manifestPath: string;
    try {
      manifestPath = (
        await createBackup({
          client: c,
          dbName: store.config.mongo.dbName,
          directory: dir,
          key,
          appVersion: '0.1.0',
        })
      ).manifestPath;
    } finally {
      await c.close();
    }
    // The original may sit on USB or a share; verification and loading both read the private copy.
    const targetName = freshDbName();
    const r = await restoreBackup({
      client: admin,
      dbName: targetName,
      manifestPath,
      key,
      workDir: join(store.root, 'restore-work'),
    });
    expect(r.counts['audit_log']).toBe(1000);
    expect(existsSync(join(store.root, 'restore-work'))).toBe(true); // the copy is removed afterwards
    expect(readdirSync(join(store.root, 'restore-work'))).toEqual([]);
  });
});
