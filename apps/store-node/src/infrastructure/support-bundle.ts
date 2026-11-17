import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { arch, cpus, hostname, platform, release, totalmem } from 'node:os';
import { join } from 'node:path';
import type { Db } from 'mongodb';
import { listBackups } from './backup/backup.ts';

/*
 * Support bundle (FND-006, 11-SECURITY §13.2). Generated locally, never uploaded. It never contains
 * config files, credentials, the backup key, raw hardware identifiers, customer PII or the database.
 */

const REDACTIONS: [RegExp, string][] = [
  [/(authorization"?\s*[:=]\s*"?)(bearer\s+)?[^"\s,}]+/gi, '$1[redacted]'],
  [/\bBearer\s+[A-Za-z0-9._~+/=-]+/g, 'Bearer [redacted]'],
  [/("(?:password|pwd|token|backupKey|key|secret)"\s*:\s*)"[^"]*"/gi, '$1"[redacted]"'],
  [/mongodb(\+srv)?:\/\/[^\s"']+/gi, 'mongodb://[redacted]'],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, '[email]'],
  [/(?:\+?20|0)1[0125]\d{8}\b/g, '[phone]'], // Egyptian mobile numbers
  [/\b(?:[0-9A-Fa-f]{2}[:-]){5}[0-9A-Fa-f]{2}\b/g, '[mac]'],
  [/(?<![\w-])[A-Za-z0-9_-]{43}(?![\w-])/g, '[token]'], // 32-byte base64url secrets (token, passwords)
  [/\b[A-Za-z0-9+/]{43}=/g, '[key]'], // 32-byte base64 secrets (backup key)
];

/** Redacts secrets and PII from one log line. Pure; unit-tested with planted values. */
export function redact(line: string): string {
  return REDACTIONS.reduce((s, [re, rep]) => s.replace(re, rep), line);
}

const LOG_DAYS = 7;
const MAX_LOG_BYTES = 2 * 1024 * 1024;

/** Redacted Store Node log lines from the last 7 days, newest file first, capped at 2 MB. */
export function collectLogs(
  logsDir: string,
  now = new Date(),
): { files: string[]; lines: string[] } {
  const cutoff = new Date(now.getTime() - LOG_DAYS * 86_400_000).toISOString().slice(0, 10);
  let names: string[];
  try {
    names = readdirSync(logsDir)
      .filter((f) => /^store-node-\d{4}-\d{2}-\d{2}\.log$/.test(f) && f.slice(11, 21) >= cutoff)
      .sort()
      .reverse();
  } catch {
    return { files: [], lines: [] };
  }
  const lines: string[] = [];
  let bytes = 0;
  for (const f of names) {
    for (const raw of readFileSync(join(logsDir, f), 'utf8').split('\n')) {
      if (raw === '') continue;
      const line = redact(raw);
      bytes += line.length;
      if (bytes > MAX_LOG_BYTES) return { files: names, lines };
      lines.push(line);
    }
  }
  return { files: names, lines };
}

export interface SupportBundleInput {
  appVersion: string;
  db: Db | null;
  health: unknown;
  logsDir: string;
  backupDir: string;
  /** Lists only authentic backups; null when the key is unreadable. */
  backupKey: Buffer | null;
  /** Non-secret settings summary (FND-006 "config summary"). */
  config: Record<string, string | number> | null;
  freeMb: number | null;
  now?: Date;
}

export async function buildSupportBundle(i: SupportBundleInput): Promise<Record<string, unknown>> {
  const now = i.now ?? new Date();
  let migrations: unknown = 'database unavailable';
  let audit: unknown = 'database unavailable';
  if (i.db !== null) {
    migrations = await i.db
      .collection('schema_migrations')
      .find({}, { projection: { _id: 1, appliedAt: 1, durationMs: 1 } })
      .sort({ _id: 1 })
      .toArray();
    // No payload: it may hold customer data. Ids and action names only.
    audit = await i.db
      .collection('audit_log')
      .find({}, { projection: { _id: 1, at: 1, action: 1, entityType: 1, actorId: 1 } })
      .sort({ at: -1 })
      .limit(200)
      .toArray();
  }
  const logs = collectLogs(i.logsDir, now);
  return {
    format: 'cafe-erp-support-bundle',
    formatVersion: 1,
    generatedAt: now.toISOString(),
    appVersion: i.appVersion,
    system: {
      platform: platform(),
      release: release(),
      arch: arch(),
      cpuCount: cpus().length,
      totalMemoryMb: Math.floor(totalmem() / (1024 * 1024)),
      // Hashed: identifies the same machine across bundles without revealing its name.
      hostHash: createHash('sha256').update(hostname()).digest('hex').slice(0, 16),
    },
    health: i.health,
    migrations,
    auditEvents: audit,
    disk: { freeMb: i.freeMb },
    config: i.config ?? 'store-node.json unreadable',
    backups: (i.backupKey === null ? [] : listBackups(i.backupDir, i.backupKey))
      .slice(0, 10)
      .map((b) => ({
        createdAt: b.manifest.createdAt,
        schemaVersion: b.manifest.schemaVersion,
        sizeBytes: b.manifest.sizeBytes,
        collections: b.manifest.collections,
      })),
    devices: 'not configured (device bindings arrive in Phase 6)',
    license: 'not applicable (licensing arrives in Phase 9)',
    logs,
  };
}
