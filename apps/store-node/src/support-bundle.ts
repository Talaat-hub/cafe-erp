// `npm run support-bundle [-- --out <folder>]` writes CafeERP-support-<time>.json for support.
// Local only: it is never uploaded (11-SECURITY §13.2).
import { writeFileSync } from 'node:fs';
import type { Db } from 'mongodb';
import { join, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { STORE_NODE_API, StoreHealth, StoreNodeClientConfig } from '@cafe-erp/contracts/store-node';
import { loadBackupKey } from './infrastructure/backup/archive.ts';
import { freeMb } from './infrastructure/backup/backup.ts';
import {
  StoreNodeConfig,
  dataPaths,
  readConfig,
  resolveDataRoot,
  tryReadConfig,
} from './infrastructure/config.ts';
import { createMongoClient } from './infrastructure/mongo.ts';
import { buildSupportBundle } from './infrastructure/support-bundle.ts';
import { exitCodeFor, report } from './cli.ts';
import { SERVICE_VERSION } from './runtime.ts';

async function health(clientPath: string): Promise<unknown> {
  const c = tryReadConfig(clientPath, StoreNodeClientConfig);
  if (c === null) return 'store service not set up';
  try {
    const res = await fetch(`http://127.0.0.1:${String(c.port)}${STORE_NODE_API.health}`, {
      headers: { authorization: `Bearer ${c.token}` },
      signal: AbortSignal.timeout(3000),
    });
    const parsed = StoreHealth.safeParse(await res.json());
    return parsed.success ? parsed.data : 'unexpected health response';
  } catch {
    return 'store service not responding';
  }
}

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { out: { type: 'string' } }, strict: true });
  const paths = dataPaths(resolveDataRoot());
  const config = readConfig(paths.storeNode, StoreNodeConfig);
  const client = createMongoClient({ port: config.mongo.port, credentials: config.mongo.backup });
  let db: Db | null;
  try {
    await client.connect();
    db = client.db(config.mongo.dbName);
  } catch {
    db = null; // the bundle is most useful exactly when the database is down
  }
  try {
    let free: number | null = null;
    try {
      free = freeMb(paths.root);
    } catch {
      free = null;
    }
    const bundle = await buildSupportBundle({
      appVersion: SERVICE_VERSION,
      db,
      health: await health(paths.client),
      logsDir: paths.logs,
      backupDir: config.backup.directory,
      backupKey: (() => {
        try {
          return loadBackupKey(paths.backupKey);
        } catch {
          return null;
        }
      })(),
      config: {
        storeNodePort: config.port,
        mongoPort: config.mongo.port,
        replicaSet: config.mongo.replicaSet,
        dbName: config.mongo.dbName,
        backupDirectory: config.backup.directory,
        dataRoot: paths.root,
      },
      freeMb: free,
    });
    const stamp = new Date()
      .toISOString()
      .replace(/[-:]/g, '')
      .replace(/\.\d{3}/, '');
    const file = join(resolve(values.out ?? '.'), `CafeERP-support-${stamp}.json`);
    writeFileSync(file, `${JSON.stringify(bundle, null, 2)}\n`);
    report('info', { message: 'Support bundle written', file });
  } finally {
    await client.close();
  }
}

main().catch((e: unknown) => {
  process.exitCode = exitCodeFor(e);
});
