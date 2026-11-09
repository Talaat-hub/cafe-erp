import { copyFileSync, mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { Db, Document, MongoClient } from 'mongodb';
import { ERROR_CODES } from '@cafe-erp/contracts/errors';
import { AppError } from '../../application/errors.ts';
import { BackupManifest, readArchive, verifyArchive } from './archive.ts';

const BATCH = 500;

export function readManifest(manifestPath: string): BackupManifest {
  let parsed;
  try {
    parsed = BackupManifest.safeParse(JSON.parse(readFileSync(manifestPath, 'utf8')));
  } catch {
    throw new AppError(
      ERROR_CODES.BACKUP_INTEGRITY_FAILED,
      `Backup manifest is missing or unreadable: ${manifestPath}`,
    );
  }
  if (!parsed.success) {
    throw new AppError(
      ERROR_CODES.BACKUP_INTEGRITY_FAILED,
      `Backup manifest is invalid: ${manifestPath}`,
    );
  }
  return parsed.data;
}

/**
 * Refuses to overwrite data: the target may only hold empty collections and migration records
 * (a freshly provisioned store). Anything else is RESTORE_TARGET_NOT_EMPTY.
 */
async function assertRestorable(client: MongoClient, dbName: string): Promise<void> {
  const db = client.db(dbName);
  for (const c of await db.listCollections({ type: 'collection' }).toArray()) {
    if (c.name === 'schema_migrations' || c.name.startsWith('system.')) continue;
    if ((await db.collection(c.name).estimatedDocumentCount()) > 0) {
      throw new AppError(
        ERROR_CODES.RESTORE_TARGET_NOT_EMPTY,
        `Database ${dbName} already holds data (${c.name}). Restore only into a new, empty store.`,
      );
    }
  }
}

export interface RestoreResult {
  manifest: BackupManifest;
  counts: Record<string, number>;
  durationMs: number;
}

/**
 * Restores a verified backup into `dbName` (11-SECURITY §11.4). Order: verify the whole archive
 * (checksum, key, tag, counts) → check the target holds no data → drop the empty target → recreate
 * collections with their validators and indexes → insert documents → recount against the manifest.
 * Nothing is written until verification has passed.
 */
export async function restoreBackup(o: {
  client: MongoClient;
  dbName: string;
  manifestPath: string;
  key: Buffer;
  /** A private folder (ACL-restricted data root): the archive is copied here, then verified and
   * restored from the copy, so a file on USB or a share cannot change between the two passes. */
  workDir: string;
  now?: () => number;
}): Promise<RestoreResult> {
  const now = o.now ?? (() => Date.now());
  const started = now();
  const manifest = readManifest(o.manifestPath);
  mkdirSync(o.workDir, { recursive: true });
  const archivePath = join(o.workDir, `restore-${String(process.pid)}-${manifest.archive}`);
  copyFileSync(join(dirname(o.manifestPath), manifest.archive), archivePath);
  try {
    await verifyArchive(archivePath, manifest, o.key);
    await assertRestorable(o.client, o.dbName);
    return await load(o.client.db(o.dbName), archivePath, manifest, o.key, now, started);
  } finally {
    rmSync(archivePath, { force: true });
  }
}

async function load(
  db: Db,
  archivePath: string,
  manifest: BackupManifest,
  key: Buffer,
  now: () => number,
  started: number,
): Promise<RestoreResult> {
  await db.dropDatabase();
  try {
    return await insertAll(db, archivePath, manifest, key, now, started);
  } catch (e) {
    await db.dropDatabase(); // never leave a half-restored store
    throw e;
  }
}

async function insertAll(
  db: Db,
  archivePath: string,
  manifest: BackupManifest,
  key: Buffer,
  now: () => number,
  started: number,
): Promise<RestoreResult> {
  let batch: Document[] = [];
  let current: string | null = null;
  const flush = async () => {
    if (current !== null && batch.length > 0)
      await db.collection(current).insertMany(batch, { ordered: true });
    batch = [];
  };
  for await (const line of readArchive(archivePath, key)) {
    if ('header' in line) {
      await flush();
      current = line.header.collection;
      await db.createCollection(current, line.header.options);
      // `v` and `ns` describe the source server; the target assigns its own.
      const indexes = line.header.indexes.map(
        (spec) =>
          Object.fromEntries(Object.entries(spec).filter(([k]) => k !== 'v' && k !== 'ns')) as {
            key: Document;
            name: string;
          },
      );
      if (indexes.length > 0) await db.collection(current).createIndexes(indexes);
    } else {
      batch.push(line.doc);
      if (batch.length >= BATCH) await flush();
    }
  }
  await flush();

  const counts: Record<string, number> = {};
  for (const name of Object.keys(manifest.collections)) {
    counts[name] = await db.collection(name).countDocuments();
  }
  if (
    JSON.stringify(Object.entries(counts).sort()) !==
    JSON.stringify(Object.entries(manifest.collections).sort())
  ) {
    throw new AppError(
      ERROR_CODES.BACKUP_INTEGRITY_FAILED,
      'Restored document counts do not match the manifest.',
    );
  }
  return { manifest, counts, durationMs: now() - started };
}
