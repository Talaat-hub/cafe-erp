// Store Node entry point: `npm run store-node` (Slice 1.3 wraps it in a Windows service).
import {
  StoreNodeConfig,
  dataPaths,
  readConfig,
  resolveDataRoot,
} from './infrastructure/config.ts';
import { findMongod } from './infrastructure/mongo-prerequisite.ts';
import { exitCodeFor, report } from './cli.ts';
import { startStoreNode } from './runtime.ts';

async function main(): Promise<void> {
  findMongod(); // MONGO_PREREQUISITE_MISSING before anything else (ADR-019)
  const config = readConfig(dataPaths(resolveDataRoot()).storeNode, StoreNodeConfig);
  const node = await startStoreNode(config, { logger: true });
  report('info', { message: `Store Node listening on 127.0.0.1:${String(config.port)}` });
  const stop = () => {
    void node.close().then(() => process.exit(0));
  };
  process.once('SIGINT', stop);
  process.once('SIGTERM', stop);
  try {
    await node.ready;
    report('info', { message: 'Store Node ready' });
  } catch (e) {
    await node.close();
    throw e;
  }
}

main().catch((e: unknown) => {
  process.exitCode = exitCodeFor(e);
});
