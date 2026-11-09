import { mkdtempSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { MongoClient } from 'mongodb';
import {
  ProvisionConfig,
  StoreNodeConfig,
  dataPaths,
  readConfig,
  type Credentials,
} from '../../src/infrastructure/config.ts';
import { createMongoClient } from '../../src/infrastructure/mongo.ts';
import { findMongod } from '../../src/infrastructure/mongo-prerequisite.ts';
import {
  provision,
  stopMongod,
  type ProvisionResult,
} from '../../src/infrastructure/provisioning.ts';

/** Throws MONGO_PREREQUISITE_MISSING when MongoDB is not installed: the suite fails, never skips. */
export const mongod = findMongod();

export function freePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const s = createServer();
    s.once('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const addr = s.address();
      s.close(() => {
        if (addr !== null && typeof addr === 'object') resolve(addr.port);
        else reject(new Error('no port'));
      });
    });
  });
}

export interface TestStore {
  root: string;
  result: ProvisionResult;
  config: StoreNodeConfig;
  admin: Credentials;
  /** A root connection for test setup and assertions. */
  adminClient: () => Promise<MongoClient>;
  provisionAgain: () => Promise<ProvisionResult>;
  stop: () => Promise<void>;
  cleanup: () => Promise<void>;
}

/** Provisions a throwaway Cafe ERP data root and mongod on free ports. */
export async function provisionTestStore(): Promise<TestStore> {
  const root = mkdtempSync(join(tmpdir(), 'cafe-int-'));
  const mongoPort = await freePort();
  const storeNodePort = await freePort();
  const run = () => provision({ root, mongod, mongoPort, storeNodePort });
  const result = await run();
  const paths = dataPaths(root);
  const config = readConfig(paths.storeNode, StoreNodeConfig);
  const { admin } = readConfig(paths.provision, ProvisionConfig);
  const clients: MongoClient[] = [];
  const store: TestStore = {
    root,
    result,
    config,
    admin,
    adminClient: async () => {
      const c = createMongoClient({ port: mongoPort, credentials: admin });
      await c.connect();
      clients.push(c);
      return c;
    },
    provisionAgain: run,
    stop: () => stopMongod(root, mongoPort),
    cleanup: async () => {
      await Promise.all(clients.map((c) => c.close()));
      await stopMongod(root, mongoPort).catch(() => undefined);
      rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 500 });
    },
  };
  return store;
}

let dbCounter = 0;
/** A fresh database name per test: integration tests never share state (13-TEST-STRATEGY §3). */
export function freshDbName(): string {
  dbCounter += 1;
  return `t${String(Date.now())}_${String(dbCounter)}`;
}
