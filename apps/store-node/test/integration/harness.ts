import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { MongoClient } from 'mongodb';
import { StoreNodeClientConfig } from '@cafe-erp/contracts/store-node';
import {
  ProvisionConfig,
  StoreNodeConfig,
  dataPaths,
  readConfig,
  type Credentials,
} from '../../src/infrastructure/config.ts';
import { parseKey } from '../../src/infrastructure/backup/archive.ts';
import { createMongoClient } from '../../src/infrastructure/mongo.ts';
import type { StoreNodeOptions } from '../../src/runtime.ts';
import { findMongod } from '../../src/infrastructure/mongo-prerequisite.ts';
import {
  provision,
  stopMongod,
  type ProvisionResult,
} from '../../src/infrastructure/provisioning.ts';

/** Throws MONGO_PREREQUISITE_MISSING when MongoDB is not installed: the suite fails, never skips. */
export const mongod = findMongod();
/** Synthetic passphrase for throwaway test stores; never used for real data. */
export const TEST_PASSPHRASE = 'test-only recovery passphrase 1234';

/** Distinct free loopback ports: every listener stays open until all ports are known. */
export async function freePorts(n: number): Promise<number[]> {
  const servers = await Promise.all(
    Array.from(
      { length: n },
      () =>
        new Promise<ReturnType<typeof createServer>>((resolve, reject) => {
          const s = createServer();
          s.once('error', reject);
          s.listen(0, '127.0.0.1', () => {
            resolve(s);
          });
        }),
    ),
  );
  const ports = servers.map((s) => {
    const addr = s.address();
    if (addr === null || typeof addr !== 'object') throw new Error('no port');
    return addr.port;
  });
  await Promise.all(servers.map((s) => new Promise((r) => s.close(r))));
  return ports;
}

export interface TestStore {
  root: string;
  result: ProvisionResult;
  config: StoreNodeConfig;
  admin: Credentials;
  /** A root connection for test setup and assertions. */
  adminClient: () => Promise<MongoClient>;
  /** Runtime options for startStoreNode against this store. */
  nodeOptions: () => StoreNodeOptions;
  /** The per-install service token from client.json. */
  token: () => string;
  provisionAgain: () => Promise<ProvisionResult>;
  stop: () => Promise<void>;
  cleanup: () => Promise<void>;
}

/** Provisions a throwaway Cafe ERP data root and mongod on free ports. */
export async function provisionTestStore(): Promise<TestStore> {
  // Provisioning refuses a data root it did not create, so use a fresh child of a temp folder.
  const parent = mkdtempSync(join(tmpdir(), 'cafe-int-'));
  const root = join(parent, 'CafeERP');
  const [mongoPort = 0, storeNodePort = 0] = await freePorts(2);
  const run = () =>
    provision({
      root,
      mongod,
      mongoPort,
      storeNodePort,
      recoveryPassphrase: () => Promise.resolve(TEST_PASSPHRASE),
    });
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
    token: () => StoreNodeClientConfig.parse(JSON.parse(readFileSync(paths.client, 'utf8'))).token,
    nodeOptions: () => ({
      dataRoot: root,
      backupKey: parseKey(readFileSync(paths.backupKey, 'utf8')),
    }),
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
      rmSync(parent, { recursive: true, force: true, maxRetries: 20, retryDelay: 500 });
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
