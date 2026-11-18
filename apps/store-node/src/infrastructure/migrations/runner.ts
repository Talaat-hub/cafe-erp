import { MongoServerError, type Db } from 'mongodb';
import { ERROR_CODES } from '@cafe-erp/contracts/errors';
import { AppError } from '../../application/errors.ts';
import { M0001_INIT } from './0001-init.ts';
import { M0002_USERS } from './0002-users-roles-sessions.ts';
import { M0003_OWNER_RECOVERY } from './0003-owner-recovery.ts';
import { M0004_CUSTOM_ROLES } from './0004-custom-roles.ts';
import { M0005_CATALOG } from './0005-catalog.ts';
import { M0006_STOCK_MOVEMENTS } from './0006-stock-movements.ts';
import { M0007_SALES } from './0007-sales.ts';
import { M0008_CRM } from './0008-crm.ts';
import { M0009_ATTENDANCE } from './0009-attendance.ts';
import { migrationChecksum, type Migration } from './migration.ts';

/** All migrations, in order. Append only. */
export const MIGRATIONS: readonly Migration[] = [
  M0001_INIT,
  M0002_USERS,
  M0003_OWNER_RECOVERY,
  M0004_CUSTOM_ROLES,
  M0005_CATALOG,
  M0006_STOCK_MOVEMENTS,
  M0007_SALES,
  M0008_CRM,
  M0009_ATTENDANCE,
];

export interface AppliedMigration {
  _id: string;
  checksum: string;
  appliedAt: string;
  durationMs: number;
}

const NAMESPACE_EXISTS = 48;
const DUPLICATE_KEY = 11000;

/**
 * Compares what the database says was applied with what this build knows (FND-003).
 * A changed or unknown applied migration blocks startup: the code and the schema disagree.
 */
export function planMigrations(
  known: readonly Migration[],
  applied: readonly Pick<AppliedMigration, '_id' | 'checksum'>[],
): Migration[] {
  const byId = new Map(known.map((m) => [m.id, m]));
  for (const a of applied) {
    const m = byId.get(a._id);
    if (m === undefined) {
      throw new AppError(
        ERROR_CODES.MIGRATION_CHECKSUM_MISMATCH,
        `The database has migration ${a._id}, which this version does not know. Install the matching or a newer version.`,
        [{ path: a._id, message: 'unknown applied migration' }],
      );
    }
    if (migrationChecksum(m) !== a.checksum) {
      throw new AppError(
        ERROR_CODES.MIGRATION_CHECKSUM_MISMATCH,
        `Migration ${a._id} was changed after it was applied. Startup is blocked; contact support.`,
        [{ path: a._id, message: 'checksum mismatch' }],
      );
    }
  }
  const done = new Set(applied.map((a) => a._id));
  return known.filter((m) => !done.has(m.id));
}

async function applyCollections(db: Db, m: Migration): Promise<void> {
  for (const c of m.collections) {
    const options = {
      validator: c.validator,
      validationLevel: 'strict',
      validationAction: 'error',
    };
    try {
      await db.createCollection(c.name, options);
    } catch (e) {
      if (!(e instanceof MongoServerError && e.code === NAMESPACE_EXISTS)) throw e;
      // A previous run stopped half way: converge instead of failing (DDL is idempotent).
      await db.command({ collMod: c.name, ...options });
    }
    for (const ix of c.indexes) {
      await db.collection(c.name).createIndex(ix.key, {
        name: ix.name,
        ...(ix.unique === true ? { unique: true } : {}),
        ...(ix.partial === undefined ? {} : { partialFilterExpression: ix.partial }),
      });
    }
  }
}

/**
 * Applies pending migrations, forward only. Each migration is idempotent DDL followed by one
 * `schema_migrations` insert, so two concurrent runners converge: the loser gets a duplicate key
 * and re-verifies the checksum. A data-changing migration must add a backup step and a lock first
 * (FND-004, Slice 1.3).
 */
export async function runMigrations(
  db: Db,
  known: readonly Migration[] = MIGRATIONS,
  now: () => Date = () => new Date(),
  /**
   * FND-004: runs before any migration is applied to a database that already has applied
   * migrations (an empty database has nothing to protect). It must take and verify a backup, or
   * throw: a failure stops the migration.
   */
  beforeApply?: (pending: readonly Migration[]) => Promise<void>,
): Promise<{ applied: string[]; schemaVersion: string | null }> {
  const records = db.collection<AppliedMigration>('schema_migrations');
  const existing = await records.find({}).toArray();
  const pending = planMigrations(known, existing);
  if (pending.length > 0 && existing.length > 0) {
    if (beforeApply === undefined) {
      throw new AppError(
        ERROR_CODES.BACKUP_DESTINATION_UNAVAILABLE,
        'A backup is required before migrating a database that holds data, and none is configured.',
      );
    }
    await beforeApply(pending);
  }
  const applied: string[] = [];
  for (const m of pending) {
    const started = now().getTime();
    await applyCollections(db, m);
    const record: AppliedMigration = {
      _id: m.id,
      checksum: migrationChecksum(m),
      appliedAt: now().toISOString(),
      durationMs: Math.max(0, now().getTime() - started),
    };
    try {
      await records.insertOne(record);
      applied.push(m.id);
    } catch (e) {
      if (!(e instanceof MongoServerError && e.code === DUPLICATE_KEY)) throw e;
      planMigrations(known, await records.find({ _id: m.id }).toArray());
    }
  }
  const last = await records.find({}).sort({ _id: -1 }).limit(1).toArray();
  return { applied, schemaVersion: last[0]?._id ?? null };
}
