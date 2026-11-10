// `npm run restore -- --manifest <file.manifest.json> --recovery-kit <kit.json>` (asks for the
// recovery passphrase, or reads CAFE_ERP_RECOVERY_PASSPHRASE when unattended)
// Restores a backup into this machine's (empty) store database (11-SECURITY §11.4). Run it after
// provisioning a new machine and before starting the Store Node; migrations then run forward.
import { createConnection } from 'node:net';
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { ERROR_CODES } from '@cafe-erp/contracts/errors';
import { AppError } from './application/errors.ts';
import { restoreBackup } from './infrastructure/backup/restore.ts';
import {
  ProvisionConfig,
  StoreNodeConfig,
  dataPaths,
  readConfig,
  resolveDataRoot,
} from './infrastructure/config.ts';
import { createMongoClient } from './infrastructure/mongo.ts';
import { openBackupKey, readRecoveryKit } from './infrastructure/backup/recovery-kit.ts';
import { exitCodeFor, recoveryPassphrase, report } from './cli.ts';

function portInUse(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const s = createConnection({ host: '127.0.0.1', port });
    s.once('connect', () => {
      s.destroy();
      resolve(true);
    });
    s.once('error', () => {
      resolve(false);
    });
  });
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { manifest: { type: 'string' }, 'recovery-kit': { type: 'string' } },
    strict: true,
  });
  const manifestPath = values.manifest;
  const kit = values['recovery-kit'];
  if (manifestPath === undefined || kit === undefined) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      'Usage: npm run restore -- --manifest <backup>.manifest.json --recovery-kit <kit>.json',
    );
  }
  // Before any database or file access: a wrong passphrase writes nothing (CR-004).
  const key = openBackupKey(readRecoveryKit(kit), await recoveryPassphrase(false));
  const paths = dataPaths(resolveDataRoot());
  const config = readConfig(paths.storeNode, StoreNodeConfig);
  if (await portInUse(config.port)) {
    throw new AppError(
      ERROR_CODES.STORE_NODE_RUNNING,
      'Stop the Store Node before restoring (Task Scheduler: CafeERP\\StoreNode, or close npm run store-node).',
    );
  }
  const { admin } = readConfig(paths.provision, ProvisionConfig);
  const client = createMongoClient({ port: config.mongo.port, credentials: admin });
  try {
    const r = await restoreBackup({
      client,
      dbName: config.mongo.dbName,
      manifestPath,
      key,
      workDir: join(paths.root, 'restore-work'),
    });
    report('info', {
      message: 'Restore complete; start the Store Node to apply any newer migrations',
      archive: r.manifest.archive,
      backupCreatedAt: r.manifest.createdAt,
      schemaVersion: r.manifest.schemaVersion,
      counts: r.counts,
      durationMs: r.durationMs,
    });
  } finally {
    await client.close();
  }
}

main().catch((e: unknown) => {
  process.exitCode = exitCodeFor(e);
});
