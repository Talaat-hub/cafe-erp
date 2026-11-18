import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { FieldCipher } from '../src/infrastructure/field-crypto.ts';

describe('field encryption at rest (Principal item A)', () => {
  const key = randomBytes(32);
  const c = new FieldCipher(key);

  it('round-trips, never stores the plain value, and uses a fresh IV each time', () => {
    const a = c.encrypt('منى أحمد 0100 123 4567');
    expect(a.startsWith('enc:v1:')).toBe(true);
    expect(a).not.toContain('0100');
    expect(c.encrypt('منى أحمد 0100 123 4567')).not.toBe(a);
    expect(c.decrypt(a)).toBe('منى أحمد 0100 123 4567');
    expect(c.encrypt('')).toBe('');
  });

  it('another store key cannot read it; tampering is detected', () => {
    const a = c.encrypt('secret');
    expect(() => new FieldCipher(randomBytes(32)).decrypt(a)).toThrow();
    const raw = Buffer.from(a.slice(7), 'base64');
    raw[raw.length - 1] = (raw[raw.length - 1] ?? 0) ^ 1;
    expect(() => c.decrypt(`enc:v1:${raw.toString('base64')}`)).toThrow();
  });

  it('blind index: same normalized phone, same index; different key, different index', () => {
    expect(c.index('+20 100 123-4567')).toBe(c.index('201001234567'));
    expect(c.index('0100')).not.toBe(c.index('0101'));
    expect(new FieldCipher(randomBytes(32)).index('0100')).not.toBe(c.index('0100'));
    expect(c.index('')).toBe('');
  });

  it('the same backup key derives the same keys (restore on another PC)', () => {
    expect(new FieldCipher(Buffer.from(key)).decrypt(c.encrypt('x'))).toBe('x');
  });
});
