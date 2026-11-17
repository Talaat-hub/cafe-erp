// `npm run backup` takes a verified, encrypted backup now (the Store Node also backs up nightly).
// `npm run backup -- --verify <file.manifest.json>` checks an existing backup without a database.
import { dirname, join } from 'node:path';
import { parseArgs } from 'node:util';
import { loadBackupKey, verifyArchive } from './infrastructure/backup/archive.ts';
import { createBackup } from './infrastructure/backup/backup.ts';
import { readManifest } from './infrastructure/backup/restore.ts';
import {
  StoreNodeConfig,
  dataPaths,
  readConfig,
  resolveDataRoot,
} from './infrastructure/config.ts';
import { createMongoClient } from './infrastructure/mongo.ts';
import { exitCodeFor, recoveryPassphrase, report } from './cli.ts';
import { SERVICE_VERSION } from './runtime.ts';
import { openBackupKey, readRecoveryKit } from './infrastructure/backup/recovery-kit.ts';

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { verify: { type: 'string' }, 'recovery-kit': { type: 'string' } },
    strict: true,
  });
  const paths = dataPaths(resolveDataRoot());
  const keyFromKit = values['recovery-kit'];
  const key =
    keyFromKit === undefined
      ? loadBackupKey(paths.backupKey)
      : openBackupKey(readRecoveryKit(keyFromKit), await recoveryPassphrase(false));

  const verify = values.verify;
  if (verify !== undefined) {
    const manifest = readManifest(verify);
    const counts = await verifyArchive(join(dirname(verify), manifest.archive), manifest, key);
    report('info', { message: 'Backup verified', archive: manifest.archive, counts });
    return;
  }

  const config = readConfig(paths.storeNode, StoreNodeConfig);
  const client = createMongoClient({ port: config.mongo.port, credentials: config.mongo.backup });
  try {
    const r = await createBackup({
      client,
      dbName: config.mongo.dbName,
      directory: config.backup.directory,
      key,
      appVersion: SERVICE_VERSION,
    });
    report('info', {
      message: 'Backup complete',
      manifest: r.manifestPath,
      collections: r.manifest.collections,
      sizeBytes: r.manifest.sizeBytes,
    });
  } finally {
    await client.close();
  }
}

main().catch((e: unknown) => {
  process.exitCode = exitCodeFor(e);
});
