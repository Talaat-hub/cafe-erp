import { setTimeout as sleep } from 'node:timers/promises';
import type { FastifyInstance } from 'fastify';
import { ERROR_CODES } from '@cafe-erp/contracts/errors';
import type { StoreHealth } from '@cafe-erp/contracts/store-node';
import { buildServer } from './api/server.ts';
import type { StoreNodeConfig } from './infrastructure/config.ts';
import { runMigrations } from './infrastructure/migrations/runner.ts';
import { createMongoClient, isAuthError } from './infrastructure/mongo.ts';
import { AppError, isAppError } from './application/errors.ts';

export const SERVICE_VERSION = '0.1.0';

export interface StoreNode {
  server: FastifyInstance;
  /** Resolves when migrations are applied; rejects with a fatal AppError (startup must stop). */
  ready: Promise<void>;
  close: () => Promise<void>;
}

/**
 * Starts the Store Node: listen first (so health can report maintenance), then migrate as the
 * migration user, then serve as the least-privilege app user. While MongoDB is unreachable it
 * stays up in maintenance (HEALTH_DB_DOWN) and retries; it never crash-loops.
 */
export async function startStoreNode(
  config: StoreNodeConfig,
  opts: { retryMs?: number; logger?: boolean } = {},
): Promise<StoreNode> {
  const { mongo } = config;
  const app = createMongoClient({ port: mongo.port, credentials: mongo.app });
  const state: { ready: boolean; code: StoreHealth['code']; schemaVersion: string | null } = {
    ready: false,
    code: ERROR_CODES.HEALTH_STARTING,
    schemaVersion: null,
  };
  const life = { closed: false }; // an object, so close() is visible inside the retry loop

  const maintenance = (code: NonNullable<StoreHealth['code']>): StoreHealth => ({
    status: 'maintenance',
    code,
    db: 'down',
    schemaVersion: state.schemaVersion,
    serviceVersion: SERVICE_VERSION,
  });

  const getHealth = async (): Promise<StoreHealth> => {
    if (!state.ready) return maintenance(state.code ?? ERROR_CODES.HEALTH_STARTING);
    try {
      await app.db(mongo.dbName).command({ ping: 1 }, { timeoutMS: 1500 });
    } catch {
      return maintenance(ERROR_CODES.HEALTH_DB_DOWN);
    }
    return {
      status: 'ok',
      code: null,
      db: 'up',
      schemaVersion: state.schemaVersion,
      serviceVersion: SERVICE_VERSION,
    };
  };

  const server = buildServer({
    port: config.port,
    tokenSha256: config.tokenSha256,
    getHealth,
    logger: opts.logger ?? false,
  });
  try {
    await server.listen({ host: '127.0.0.1', port: config.port });
  } catch (e) {
    await app.close();
    if ((e as { code?: string }).code === 'EADDRINUSE') {
      throw new AppError(
        ERROR_CODES.STORE_NODE_PORT_IN_USE,
        `Port ${String(config.port)} is already in use; another Store Node may be running.`,
      );
    }
    throw e;
  }

  const migrateOnce = async (): Promise<void> => {
    const migrator = createMongoClient({ port: mongo.port, credentials: mongo.migrator });
    try {
      await migrator.connect();
      state.schemaVersion = (await runMigrations(migrator.db(mongo.dbName))).schemaVersion;
    } finally {
      await migrator.close();
    }
    await app.connect();
  };

  const ready = (async () => {
    while (!life.closed) {
      try {
        await migrateOnce();
        state.ready = true;
        state.code = null;
        return;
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
  })();

  const close = async () => {
    life.closed = true;
    await server.close();
    await app.close();
  };
  return { server, ready, close };
}
