import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import {
  KIT_KDF,
  RecoveryKit,
  createRecoveryKit,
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
