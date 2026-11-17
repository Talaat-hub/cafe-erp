// Passphrase-encrypted recovery kit (11-SECURITY §11.2, CR-002 item 3 as amended by CR-004).
// The kit never holds a raw secret: each entry is AES-256-GCM under a key derived from the
// recovery passphrase with Argon2id. The passphrase is never stored on the machine.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';
import { argon2id } from '@noble/hashes/argon2.js';
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import type { RecoveryKitStore } from '../../application/ports.ts';
import { z } from 'zod';
import { ERROR_CODES } from '@cafe-erp/contracts/errors';
import { AppError } from '../../application/errors.ts';
import { KEY_BYTES } from './archive.ts';

export const KIT_FORMAT = 'cafe-erp-recovery-kit';
export const KIT_FORMAT_VERSION = 2;
export const PASSPHRASE_MIN_LENGTH = 12;
const PASSPHRASE_MAX_LENGTH = 1024;
/** OWASP's stronger Argon2id profile: 64 MiB, 3 passes. The kit is opened rarely. */
export const KIT_KDF = { name: 'argon2id', memoryKiB: 65_536, passes: 3, parallelism: 1 } as const;

const b64 = z.base64().min(1);
const Sealed = z.strictObject({ iv: b64, ciphertext: b64, tag: b64 });
export type Sealed = z.infer<typeof Sealed>;

export const RecoveryKit = z.strictObject({
  format: z.literal(KIT_FORMAT),
  formatVersion: z.literal(KIT_FORMAT_VERSION),
  createdAt: z.iso.datetime(),
  kdf: z.strictObject({
    name: z.literal(KIT_KDF.name),
    memoryKiB: z.int().min(19_456).max(1_048_576),
    passes: z.int().min(2).max(10),
    parallelism: z.int().min(1).max(16),
    salt: b64,
  }),
  backupKey: Sealed,
  /** Break-glass owner recovery code, added at owner setup (CR-004). */
  ownerRecoveryCode: Sealed.optional(),
  instructions: z.array(z.string()),
});
export type RecoveryKit = z.infer<typeof RecoveryKit>;

export function assertPassphraseStrength(passphrase: string): void {
  const n = passphrase.normalize('NFC').length;
  if (n < PASSPHRASE_MIN_LENGTH || n > PASSPHRASE_MAX_LENGTH) {
    throw new AppError(
      ERROR_CODES.RECOVERY_PASSPHRASE_TOO_SHORT,
      `The recovery passphrase must be at least ${String(PASSPHRASE_MIN_LENGTH)} characters.`,
    );
  }
}

/** @noble/hashes, not node:crypto: Electron's Node (BoringSSL) has no Argon2 (ADR-027). */
export function deriveKey(passphrase: string, kdf: RecoveryKit['kdf']): Buffer {
  const key = argon2id(
    Buffer.from(passphrase.normalize('NFC'), 'utf8'),
    Buffer.from(kdf.salt, 'base64'),
    { m: kdf.memoryKiB, t: kdf.passes, p: kdf.parallelism, dkLen: 32 },
  );
  return Buffer.from(key.buffer, key.byteOffset, key.byteLength);
}

/** The entry name is authenticated (AAD), so entries cannot be swapped inside a kit. */
export function seal(key: Buffer, entry: string, plaintext: Buffer): Sealed {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  c.setAAD(Buffer.from(`${KIT_FORMAT}:v${String(KIT_FORMAT_VERSION)}:${entry}`));
  const ciphertext = Buffer.concat([c.update(plaintext), c.final()]);
  return {
    iv: iv.toString('base64'),
    ciphertext: ciphertext.toString('base64'),
    tag: c.getAuthTag().toString('base64'),
  };
}

export function unseal(key: Buffer, entry: string, s: Sealed): Buffer {
  try {
    const d = createDecipheriv('aes-256-gcm', key, Buffer.from(s.iv, 'base64'));
    d.setAAD(Buffer.from(`${KIT_FORMAT}:v${String(KIT_FORMAT_VERSION)}:${entry}`));
    d.setAuthTag(Buffer.from(s.tag, 'base64'));
    return Buffer.concat([d.update(Buffer.from(s.ciphertext, 'base64')), d.final()]);
  } catch {
    throw new AppError(
      ERROR_CODES.RECOVERY_PASSPHRASE_WRONG,
      'The recovery passphrase is wrong, or the recovery kit was changed. Nothing was written.',
    );
  }
}

/** Builds a kit for `backupKey`; nothing in it is readable without the passphrase. */
export function createRecoveryKit(backupKey: Buffer, passphrase: string, now = new Date()) {
  assertPassphraseStrength(passphrase);
  const kdf = { ...KIT_KDF, salt: randomBytes(16).toString('base64') };
  const kit: RecoveryKit = {
    format: KIT_FORMAT,
    formatVersion: KIT_FORMAT_VERSION,
    createdAt: now.toISOString(),
    kdf,
    backupKey: seal(deriveKey(passphrase, kdf), 'backupKey', backupKey),
    instructions: [
      'Copy this file to a USB drive and keep it away from this computer, then delete it here.',
      'It is encrypted with the recovery passphrase chosen at setup. Keep that passphrase apart from this file (for example in a sealed envelope); it is not stored on the computer.',
      'Without this file and its passphrase, Cafe ERP backups cannot be restored on another computer.',
      'Restore: npm run restore -- --manifest <backup>.manifest.json --recovery-kit <this file> (it asks for the passphrase).',
    ],
  };
  return kit;
}

/** Parses a kit file; a missing, unreadable or foreign file is a typed error. */
export function readRecoveryKit(path: string): RecoveryKit {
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
    throw new AppError(
      ERROR_CODES.BACKUP_KEY_INVALID,
      `Not a Cafe ERP recovery kit (format version ${String(KIT_FORMAT_VERSION)}): ${path}`,
    );
  }
  return parsed.data;
}

/** The kit's derived key; callers unseal entries with it. Wrong passphrases fail at unseal. */
export function kitKey(kit: RecoveryKit, passphrase: string): Buffer {
  return deriveKey(passphrase, kit.kdf);
}

/** Opens the backup key; a wrong passphrase is RECOVERY_PASSPHRASE_WRONG and nothing is written. */
export function openBackupKey(kit: RecoveryKit, passphrase: string): Buffer {
  const key = unseal(kitKey(kit, passphrase), 'backupKey', kit.backupKey);
  if (key.length !== KEY_BYTES) {
    throw new AppError(
      ERROR_CODES.BACKUP_KEY_INVALID,
      'The recovery kit holds no valid backup key.',
    );
  }
  return key;
}

/** Opens the owner recovery code; null when the kit has none (made before owner setup). */
export function openOwnerRecoveryCode(kit: RecoveryKit, passphrase: string): string | null {
  if (kit.ownerRecoveryCode === undefined) return null;
  return unseal(kitKey(kit, passphrase), 'ownerRecoveryCode', kit.ownerRecoveryCode).toString();
}

function writeKit(path: string, text: string): void {
  writeFileSync(`${path}.tmp`, text, { encoding: 'utf8', mode: 0o600 });
  renameSync(`${path}.tmp`, path);
}

/**
 * The machine's kit file as the owner-setup port (CR-004). The passphrase must open the kit's
 * backup key and that key must be `machineKey`, which proves it is the passphrase chosen at
 * install; otherwise RECOVERY_PASSPHRASE_WRONG and the file is untouched.
 */
export function fileKitStore(path: string, machineKey: Buffer): RecoveryKitStore {
  return {
    // A throw inside the executor becomes a rejection: nothing has been written at that point.
    addOwnerCode: (passphrase, code) =>
      new Promise((resolve) => {
        // The kit may already be off the machine (owner recovery later on): then a new kit is
        // sealed under the passphrase given now, holding this machine's backup key and the code.
        if (!existsSync(path)) {
          const fresh = createRecoveryKit(machineKey, passphrase);
          const key = kitKey(fresh, passphrase);
          const ours = seal(key, 'ownerRecoveryCode', Buffer.from(code));
          writeKit(path, `${JSON.stringify({ ...fresh, ownerRecoveryCode: ours }, null, 2)}\n`);
          resolve(() => {
            if (readRecoveryKit(path).ownerRecoveryCode?.ciphertext === ours.ciphertext) {
              rmSync(path, { force: true });
            }
          });
          return;
        }
        const kit = readRecoveryKit(path);
        const before = readFileSync(path, 'utf8');
        const key = kitKey(kit, passphrase);
        if (!unseal(key, 'backupKey', kit.backupKey).equals(machineKey)) {
          throw new AppError(
            ERROR_CODES.RECOVERY_PASSPHRASE_WRONG,
            'This recovery kit belongs to another installation.',
          );
        }
        const ours = seal(key, 'ownerRecoveryCode', Buffer.from(code));
        const next: RecoveryKit = { ...kit, ownerRecoveryCode: ours };
        writeKit(path, `${JSON.stringify(next, null, 2)}\n`);
        // Undo only while the kit still holds our code: a parallel setup that won keeps its own.
        resolve(() => {
          if (readRecoveryKit(path).ownerRecoveryCode?.ciphertext === ours.ciphertext) {
            writeKit(path, before);
          }
        });
      }),
  };
}
