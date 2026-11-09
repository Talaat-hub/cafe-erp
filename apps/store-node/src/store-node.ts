// Store Node entry point: `npm run store-node`; installed builds run it as a SYSTEM task
// (resources/store-node/store-node.cmd, CR-002).
import { loadBackupKey } from './infrastructure/backup/archive.ts';
import {
  StoreNodeConfig,
  dataPaths,
  readConfig,
  resolveDataRoot,
} from './infrastructure/config.ts';
import { dailyLogStream } from './infrastructure/log-stream.ts';
import { findMongod } from './infrastructure/mongo-prerequisite.ts';
import { removePidFile, writePidFile } from './infrastructure/pid-file.ts';
import { exitCodeFor, report } from './cli.ts';
import { startStoreNode } from './runtime.ts';

async function main(): Promise<void> {
  findMongod(); // MONGO_PREREQUISITE_MISSING before anything else (ADR-019)
  const paths = dataPaths(resolveDataRoot());
  const config = readConfig(paths.storeNode, StoreNodeConfig);
  const backupKey = loadBackupKey(paths.backupKey);
  const node = await startStoreNode(config, {
    dataRoot: paths.root,
    backupKey,
    logStream: dailyLogStream(paths.logs),
  });
  writePidFile(paths.root);
  report('info', { message: `Store Node listening on 127.0.0.1:${String(config.port)}` });
  const stop = () => {
    removePidFile(paths.root);
    void node.close().then(() => process.exit(0));
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  try {
    await node.ready;
    report('info', { message: 'Store Node ready' });
  } catch (e) {
    removePidFile(paths.root);
    await node.close();
    throw e;
  }
}

main().catch((e: unknown) => {
  process.exitCode = exitCodeFor(e);
});
