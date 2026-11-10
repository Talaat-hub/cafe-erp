import { appendFileSync } from 'node:fs';
import { ERROR_CODES } from '@cafe-erp/contracts/errors';
import { isAppError } from './application/errors.ts';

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
