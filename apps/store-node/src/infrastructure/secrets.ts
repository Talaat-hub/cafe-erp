import { randomBytes, timingSafeEqual } from 'node:crypto';
import { argon2idAsync } from '@noble/hashes/argon2.js';
import { jwtVerify, SignJWT, errors as joseErrors } from 'jose';
import { ERROR_CODES } from '@cafe-erp/contracts/errors';
import { AppError } from '../application/errors.ts';
import type { AccessClaims, SecretHasher, TokenIssuer } from '../application/ports.ts';

/*
 * Argon2id from @noble/hashes (pure JS; Electron's Node has no Argon2 in node:crypto, ADR-027).
 * The async form yields to the event loop. Parameters: OWASP 2023 minimum for Argon2id: 19 MiB
 * memory, 2 passes, 1 lane (11-SECURITY §6 "tuned parameters").
 * Stored as a PHC string: $argon2id$v=19$m=19456,t=2,p=1$<salt>$<hash> (base64, no padding).
 */
export const ARGON2_PARAMS = { memory: 19_456, passes: 2, parallelism: 1, tagLength: 32 } as const;

async function argon2id(
  secret: string,
  nonce: Buffer,
  p: { memory: number; passes: number; parallelism: number; tagLength: number },
): Promise<Buffer> {
  const out = await argon2idAsync(Buffer.from(secret, 'utf8'), nonce, {
    m: p.memory,
    t: p.passes,
    p: p.parallelism,
    dkLen: p.tagLength,
  });
  return Buffer.from(out.buffer, out.byteOffset, out.byteLength);
}

const b64 = (b: Buffer) => b.toString('base64').replace(/=+$/, '');

export const argon2Hasher: SecretHasher = {
  async hash(secret) {
    const salt = randomBytes(16);
    const tag = await argon2id(secret, salt, ARGON2_PARAMS);
    const { memory: m, passes: t, parallelism: p } = ARGON2_PARAMS;
    return `$argon2id$v=19$m=${String(m)},t=${String(t)},p=${String(p)}$${b64(salt)}$${b64(tag)}`;
  },
  async verify(secret, encoded) {
    const m =
      /^\$argon2id\$v=19\$m=(\d+),t=(\d+),p=(\d+)\$([A-Za-z0-9+/]+)\$([A-Za-z0-9+/]+)$/.exec(
        encoded,
      );
    if (m === null) return false;
    const [, mem, passes, lanes, salt, hash] = m;
    const expected = Buffer.from(hash ?? '', 'base64');
    const tag = await argon2id(secret, Buffer.from(salt ?? '', 'base64'), {
      memory: Number(mem),
      passes: Number(passes),
      parallelism: Number(lanes),
      tagLength: expected.length,
    });
    return tag.length === expected.length && timingSafeEqual(tag, expected);
  },
  async verifyDummy(secret) {
    await argon2id(secret, Buffer.alloc(16), ARGON2_PARAMS);
  },
};

/** Short-lived access token (11-SECURITY §6: 15 minutes, signed, issuer and audience checked). */
export const ACCESS_TTL_SECONDS = 15 * 60;
const ISSUER = 'cafe-erp-store-node';
const AUDIENCE = 'cafe-erp-desktop';

export function jwtIssuer(secretB64Url: string, now: () => Date = () => new Date()): TokenIssuer {
  const key = Buffer.from(secretB64Url, 'base64url');
  if (key.length < 32) throw new Error('auth secret must be at least 32 bytes');
  return {
    async sign(c: AccessClaims) {
      const iat = Math.floor(now().getTime() / 1000);
      const exp = iat + ACCESS_TTL_SECONDS;
      const token = await new SignJWT({ sid: c.sid, amr: c.amr })
        .setProtectedHeader({ alg: 'HS256', typ: 'JWT' })
        .setSubject(c.sub)
        .setIssuer(ISSUER)
        .setAudience(AUDIENCE)
        .setIssuedAt(iat)
        .setExpirationTime(exp)
        .sign(key);
      return { token, expiresAt: new Date(exp * 1000).toISOString() };
    },
    async verify(token: string) {
      try {
        const { payload } = await jwtVerify(token, key, {
          algorithms: ['HS256'],
          issuer: ISSUER,
          audience: AUDIENCE,
          currentDate: now(),
        });
        const { sub, sid, amr } = payload;
        if (
          typeof sub !== 'string' ||
          typeof sid !== 'string' ||
          (amr !== 'password' && amr !== 'pin')
        ) {
          throw new AppError(ERROR_CODES.AUTH_REQUIRED, 'Sign in first.');
        }
        return { sub, sid, amr };
      } catch (e) {
        if (e instanceof AppError) throw e;
        if (e instanceof joseErrors.JWTExpired) {
          throw new AppError(ERROR_CODES.AUTH_SESSION_EXPIRED, 'Session expired.');
        }
        throw new AppError(ERROR_CODES.AUTH_REQUIRED, 'Sign in first.');
      }
    },
  };
}
