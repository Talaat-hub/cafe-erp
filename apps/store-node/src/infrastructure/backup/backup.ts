import {
  accessSync,
  constants,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statfsSync,
} from 'node:fs';
import { join } from 'node:path';
import type { Document, MongoClient } from 'mongodb';
import { ERROR_CODES } from '@cafe-erp/contracts/errors';
import { AppError } from '../../application/errors.ts';
import { writeConfig } from '../config.ts';
import {
  BackupManifest,
  keyCheck,
  manifestIsAuthentic,
  signManifest,
  verifyArchive,
  writeArchive,
  type ArchiveLine,
} from './archive.ts';

/** Default safe-stop threshold for free space (provisional default, CR-002). */
export const DISK_LOW_MB = 1024;

export function freeMb(dir: string): number {
  const s = statfsSync(dir);
  return Math.floor((s.bavail * s.bsize) / (1024 * 1024));
}

/** BACKUP_DESTINATION_UNAVAILABLE if the folder cannot be created or written; DISK_LOW if nearly full. */
export function checkDestination(dir: string, minFreeMb = DISK_LOW_MB): void {
  try {
    mkdirSync(dir, { recursive: true });
    accessSync(dir, constants.W_OK);
  } catch {
    throw new AppError(
      ERROR_CODES.BACKUP_DESTINATION_UNAVAILABLE,
      `Backup folder is not available: ${dir}. Sales continue; check the drive or network path.`,
    );
  }
  const free = freeMb(dir);
  if (free < minFreeMb) {
    throw new AppError(
      ERROR_CODES.DISK_LOW,
      `Only ${String(free)} MB free at ${dir}; at least ${String(minFreeMb)} MB is required.`,
    );
  }
}

/**
 * `cafe-erp-YYYYMMDDTHHMMSSmmmZ` for a UTC instant. Milliseconds matter: two backups in the same
 * second (startup, then a pre-migration backup) must never share a name.
 */
export function backupBaseName(at: Date): string {
  return `cafe-erp-${at.toISOString().replace(/[-:.]/g, '')}`;
}

export interface BackupResult {
  manifestPath: string;
  archivePath: string;
  manifest: BackupManifest;
}

/**
 * Takes a consistent, encrypted backup of one database (11-SECURITY §11.1). All collections are
 * read from one snapshot, so the backup is a single point in time. The archive is verified
 * (checksum, key, tag, counts) before the manifest is written: a backup without a manifest is
 * incomplete and is never used.
 */
export async function createBackup(o: {
  client: MongoClient;
  dbName: string;
  directory: string;
  key: Buffer;
  appVersion: string;
  now?: Date;
  minFreeMb?: number;
}): Promise<BackupResult> {
  checkDestination(o.directory, o.minFreeMb);
  let at = o.now ?? new Date();
  // Never overwrite an existing backup: step to the next free millisecond.
  while (existsSync(join(o.directory, `${backupBaseName(at)}.manifest.json`))) {
    at = new Date(at.getTime() + 1);
  }
  const base = backupBaseName(at);
  const archivePath = join(o.directory, `${base}.cebak`);
  const manifestPath = join(o.directory, `${base}.manifest.json`);
  const db = o.client.db(o.dbName);
  const infos = (await db.listCollections({ type: 'collection' }).toArray()) as {
    name: string;
    options?: Document;
  }[];
  const names = infos
    .map((c) => c.name)
    .filter((n) => !n.startsWith('system.'))
    .sort();
  const counts: Record<string, number> = {};
  let schemaVersion: string | null = null;

  const session = o.client.startSession({ snapshot: true });
  async function* lines(): AsyncGenerator<ArchiveLine> {
    for (const name of names) {
      const options = infos.find((c) => c.name === name)?.options ?? {};
      const indexes = (await db.collection(name).indexes()).filter((i) => i.name !== '_id_');
      yield { header: { collection: name, options, indexes } };
      counts[name] = 0;
      for await (const doc of db.collection(name).find({}, { session }).sort({ _id: 1 })) {
        counts[name] += 1;
        if (name === 'schema_migrations') {
          const id = String(doc['_id']);
          if (schemaVersion === null || id > schemaVersion) schemaVersion = id;
        }
        yield { collection: name, doc };
      }
    }
  }

  try {
    const { sha256, sizeBytes } = await writeArchive(archivePath, o.key, lines());
    const manifest: BackupManifest = signManifest(o.key, {
      format: 'cafe-erp-backup',
      formatVersion: 1,
      appVersion: o.appVersion,
      schemaVersion,
      dbName: o.dbName,
      createdAt: at.toISOString(),
      archive: `${base}.cebak`,
      sha256,
      sizeBytes,
      keyCheck: keyCheck(o.key).toString('hex'),
      collections: counts,
    });
    await verifyArchive(archivePath, manifest, o.key);
    writeConfig(manifestPath, manifest);
    return { manifestPath, archivePath, manifest };
  } catch (e) {
    rmSync(archivePath, { force: true });
    if (e instanceof AppError) throw e;
    throw new AppError(
      ERROR_CODES.BACKUP_DESTINATION_UNAVAILABLE,
      `Backup could not be written to ${o.directory}. Sales continue.`,
    );
  } finally {
    await session.endSession();
  }
}

export interface BackupEntry {
  manifestPath: string;
  manifest: BackupManifest;
}

/**
 * Complete backups in a folder, newest first: manifest present, valid, authentic under this key,
 * and not dated in the future. Anything else in the folder is ignored, so a planted manifest can
 * neither suppress scheduled backups nor trigger pruning (security review M3).
 */
export function listBackups(directory: string, key: Buffer, now = new Date()): BackupEntry[] {
  const latest = now.getTime() + 5 * 60_000;
  let files: string[];
  try {
    files = readdirSync(directory);
  } catch {
    return [];
  }
  const out: BackupEntry[] = [];
  for (const f of files.filter((n) => n.endsWith('.manifest.json'))) {
    const manifestPath = join(directory, f);
    try {
      const parsed = BackupManifest.safeParse(JSON.parse(readFileSync(manifestPath, 'utf8')));
      if (
        parsed.success &&
        Date.parse(parsed.data.createdAt) <= latest &&
        manifestIsAuthentic(key, parsed.data)
      ) {
        out.push({ manifestPath, manifest: parsed.data });
      }
    } catch {
      // unreadable manifest: not a usable backup
    }
  }
  return out.sort((a, b) => b.manifest.createdAt.localeCompare(a.manifest.createdAt));
}

/**
 * Retention (11-SECURITY §11.1, provisional): keep the newest backup of each of the last
 * `daily` UTC days and of each of the last `monthly` UTC months; the newest backup is always kept.
 * Returns the entries to delete. Pure.
 */
export function selectForDeletion<T extends { manifest: { createdAt: string } }>(
  newestFirst: readonly T[],
  daily = 30,
  monthly = 12,
): T[] {
  const keep = new Set<T>();
  const days = new Set<string>();
  const months = new Set<string>();
  for (const b of newestFirst) {
    const day = b.manifest.createdAt.slice(0, 10);
    const month = day.slice(0, 7);
    if (!days.has(day) && days.size < daily) {
      days.add(day);
      keep.add(b);
    }
    if (!months.has(month) && months.size < monthly) {
      months.add(month);
      keep.add(b);
    }
  }
  if (newestFirst[0] !== undefined) keep.add(newestFirst[0]);
  return newestFirst.filter((b) => !keep.has(b));
}

export function pruneBackups(directory: string, key: Buffer, daily = 30, monthly = 12): number {
  const doomed = selectForDeletion(listBackups(directory, key), daily, monthly);
  for (const b of doomed) {
    rmSync(join(directory, b.manifest.archive), { force: true });
    rmSync(b.manifestPath, { force: true });
  }
  return doomed.length;
}
