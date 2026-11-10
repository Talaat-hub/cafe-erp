// `npm run recovery-kit -- --recovery-kit <kit.json>` prints the owner recovery code sealed in a
// recovery kit (CR-004), after asking for the recovery passphrase. Use it on any computer when the
// code written down at owner setup is lost. It reads the kit only; it writes nothing.
import { parseArgs } from 'node:util';
import { ERROR_CODES } from '@cafe-erp/contracts/errors';
import { AppError } from './application/errors.ts';
import { openOwnerRecoveryCode, readRecoveryKit } from './infrastructure/backup/recovery-kit.ts';
import { exitCodeFor, recoveryPassphrase, report } from './cli.ts';

async function main(): Promise<void> {
  const { values } = parseArgs({ options: { 'recovery-kit': { type: 'string' } }, strict: true });
  const path = values['recovery-kit'];
  if (path === undefined) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      'Usage: npm run recovery-kit -- --recovery-kit <kit>.json',
    );
  }
  const code = openOwnerRecoveryCode(readRecoveryKit(path), await recoveryPassphrase(false));
  if (code === null) {
    throw new AppError(
      ERROR_CODES.BACKUP_KEY_INVALID,
      'This kit has no owner recovery code: it was saved before the owner account was created.',
    );
  }
  // The one place the code is printed: on the operator's own terminal, never in a log file.
  process.stdout.write(`Owner recovery code: ${code}\n`);
  report('info', { message: 'Owner recovery code shown' });
}

main().catch((e: unknown) => {
  process.exitCode = exitCodeFor(e);
});
