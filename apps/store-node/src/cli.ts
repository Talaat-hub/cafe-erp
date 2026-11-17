import { appendFileSync } from 'node:fs';
import { ERROR_CODES } from '@cafe-erp/contracts/errors';
import { AppError, isAppError } from './application/errors.ts';

/** Exit code for a configuration problem a restart cannot fix (sysexits EX_CONFIG): no crash loop. */
export const EXIT_CONFIG = 78;

const mirror: { files: string[] } = { files: [] };

/** Also append report lines to these files (setup runs silently; support needs to see why it failed). */
export function mirrorReportTo(...files: string[]): void {
  mirror.files = files;
}

/** One JSON line per event on stderr; no stack traces, no secrets. */
export function report(level: 'info' | 'fatal', fields: Record<string, unknown>): void {
  const line = `${JSON.stringify({ level, time: new Date().toISOString(), ...fields })}\n`;
  process.stderr.write(line);
  for (const file of mirror.files) {
    try {
      appendFileSync(file, line);
    } catch {
      // the log folder may not exist yet (first run) or be gone (purge): stderr still has it
    }
  }
}

/** Maps a failure to a typed report and exit code. Unknown errors are reported without details. */
export function exitCodeFor(e: unknown, unknownCode: string = ERROR_CODES.INTERNAL_ERROR): number {
  if (isAppError(e)) {
    report('fatal', {
      code: e.code,
      message: e.message,
      ...(e.details ? { details: e.details } : {}),
    });
    return EXIT_CONFIG;
  }
  // Class name and system code only: an unknown error's message may contain secrets.
  const name = e instanceof Error ? e.name : typeof e;
  const sysCode = (e as { code?: unknown } | null)?.code;
  report('fatal', {
    code: unknownCode,
    message: 'Unexpected failure.',
    errorName: name,
    ...(typeof sysCode === 'string' ? { errorCode: sysCode } : {}),
  });
  return 1;
}

/** Silent setup and CI hand the passphrase over in the environment (never on the command line). */
export const PASSPHRASE_ENV = 'CAFE_ERP_RECOVERY_PASSPHRASE';

/** Reads a line from the terminal without echoing it. */
function promptHidden(question: string): Promise<string> {
  const input = process.stdin;
  return new Promise((resolve, reject) => {
    let value = '';
    const finish = (): void => {
      input.off('data', onData);
      input.setRawMode(false);
      input.pause();
      process.stderr.write('\n');
    };
    const onData = (chunk: string): void => {
      for (const ch of chunk) {
        if (ch === '\r' || ch === '\n') {
          finish();
          resolve(value);
          return;
        }
        if (ch === '\u0003') {
          finish();
          reject(new AppError(ERROR_CODES.RECOVERY_PASSPHRASE_REQUIRED, 'Cancelled.'));
          return;
        }
        value = ch === '\u007f' || ch === '\b' ? value.slice(0, -1) : value + ch;
      }
    };
    process.stderr.write(question);
    input.setEncoding('utf8');
    input.setRawMode(true);
    input.resume();
    input.on('data', onData);
  });
}

/**
 * The recovery passphrase: from `CAFE_ERP_RECOVERY_PASSPHRASE` (removed from this process once
 * read), else typed at a terminal without echo. `confirm` asks twice (first install).
 */
export async function recoveryPassphrase(confirm: boolean): Promise<string> {
  const fromEnv = process.env[PASSPHRASE_ENV];
  if (fromEnv !== undefined && fromEnv !== '') {
    Reflect.deleteProperty(process.env, PASSPHRASE_ENV);
    return fromEnv;
  }
  if (!process.stdin.isTTY) {
    throw new AppError(
      ERROR_CODES.RECOVERY_PASSPHRASE_REQUIRED,
      `The recovery passphrase is required: type it at a terminal, or set ${PASSPHRASE_ENV} for unattended setup.`,
    );
  }
  const first = await promptHidden('Recovery passphrase: ');
  if (confirm && (await promptHidden('Type it again: ')) !== first) {
    throw new AppError(ERROR_CODES.RECOVERY_PASSPHRASE_REQUIRED, 'The two passphrases differ.');
  }
  return first;
}
