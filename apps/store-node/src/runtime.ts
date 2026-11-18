import type { Writable } from 'node:stream';
import { setTimeout as sleep } from 'node:timers/promises';
import type { FastifyInstance } from 'fastify';
import { ERROR_CODES, type ErrorCode } from '@cafe-erp/contracts/errors';
import type { StoreHealth } from '@cafe-erp/contracts/store-node';
import { buildServer } from './api/server.ts';
import { opHandlers } from './api/ops-handlers.ts';
import { StoreDb } from './infrastructure/store-db.ts';
import { FieldCipher } from './infrastructure/field-crypto.ts';
import { AuthService } from './application/auth-service.ts';
import { AppError, isAppError } from './application/errors.ts';
import {
  DISK_LOW_MB,
  createBackup,
  freeMb,
  listBackups,
  pruneBackups,
} from './infrastructure/backup/backup.ts';
import { dataPaths, type StoreNodeConfig } from './infrastructure/config.ts';
import type { Migration } from './infrastructure/migrations/migration.ts';
import { MIGRATIONS, runMigrations } from './infrastructure/migrations/runner.ts';
import { fileKitStore } from './infrastructure/backup/recovery-kit.ts';
import { MongoAuthRepo } from './infrastructure/mongo-auth-repo.ts';
import { createMongoClient, isAuthError } from './infrastructure/mongo.ts';
import { argon2Hasher, jwtIssuer } from './infrastructure/secrets.ts';

export const SERVICE_VERSION = '0.1.0';
const DAY_MS = 86_400_000;

export interface StoreNode {
  server: FastifyInstance;
  /** Resolves when migrations are applied; rejects with a fatal AppError (startup must stop). */
  ready: Promise<void>;
  /** Takes a backup now (scheduled backups call this too). Never throws; see health.backup. */
  backupNow: () => Promise<void>;
  close: () => Promise<void>;
}

export interface StoreNodeOptions {
  retryMs?: number;
  logStream?: Writable;
  /** Defaults to the shipped migrations; tests inject extra ones. */
  migrations?: readonly Migration[];
  /** Folder whose drive is checked for free space (the data root). */
  dataRoot: string;
  /** Backup key (32 bytes). Required: FND-004 and OPS-003 never run without one. */
  backupKey: Buffer;
  /** How often to check whether a scheduled backup is due (default 10 minutes). */
  backupCheckMs?: number;
  /** A backup is due when the newest is older than this (default 24 h: RPO ≤ 24 h). */
  backupMaxAgeMs?: number;
  minFreeMb?: number;
}

/**
 * Starts the Store Node: listen first (so health can report maintenance), then migrate as the
 * migration user (after a verified backup if the database already holds data, FND-004), then
 * serve as the least-privilege app user and back up on schedule as the read-only backup user.
 * While MongoDB is unreachable it stays up in maintenance (HEALTH_DB_DOWN) and retries; it never
 * crash-loops. A full data drive is a safe-stop (DISK_LOW).
 */
export async function startStoreNode(
  config: StoreNodeConfig,
  opts: StoreNodeOptions,
): Promise<StoreNode> {
  const { mongo } = config;
  const minFreeMb = opts.minFreeMb ?? DISK_LOW_MB;
  const maxAgeMs = opts.backupMaxAgeMs ?? DAY_MS;
  const app = createMongoClient({ port: mongo.port, credentials: mongo.app });
  const backupClient = createMongoClient({ port: mongo.port, credentials: mongo.backup });
  const state: {
    ready: boolean;
    code: StoreHealth['code'];
    schemaVersion: string | null;
    audit: StoreHealth['audit'];
  } = {
    ready: false,
    code: ERROR_CODES.HEALTH_STARTING,
    schemaVersion: null,
    audit: 'unchecked',
  };
  const auth = new AuthService({
    repo: new MongoAuthRepo(app, app.db(mongo.dbName)),
    hasher: argon2Hasher,
    tokens: jwtIssuer(config.authSecret),
    kit: fileKitStore(dataPaths(opts.dataRoot).recoveryKit, opts.backupKey),
    storeId: config.storeId,
  });
  const newest = listBackups(config.backup.directory, opts.backupKey)[0];
  const backup: { lastAt: string | null; failed: ErrorCode | null; running: boolean } = {
    lastAt: newest?.manifest.createdAt ?? null,
    failed: null,
    running: false,
  };
  const life = { closed: false }; // an object, so close() is visible inside the retry loop
  let timer: NodeJS.Timeout | undefined;

  const backupHealth = (): StoreHealth['backup'] => {
    if (backup.failed !== null)
      return { status: 'failed', lastAt: backup.lastAt, code: backup.failed };
    if (backup.lastAt === null) return { status: 'never', lastAt: null, code: null };
    const stale = Date.now() - Date.parse(backup.lastAt) > maxAgeMs + 2 * 3_600_000;
    return { status: stale ? 'stale' : 'ok', lastAt: backup.lastAt, code: null };
  };

  const getHealth = async (): Promise<StoreHealth> => {
    let free: number;
    try {
      free = freeMb(opts.dataRoot);
    } catch {
      free = 0; // unreadable drive: treat as full, fail safe
    }
    const disk: StoreHealth['disk'] = { status: free < minFreeMb ? 'low' : 'ok', freeMb: free };
    const base = {
      disk,
      backup: backupHealth(),
      audit: state.audit,
      schemaVersion: state.schemaVersion,
      serviceVersion: SERVICE_VERSION,
    };
    const maintenance = (
      code: NonNullable<StoreHealth['code']>,
      db: 'up' | 'down',
    ): StoreHealth => ({
      status: 'maintenance',
      code,
      db,
      ...base,
    });
    if (!state.ready) return maintenance(state.code ?? ERROR_CODES.HEALTH_STARTING, 'down');
    try {
      await app.db(mongo.dbName).command({ ping: 1 }, { timeoutMS: 1500 });
    } catch {
      return maintenance(ERROR_CODES.HEALTH_DB_DOWN, 'down');
    }
    if (disk.status === 'low') return maintenance(ERROR_CODES.DISK_LOW, 'up');
    return { status: 'ok', code: null, db: 'up', ...base };
  };

  const server = buildServer({
    port: config.port,
    tokenSha256: config.tokenSha256,
    getHealth,
    auth,
    ops: opHandlers(
      new StoreDb(app, app.db(mongo.dbName), config.storeId, new FieldCipher(opts.backupKey)),
      auth,
    ),
    unavailable: () => {
      if (!state.ready) return ERROR_CODES.HEALTH_STARTING;
      try {
        return freeMb(opts.dataRoot) < minFreeMb ? ERROR_CODES.DISK_LOW : null;
      } catch {
        return ERROR_CODES.DISK_LOW;
      }
    },
    ...(opts.logStream === undefined ? {} : { logStream: opts.logStream }),
  });
  try {
    await server.listen({ host: '127.0.0.1', port: config.port });
  } catch (e) {
    await app.close();
    await backupClient.close();
    const code = (e as { code?: string }).code;
    if (code === 'EADDRINUSE' || code === 'EACCES') {
      throw new AppError(
        ERROR_CODES.STORE_NODE_PORT_IN_USE,
        `Port ${String(config.port)} cannot be used (${code}): another Store Node may be running, ` +
          'or Windows reserves the port. Choose another with provisioning --store-node-port.',
      );
    }
    throw e;
  }

  const takeBackup = async () => {
    const r = await createBackup({
      client: backupClient,
      dbName: mongo.dbName,
      directory: config.backup.directory,
      key: opts.backupKey,
      appVersion: SERVICE_VERSION,
      minFreeMb,
    });
    backup.lastAt = r.manifest.createdAt;
    backup.failed = null;
    server.log.info(
      { backup: r.manifest.archive, collections: r.manifest.collections },
      'backup ok',
    );
    return r;
  };

  const backupNow = async (): Promise<void> => {
    if (backup.running) return;
    backup.running = true;
    try {
      await takeBackup();
      pruneBackups(config.backup.directory, opts.backupKey);
    } catch (e) {
      // Loud (health, log) but never fatal: sales continue (11-SECURITY §11.1).
      backup.failed = isAppError(e) ? e.code : ERROR_CODES.BACKUP_DESTINATION_UNAVAILABLE;
      server.log.error({ code: backup.failed }, 'backup failed');
    } finally {
      backup.running = false;
    }
  };

  const migrateOnce = async (): Promise<void> => {
    const migrator = createMongoClient({ port: mongo.port, credentials: mongo.migrator });
    try {
      await migrator.connect();
      const result = await runMigrations(
        migrator.db(mongo.dbName),
        opts.migrations ?? MIGRATIONS,
        () => new Date(),
        async (pending) => {
          // FND-004: a verified backup before changing a database that holds data. A failure
          // here is fatal for startup: never migrate without a way back.
          const r = await takeBackup();
          server.log.info(
            { backup: r.manifest.archive, pending: pending.map((m) => m.id) },
            'pre-migration backup ok',
          );
        },
      );
      state.schemaVersion = result.schemaVersion;
    } finally {
      await migrator.close();
    }
    await app.connect();
  };

  const ready = (async () => {
    while (!life.closed) {
      try {
        await migrateOnce();
        await new MongoAuthRepo(app, app.db(mongo.dbName)).syncSystemRoles(
          config.storeId,
          new Date().toISOString(),
        );
        const chain = await auth.verifyAuditInternal();
        state.audit = chain.ok ? 'ok' : 'broken';
        if (!chain.ok) {
          server.log.error(
            { firstBadSeq: chain.firstBadSeq, count: chain.count },
            'audit chain broken',
          );
        }
        state.ready = true;
        state.code = null;
        break;
      } catch (e) {
        if (isAppError(e)) throw e; // e.g. MIGRATION_CHECKSUM_MISMATCH: no startup
        if (isAuthError(e)) {
          throw new AppError(
            ERROR_CODES.CONFIG_INVALID,
            'MongoDB rejected the Store Node credentials. Re-run provisioning.',
          );
        }
        state.code = ERROR_CODES.HEALTH_DB_DOWN;
        await sleep(opts.retryMs ?? 2000);
      }
    }
    if (life.closed) return;
    // OPS-003: scheduled backups. Due when the newest backup is older than maxAgeMs.
    const check = () => {
      const due = backup.lastAt === null || Date.now() - Date.parse(backup.lastAt) >= maxAgeMs;
      if (due || backup.failed !== null) void backupNow();
    };
    check();
    timer = setInterval(check, opts.backupCheckMs ?? 10 * 60_000);
    timer.unref();
  })();

  const close = async () => {
    life.closed = true;
    if (timer !== undefined) clearInterval(timer);
    await server.close();
    await app.close();
    await backupClient.close();
  };
  return { server, ready, backupNow, close };
}
