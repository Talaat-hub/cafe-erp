// Store Node entry point: `npm run store-node`; installed builds run it as a SYSTEM task
// (resources/store-node/store-node.cmd, CR-002).
import { createHash } from 'node:crypto';
import { PassThrough } from 'node:stream';
import { ERROR_CODES } from '@cafe-erp/contracts/errors';
import { buildServer } from './api/server.ts';
import { AppError } from './application/errors.ts';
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

/**
 * `--self-test`: builds the HTTP server with logging, serves one request and exits 0. Run by CI on
 * the built bundle, so a packaging fault (e.g. a browser build of a dependency) fails the build
 * instead of the café's first start.
 */
async function selfTest(): Promise<void> {
  const out = new PassThrough();
  let logged = '';
  out.on('data', (b: Buffer) => (logged += b.toString()));
  const server = buildServer({
    port: 4780,
    tokenSha256: createHash('sha256').update('self-test').digest('hex'),
    getHealth: () => Promise.reject(new Error('self-test')),
    logStream: out,
  });
  const res = await server.inject({
    method: 'GET',
    url: '/api/v1/health',
    headers: { host: '127.0.0.1:4780' },
  });
  await server.close();
  if (res.statusCode !== 401 || !logged.includes('"reqId"')) {
    throw new AppError(ERROR_CODES.INTERNAL_ERROR, 'Store Node self-test failed.');
  }
  report('info', { message: 'Store Node self-test passed' });
}

async function main(): Promise<void> {
  if (process.argv.includes('--self-test')) {
    await selfTest();
    return;
  }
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
