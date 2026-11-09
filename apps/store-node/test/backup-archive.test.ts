import { randomBytes } from 'node:crypto';
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  truncateSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Double, Int32, Long, type Document } from 'mongodb';
import { afterAll, describe, expect, it } from 'vitest';
import {
  keyCheck,
  manifestIsAuthentic,
  parseKey,
  readArchive,
  signManifest,
  verifyArchive,
  writeArchive,
  type ArchiveLine,
  type BackupManifest,
} from '../src/infrastructure/backup/archive.ts';
import {
  backupBaseName,
  checkDestination,
  pruneBackups,
  selectForDeletion,
} from '../src/infrastructure/backup/backup.ts';

const dir = mkdtempSync(join(tmpdir(), 'cafe-archive-'));
afterAll(() => {
  rmSync(dir, { recursive: true, force: true });
});

const key = randomBytes(32);
const docs: Document[] = [
  { _id: 'a', storeId: 's1', value: new Int32(7) },
  { _id: 'b', storeId: 's1', value: Long.fromString('9007199254740993') },
  { _id: 'c', storeId: 's1', note: 'مرحبا بالعالم', ratio: new Double(1) },
];

function* lines(): Generator<ArchiveLine> {
  yield {
    header: { collection: 'sequences', options: { validationLevel: 'strict' }, indexes: [] },
  };
  for (const doc of docs) yield { collection: 'sequences', doc };
  yield { header: { collection: 'empty', options: {}, indexes: [{ key: { x: 1 }, name: 'x_1' }] } };
}

async function collect(path: string, k: Buffer): Promise<ArchiveLine[]> {
  const out: ArchiveLine[] = [];
  for await (const l of readArchive(path, k)) out.push(l);
  return out;
}

async function newArchive(name: string) {
  const path = join(dir, name);
  const { sha256, sizeBytes } = await writeArchive(path, key, lines());
  const manifest: BackupManifest = signManifest(key, {
    format: 'cafe-erp-backup',
    formatVersion: 1,
    appVersion: '0.1.0',
    schemaVersion: '202611091200_init',
    dbName: 'cafe_erp',
    createdAt: '2026-11-09T12:00:00.000Z',
    archive: 'cafe-erp-20261109T120000000Z.cebak',
    sha256,
    sizeBytes,
    keyCheck: keyCheck(key).toString('hex'),
    collections: { sequences: 3, empty: 0 },
  });
  return { path, manifest };
}

describe('backup archive format (OPS-003)', () => {
  it('round-trips documents with exact BSON types and Arabic text', async () => {
    const { path, manifest } = await newArchive('round.cebak');
    const got = await collect(path, key);
    const restored = got.flatMap((l) => ('doc' in l ? [l.doc] : []));
    expect(restored).toEqual(docs);
    expect(restored[0]?.['value']).toBeInstanceOf(Int32);
    expect(restored[1]?.['value']).toBeInstanceOf(Long);
    expect(restored[2]?.['ratio']).toBeInstanceOf(Double);
    await expect(verifyArchive(path, manifest, key)).resolves.toEqual({ sequences: 3, empty: 0 });
  });

  it('decodes multi-byte text split across stream chunks (regression: CI run 42701774219)', async () => {
    const path = join(dir, 'big-arabic.cebak');
    const many: Document[] = Array.from({ length: 3000 }, (_, i) => ({
      _id: `d${String(i)}`,
      action: i % 3 === 0 ? 'شيفت.فتح' : 'فاتورة ضريبية — مرحبا',
      n: new Int32(i),
    }));
    function* big(): Generator<ArchiveLine> {
      yield { header: { collection: 'audit_log', options: {}, indexes: [] } };
      for (const doc of many) yield { collection: 'audit_log', doc };
    }
    await writeArchive(path, key, big());
    const got = (await collect(path, key)).flatMap((l) => ('doc' in l ? [l.doc] : []));
    expect(got).toEqual(many);
  });

  it('is encrypted: no plaintext appears in the file', async () => {
    const { path } = await newArchive('plain.cebak');
    const bytes = readFileSync(path);
    expect(bytes.includes(Buffer.from('storeId'))).toBe(false);
    expect(bytes.includes(Buffer.from('مرحبا'))).toBe(false);
  });

  it('a wrong key fails at once with BACKUP_KEY_INVALID', async () => {
    const { path } = await newArchive('wrongkey.cebak');
    await expect(collect(path, randomBytes(32))).rejects.toMatchObject({
      code: 'BACKUP_KEY_INVALID',
    });
  });

  it('a flipped byte fails with BACKUP_INTEGRITY_FAILED (GCM tag)', async () => {
    const { path } = await newArchive('tampered.cebak');
    const bytes = readFileSync(path);
    const i = Math.floor(bytes.length / 2);
    bytes[i] = (bytes[i] ?? 0) ^ 0xff;
    writeFileSync(path, bytes);
    await expect(collect(path, key)).rejects.toMatchObject({ code: 'BACKUP_INTEGRITY_FAILED' });
  });

  it('a truncated archive fails with BACKUP_INTEGRITY_FAILED', async () => {
    const { path } = await newArchive('short.cebak');
    truncateSync(path, statSync(path).size - 40);
    await expect(collect(path, key)).rejects.toMatchObject({ code: 'BACKUP_INTEGRITY_FAILED' });
  });

  it('verify rejects a manifest whose checksum or counts do not match', async () => {
    const { path, manifest } = await newArchive('verify.cebak');
    await expect(
      verifyArchive(path, { ...manifest, sha256: '0'.repeat(64) }, key),
    ).rejects.toMatchObject({
      code: 'BACKUP_INTEGRITY_FAILED',
    });
    await expect(
      verifyArchive(path, { ...manifest, collections: { sequences: 2, empty: 0 } }, key),
    ).rejects.toMatchObject({ code: 'BACKUP_INTEGRITY_FAILED' });
  });

  it('a manifest edited after writing, or signed with another key, is rejected', async () => {
    const { path, manifest } = await newArchive('mac.cebak');
    expect(manifestIsAuthentic(key, manifest)).toBe(true);
    const future = { ...manifest, createdAt: '2099-01-01T00:00:00.000Z' };
    expect(manifestIsAuthentic(key, future)).toBe(false);
    await expect(verifyArchive(path, future, key)).rejects.toMatchObject({
      code: 'BACKUP_INTEGRITY_FAILED',
    });
    expect(manifestIsAuthentic(randomBytes(32), manifest)).toBe(false);
  });

  it('parseKey accepts only a 32-byte base64 key', () => {
    expect(parseKey(key.toString('base64'))).toEqual(key);
    expect(() => parseKey('c2hvcnQ=')).toThrow(
      expect.objectContaining({ code: 'BACKUP_KEY_INVALID' }) as Error,
    );
  });
});

describe('backup destination and retention', () => {
  it('names backups by UTC instant', () => {
    expect(backupBaseName(new Date('2026-11-09T03:04:05.678Z'))).toBe(
      'cafe-erp-20261109T030405678Z',
    );
  });

  it('an unwritable destination is BACKUP_DESTINATION_UNAVAILABLE', () => {
    const file = join(dir, 'not-a-folder');
    writeFileSync(file, 'x');
    expect(() => {
      checkDestination(join(file, 'sub'));
    }).toThrow(expect.objectContaining({ code: 'BACKUP_DESTINATION_UNAVAILABLE' }) as Error);
  });

  it('a nearly full disk is DISK_LOW', () => {
    expect(() => {
      checkDestination(dir, Number.MAX_SAFE_INTEGER);
    }).toThrow(expect.objectContaining({ code: 'DISK_LOW' }) as Error);
  });

  it('keeps the newest per day for 30 days and per month for 12 months', () => {
    const entries: { manifest: { createdAt: string } }[] = [];
    const start = Date.UTC(2026, 10, 9, 12); // 2026-11-09
    for (let h = 0; h < 24 * 400; h += 12) {
      entries.push({ manifest: { createdAt: new Date(start - h * 3_600_000).toISOString() } });
    }
    const doomed = new Set(selectForDeletion(entries));
    const kept = entries.filter((e) => !doomed.has(e));
    const days = new Set(kept.map((e) => e.manifest.createdAt.slice(0, 10)));
    const months = new Set(kept.map((e) => e.manifest.createdAt.slice(0, 7)));
    expect(kept[0]).toBe(entries[0]);
    expect(days.size).toBeLessThanOrEqual(30 + 12);
    expect(months.size).toBe(12); // the 30 daily backups fall inside the 12 kept months
    expect(kept.length).toBeLessThanOrEqual(42);
    // every one of the last 30 days has a backup kept
    for (let d = 0; d < 30; d++) {
      const day = new Date(start - d * 86_400_000).toISOString().slice(0, 10);
      expect(days.has(day), day).toBe(true);
    }
  });

  it('pruneBackups deletes both files of each expired backup and keeps the rest', async () => {
    const pruneDir = join(dir, 'prune');
    mkdirSync(pruneDir);
    const times = [
      '2026-11-09T10:00:00.000Z',
      '2026-11-09T09:00:00.000Z',
      '2026-11-08T09:00:00.000Z',
    ];
    for (const t of times) {
      const base = backupBaseName(new Date(t));
      const archivePath = join(pruneDir, `${base}.cebak`);
      const { sha256, sizeBytes } = await writeArchive(archivePath, key, lines());
      const m = signManifest(key, {
        format: 'cafe-erp-backup',
        formatVersion: 1,
        appVersion: '0.1.0',
        schemaVersion: null,
        dbName: 'cafe_erp',
        createdAt: t,
        archive: `${base}.cebak`,
        sha256,
        sizeBytes,
        keyCheck: keyCheck(key).toString('hex'),
        collections: { sequences: 3, empty: 0 },
      });
      writeFileSync(join(pruneDir, `${base}.manifest.json`), JSON.stringify(m));
    }
    // daily=1, monthly=1: only the newest backup survives; the 09:00 one on the same day goes.
    expect(pruneBackups(pruneDir, key, 1, 1)).toBe(2);
    expect(readdirSync(pruneDir).sort()).toEqual([
      'cafe-erp-20261109T100000000Z.cebak',
      'cafe-erp-20261109T100000000Z.manifest.json',
    ]);
  });

  it('never deletes the only backup', () => {
    const one = [{ manifest: { createdAt: '2020-01-01T00:00:00.000Z' } }];
    expect(selectForDeletion(one)).toEqual([]);
  });
});
