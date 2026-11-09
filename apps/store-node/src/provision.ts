// Provisioning CLI: `npm run provision -- [--mongo-port N] [--store-node-port N]`.
// Uses the official MongoDB already installed on this machine; never installs it (ADR-019).
import { parseArgs } from 'node:util';
import { ERROR_CODES } from '@cafe-erp/contracts/errors';
import { AppError } from './application/errors.ts';
import { resolveDataRoot } from './infrastructure/config.ts';
import { findMongod } from './infrastructure/mongo-prerequisite.ts';
import { provision } from './infrastructure/provisioning.ts';
import { exitCodeFor, report } from './cli.ts';

function port(value: string | undefined, name: string): number | undefined {
  if (value === undefined) return undefined;
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1024 || n > 65535) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      `${name} must be an integer from 1024 to 65535.`,
    );
  }
  return n;
}

async function main(): Promise<void> {
  const { values } = parseArgs({
    options: { 'mongo-port': { type: 'string' }, 'store-node-port': { type: 'string' } },
    strict: true,
  });
  const mongoPort = port(values['mongo-port'], '--mongo-port');
  const storeNodePort = port(values['store-node-port'], '--store-node-port');
  const mongod = findMongod();
  report('info', { message: `Using MongoDB ${mongod.version} at ${mongod.path}` });
  const result = await provision({
    root: resolveDataRoot(),
    mongod,
    ...(mongoPort === undefined ? {} : { mongoPort }),
    ...(storeNodePort === undefined ? {} : { storeNodePort }),
  });
  // Paths and ports only; credentials stay in the ACL-restricted config files.
  report('info', { message: 'Provisioning complete', ...result });
}

main().catch((e: unknown) => {
  process.exitCode = exitCodeFor(e, ERROR_CODES.MONGO_PROVISIONING_FAILED);
});
