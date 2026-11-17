// Provisioning CLI: `npm run provision -- [--mongo-port N] [--store-node-port N]`.
// Uses the official MongoDB already installed on this machine; never installs it (ADR-019).
import { join } from 'node:path';
import { parseArgs } from 'node:util';
import { ERROR_CODES } from '@cafe-erp/contracts/errors';
import { AppError } from './application/errors.ts';
import { dataPaths, resolveDataRoot } from './infrastructure/config.ts';
import { findMongod } from './infrastructure/mongo-prerequisite.ts';
import { provision, stopForUpgrade, unprovision } from './infrastructure/provisioning.ts';
import { exitCodeFor, mirrorReportTo, recoveryPassphrase, report } from './cli.ts';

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
    options: {
      'mongo-port': { type: 'string' },
      'store-node-port': { type: 'string' },
      // Installer only (elevated): Windows service + SYSTEM task, see CR-002.
      service: { type: 'boolean' },
      'store-node-command': { type: 'string' },
      // Uninstaller only. Data stays unless --purge is given explicitly.
      uninstall: { type: 'boolean' },
      // Uninstaller during an upgrade/re-install: stop the Store Node, keep everything else.
      upgrade: { type: 'boolean' },
      purge: { type: 'boolean' },
      // Installer pre-check: MONGO_PREREQUISITE_MISSING (exit 78) or exit 0, changes nothing.
      check: { type: 'boolean' },
      // Setup passes a file in its own temp folder: readable even if the data folder never appears.
      log: { type: 'string' },
    },
    strict: true,
  });
  const root = resolveDataRoot();
  const extra = values.log === undefined ? [] : [values.log];
  mirrorReportTo(join(dataPaths(root).logs, 'provision.log'), ...extra);
  if (values.uninstall === true && values.upgrade === true) {
    stopForUpgrade(root);
    report('info', { message: 'Store Node stopped for upgrade; data and services kept', root });
    return;
  }
  if (values.uninstall === true) {
    unprovision({ root, purge: values.purge === true });
    report('info', {
      message: values.purge === true ? 'Removed, data deleted' : 'Removed, data kept',
      root,
    });
    return;
  }
  const mongoPort = port(values['mongo-port'], '--mongo-port');
  const storeNodePort = port(values['store-node-port'], '--store-node-port');
  const mongod = findMongod();
  report('info', { message: `Using MongoDB ${mongod.version} at ${mongod.path}` });
  if (values.check === true) return;
  const command = values['store-node-command'];
  const result = await provision({
    root,
    mongod,
    ...(mongoPort === undefined ? {} : { mongoPort }),
    ...(storeNodePort === undefined ? {} : { storeNodePort }),
    ...(values.service === true ? { mode: 'service' as const } : {}),
    ...(command === undefined ? {} : { storeNodeCommand: command }),
    recoveryPassphrase: () => recoveryPassphrase(true),
  });
  if (result.recoveryKit !== null) {
    report('info', {
      message:
        'IMPORTANT: copy the recovery kit to a USB drive, keep it away from this computer, then ' +
        'delete it here. Keep the recovery passphrase apart from it; without both, backups ' +
        'cannot be restored elsewhere.',
      recoveryKit: result.recoveryKit,
    });
  }
  // Paths and ports only; credentials stay in the ACL-restricted config files.
  report('info', { message: 'Provisioning complete', ...result });
}

main().catch((e: unknown) => {
  process.exitCode = exitCodeFor(e, ERROR_CODES.MONGO_PROVISIONING_FAILED);
});
