import { createCipheriv, createDecipheriv, createHmac, hkdfSync, randomBytes } from 'node:crypto';

/*
 * Field encryption for personal data at rest (Principal item A). MongoDB Community does not
 * encrypt its files, so the Store Node encrypts sensitive fields itself: AES-256-GCM with a key
 * derived (HKDF-SHA256) from this store's backup key. That key is already sealed in the recovery
 * kit, so a restore on another PC can still read the data, and no new secret has to be kept.
 * A keyed HMAC "blind index" lets exact lookups (e.g. by phone) work without decrypting.
 * Verified under Electron's BoringSSL (HKDF, AES-GCM, HMAC), unlike Argon2 (ADR-027).
 */
const PREFIX = 'enc:v1:';

export class FieldCipher {
  private readonly key: Buffer;
  private readonly indexKey: Buffer;

  constructor(backupKey: Buffer) {
    const derive = (info: string) =>
      Buffer.from(hkdfSync('sha256', backupKey, Buffer.from('cafe-erp'), Buffer.from(info), 32));
    this.key = derive('field-encryption-v1');
    this.indexKey = derive('field-index-v1');
  }

  encrypt(plain: string): string {
    if (plain === '') return '';
    const iv = randomBytes(12);
    const c = createCipheriv('aes-256-gcm', this.key, iv);
    const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
    return PREFIX + Buffer.concat([iv, c.getAuthTag(), ct]).toString('base64');
  }

  decrypt(stored: string): string {
    if (!stored.startsWith(PREFIX)) return stored; // empty, or written before encryption
    const raw = Buffer.from(stored.slice(PREFIX.length), 'base64');
    const d = createDecipheriv('aes-256-gcm', this.key, raw.subarray(0, 12));
    d.setAuthTag(raw.subarray(12, 28));
    return Buffer.concat([d.update(raw.subarray(28)), d.final()]).toString('utf8');
  }

  /** Deterministic keyed index of a normalized value; '' for an empty one. */
  index(value: string): string {
    const v = value
      .normalize('NFC')
      .trim()
      .toLowerCase()
      .replace(/[\s()+-]/g, '');
    return v === '' ? '' : createHmac('sha256', this.indexKey).update(v).digest('hex').slice(0, 32);
  }
}
