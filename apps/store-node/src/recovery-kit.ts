import { readFileSync } from 'node:fs';
import { z } from 'zod';
import { ERROR_CODES } from '@cafe-erp/contracts/errors';
import { AppError } from './application/errors.ts';
import { parseKey } from './infrastructure/backup/archive.ts';

const RecoveryKit = z.object({
  format: z.literal('cafe-erp-recovery-kit'),
  formatVersion: z.literal(1),
  backupKey: z.string().min(1),
});

/** Reads the backup key from a recovery kit file (11-SECURITY §11.2). */
export function readRecoveryKitKey(path: string): Buffer {
  let parsed;
  try {
    parsed = RecoveryKit.safeParse(JSON.parse(readFileSync(path, 'utf8')));
  } catch {
    throw new AppError(
      ERROR_CODES.BACKUP_KEY_INVALID,
      `Recovery kit is missing or unreadable: ${path}`,
    );
  }
  if (!parsed.success) {
    throw new AppError(ERROR_CODES.BACKUP_KEY_INVALID, `Not a Cafe ERP recovery kit: ${path}`);
  }
  return parseKey(parsed.data.backupKey);
}
