import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import {
  appendFileSync,
  closeSync,
  createReadStream,
  createWriteStream,
  openSync,
  readFileSync,
  readSync,
  statSync,
} from 'node:fs';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { createGunzip, createGzip } from 'node:zlib';
import { BSON, type Document } from 'mongodb';
import { z } from 'zod';
import { ERROR_CODES } from '@cafe-erp/contracts/errors';
import { AppError } from '../../application/errors.ts';

/*
 * Encrypted backup archive (11-SECURITY §11.1, CR-002):
 *   MAGIC (6) | keyCheck (8) | IV (12) | AES-256-GCM( gzip( JSON lines ) ) | GCM tag (16)
 * JSON lines: one `{"collection", "options", "indexes"}` header per collection, followed by
 * `{"c": <collection>, "d": <canonical EJSON document>}` lines. Canonical EJSON keeps every BSON
 * type exact (Int32 vs Int64 vs Double), so a restore is byte-for-byte faithful.
 */
const MAGIC = Buffer.from('CEBK1\n', 'latin1');
const KEY_CHECK_LEN = 8;
const IV_LEN = 12;
const TAG_LEN = 16;
const HEADER_LEN = MAGIC.length + KEY_CHECK_LEN + IV_LEN;

export const KEY_BYTES = 32;

export const BackupManifest = z.strictObject({
  format: z.literal('cafe-erp-backup'),
  formatVersion: z.literal(1),
  appVersion: z.string().min(1),
  schemaVersion: z.string().min(1).nullable(),
  dbName: z.string().min(1),
  createdAt: z.iso.datetime(),
  archive: z.string().regex(/^cafe-erp-\d{8}T\d{9}Z\.cebak$/),
  sha256: z.string().regex(/^[0-9a-f]{64}$/),
  sizeBytes: z.int().min(0),
  keyCheck: z.string().regex(/^[0-9a-f]{16}$/),
  collections: z.record(z.string(), z.int().min(0)),
  /** HMAC-SHA256 of the other fields under a key derived from the backup key (security review M3). */
  mac: z.string().regex(/^[0-9a-f]{64}$/),
});
export type BackupManifest = z.infer<typeof BackupManifest>;
export type UnsignedManifest = Omit<BackupManifest, 'mac'>;

function manifestMac(key: Buffer, m: UnsignedManifest): string {
  const macKey = createHmac('sha256', key).update('cafe-erp-manifest-mac').digest();
  const { format, formatVersion, appVersion, schemaVersion, dbName, createdAt } = m;
  const { archive, sha256, sizeBytes, keyCheck: check, collections } = m;
  const canonical = JSON.stringify([
    format,
    formatVersion,
    appVersion,
    schemaVersion,
    dbName,
    createdAt,
    archive,
    sha256,
    sizeBytes,
    check,
    Object.entries(collections).sort(([a], [b]) => a.localeCompare(b)),
  ]);
  return createHmac('sha256', macKey).update(canonical).digest('hex');
}

export function signManifest(key: Buffer, m: UnsignedManifest): BackupManifest {
  return { ...m, mac: manifestMac(key, m) };
}

/** True when the manifest was written by a holder of this backup key and is unchanged. */
export function manifestIsAuthentic(key: Buffer, m: BackupManifest): boolean {
  const { mac, ...rest } = m;
  const expected = Buffer.from(manifestMac(key, rest), 'hex');
  const given = Buffer.from(mac, 'hex');
  return given.length === expected.length && timingSafeEqual(given, expected);
}

export interface CollectionHeader {
  collection: string;
  options: Document;
  indexes: Document[];
}

export type ArchiveLine = { header: CollectionHeader } | { collection: string; doc: Document };

export function parseKey(raw: string): Buffer {
  const key = Buffer.from(raw.trim(), 'base64');
  if (key.length !== KEY_BYTES) {
    throw new AppError(ERROR_CODES.BACKUP_KEY_INVALID, 'The backup key is not a 32-byte key.');
  }
  return key;
}

/** Reads the machine's backup key file; a missing or malformed key is a typed error. */
export function loadBackupKey(path: string): Buffer {
  let raw: string;
  try {
    raw = readFileSync(path, 'utf8');
  } catch {
    throw new AppError(
      ERROR_CODES.CONFIG_INVALID,
      `Backup key is missing: ${path}. Re-run provisioning, or restore it from the recovery kit.`,
    );
  }
  return parseKey(raw);
}

/** A short, non-reversible fingerprint of the key, so a wrong key fails before any decryption. */
export function keyCheck(key: Buffer): Buffer {
  return createHmac('sha256', key)
    .update('cafe-erp-backup-key-check')
    .digest()
    .subarray(0, KEY_CHECK_LEN);
}

export async function sha256File(path: string): Promise<string> {
  const hash = createHash('sha256');
  await pipeline(createReadStream(path), hash);
  return hash.digest('hex');
}

/** Writes an encrypted archive from the given lines. Returns the archive's SHA-256 and size. */
export async function writeArchive(
  path: string,
  key: Buffer,
  lines: AsyncIterable<ArchiveLine> | Iterable<ArchiveLine>,
): Promise<{ sha256: string; sizeBytes: number }> {
  const iv = randomBytes(IV_LEN);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  // 'wx': never overwrite an existing file (another backup, or something planted).
  const out = createWriteStream(path, { mode: 0o600, flags: 'wx' });
  out.write(Buffer.concat([MAGIC, keyCheck(key), iv]));
  async function* encode() {
    for await (const line of lines) {
      const json =
        'header' in line
          ? BSON.EJSON.stringify(line.header, { relaxed: false })
          : BSON.EJSON.stringify({ c: line.collection, d: line.doc }, { relaxed: false });
      yield `${json}\n`;
    }
  }
  await pipeline(Readable.from(encode()), createGzip(), cipher, out);
  appendFileSync(path, cipher.getAuthTag());
  return { sha256: await sha256File(path), sizeBytes: statSync(path).size };
}

function readHeader(path: string): { check: Buffer; iv: Buffer; tag: Buffer; size: number } {
  const size = statSync(path).size;
  if (size < HEADER_LEN + TAG_LEN) {
    throw new AppError(ERROR_CODES.BACKUP_INTEGRITY_FAILED, 'The backup archive is truncated.');
  }
  const fd = openSync(path, 'r');
  try {
    const head = Buffer.alloc(HEADER_LEN);
    readSync(fd, head, 0, HEADER_LEN, 0);
    const tag = Buffer.alloc(TAG_LEN);
    readSync(fd, tag, 0, TAG_LEN, size - TAG_LEN);
    if (!head.subarray(0, MAGIC.length).equals(MAGIC)) {
      throw new AppError(ERROR_CODES.BACKUP_INTEGRITY_FAILED, 'Not a Cafe ERP backup archive.');
    }
    return {
      check: head.subarray(MAGIC.length, MAGIC.length + KEY_CHECK_LEN),
      iv: head.subarray(MAGIC.length + KEY_CHECK_LEN),
      tag,
      size,
    };
  } finally {
    closeSync(fd);
  }
}

/**
 * Streams the decrypted lines of an archive. A wrong key fails at once with BACKUP_KEY_INVALID;
 * tampering fails at the end with BACKUP_INTEGRITY_FAILED (GCM). Callers must not commit anything
 * before the iterator completes: use `verifyArchive` first.
 */
export async function* readArchive(path: string, key: Buffer): AsyncGenerator<ArchiveLine> {
  const { check, iv, tag, size } = readHeader(path);
  if (!timingSafeEqual(check, keyCheck(key))) {
    throw new AppError(
      ERROR_CODES.BACKUP_KEY_INVALID,
      'The backup key does not match this archive.',
    );
  }
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAuthTag(tag);
  const gunzip = createGunzip();
  const body = createReadStream(path, { start: HEADER_LEN, end: size - TAG_LEN - 1 });
  const failure: { error: unknown } = { error: null };
  const done = pipeline(body, decipher, gunzip).catch((e: unknown) => {
    failure.error = e; // GCM tag failure surfaces here; destroying gunzip ends the loop below
    gunzip.destroy(e as Error);
  });
  let rest = '';
  try {
    // Decode across chunk boundaries: a multi-byte character (Arabic) can be split between chunks.
    gunzip.setEncoding('utf8');
    for await (const chunk of gunzip) {
      rest += chunk as string;
      let nl = rest.indexOf('\n');
      while (nl >= 0) {
        const raw = BSON.EJSON.parse(rest.slice(0, nl), { relaxed: false }) as Document;
        rest = rest.slice(nl + 1);
        nl = rest.indexOf('\n');
        if (typeof raw['c'] === 'string') yield { collection: raw['c'], doc: raw['d'] as Document };
        else yield { header: raw as CollectionHeader };
      }
    }
    await done;
    if (failure.error !== null) throw new Error('archive stream failed'); // mapped below
  } catch (e) {
    if (e instanceof AppError) throw e;
    throw new AppError(
      ERROR_CODES.BACKUP_INTEGRITY_FAILED,
      'The backup archive is damaged or was altered.',
    );
  }
  if (rest !== '') {
    throw new AppError(ERROR_CODES.BACKUP_INTEGRITY_FAILED, 'The backup archive is truncated.');
  }
}

/**
 * Full integrity check without touching any database: manifest schema, SHA-256, key, GCM tag,
 * and per-collection document counts.
 */
export async function verifyArchive(
  archivePath: string,
  manifest: BackupManifest,
  key: Buffer,
): Promise<Record<string, number>> {
  if (manifest.keyCheck !== keyCheck(key).toString('hex')) {
    throw new AppError(
      ERROR_CODES.BACKUP_KEY_INVALID,
      'The backup key does not match this backup.',
    );
  }
  if (!manifestIsAuthentic(key, manifest)) {
    throw new AppError(
      ERROR_CODES.BACKUP_INTEGRITY_FAILED,
      'The backup manifest was not written with this key or was altered.',
    );
  }
  if ((await sha256File(archivePath)) !== manifest.sha256) {
    throw new AppError(
      ERROR_CODES.BACKUP_INTEGRITY_FAILED,
      'The backup archive checksum does not match its manifest.',
    );
  }
  const counts: Record<string, number> = {};
  for await (const line of readArchive(archivePath, key)) {
    if ('header' in line) counts[line.header.collection] = 0;
    else counts[line.collection] = (counts[line.collection] ?? 0) + 1;
  }
  const expected = JSON.stringify(Object.entries(manifest.collections).sort());
  if (JSON.stringify(Object.entries(counts).sort()) !== expected) {
    throw new AppError(
      ERROR_CODES.BACKUP_INTEGRITY_FAILED,
      'The backup archive contents do not match its manifest.',
    );
  }
  return counts;
}
