import { argon2Sync, randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  KIT_KDF,
  RecoveryKit,
  createRecoveryKit,
  deriveKey,
  openBackupKey,
} from '../src/infrastructure/backup/recovery-kit.ts';

// CR-002 item 3 as amended by CR-004: Argon2id + AES-256-GCM, no raw key in the kit.
const PASSPHRASE = 'كلمة سر الاسترداد 2026';
const key = randomBytes(32);
const kit = createRecoveryKit(key, PASSPHRASE);
const text = JSON.stringify(kit);

describe('passphrase-encrypted recovery kit', () => {
  it('opens with the passphrase (Arabic, NFC-normalized)', () => {
    expect(openBackupKey(kit, PASSPHRASE)).toEqual(key);
    expect(openBackupKey(kit, PASSPHRASE.normalize('NFD'))).toEqual(key);
  });

  it('contains no raw key in any encoding', () => {
    for (const form of [key.toString('base64'), key.toString('base64url'), key.toString('hex')]) {
      expect(text).not.toContain(form);
    }
    expect(text).not.toContain(PASSPHRASE);
  });

  it('uses Argon2id with a random salt and a fresh IV per kit', () => {
    expect(RecoveryKit.parse(JSON.parse(text)).kdf).toMatchObject({ ...KIT_KDF });
    const again = createRecoveryKit(key, PASSPHRASE);
    expect(again.kdf.salt).not.toBe(kit.kdf.salt);
    expect(again.backupKey.ciphertext).not.toBe(kit.backupKey.ciphertext);
  });

  it('derives standard Argon2id (same bytes as OpenSSL in system Node; ADR-027)', () => {
    const kdf = {
      ...KIT_KDF,
      memoryKiB: 19_456,
      passes: 2,
      salt: randomBytes(16).toString('base64'),
    };
    const openssl = argon2Sync('argon2id', {
      message: Buffer.from(PASSPHRASE.normalize('NFC'), 'utf8'),
      nonce: Buffer.from(kdf.salt, 'base64'),
      memory: kdf.memoryKiB,
      passes: kdf.passes,
      parallelism: kdf.parallelism,
      tagLength: 32,
    });
    expect(deriveKey(PASSPHRASE, kdf)).toEqual(openssl);
  });

  it('a wrong passphrase fails with RECOVERY_PASSPHRASE_WRONG', () => {
    expect(() => openBackupKey(kit, 'wrong passphrase, long enough')).toThrow(
      expect.objectContaining({ code: 'RECOVERY_PASSPHRASE_WRONG' }),
    );
  });

  it('a changed kit fails the same way (authenticated encryption)', () => {
    const ct = Buffer.from(kit.backupKey.ciphertext, 'base64');
    ct[0] = (ct[0] ?? 0) ^ 1;
    const tampered = { ...kit, backupKey: { ...kit.backupKey, ciphertext: ct.toString('base64') } };
    expect(() => openBackupKey(tampered, PASSPHRASE)).toThrow(
      expect.objectContaining({ code: 'RECOVERY_PASSPHRASE_WRONG' }),
    );
  });

  it('refuses a passphrase shorter than 12 characters', () => {
    expect(() => createRecoveryKit(key, 'short pass')).toThrow(
      expect.objectContaining({ code: 'RECOVERY_PASSPHRASE_TOO_SHORT' }),
    );
  });
});
