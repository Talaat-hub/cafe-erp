import { appendFileSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { Writable } from 'node:stream';

/** Log retention in days (11-SECURITY §13.1: 90 days, configurable). */
export const LOG_RETENTION_DAYS = 90;

/**
 * One JSON-lines file per UTC day (`<prefix>-YYYY-MM-DD.log`); files older than the retention are
 * deleted when the day changes (OPS-007). Synchronous appends: a line is on disk before the next
 * request is served, which matters more than throughput at café scale.
 */
export function dailyLogStream(
  dir: string,
  prefix = 'store-node',
  retentionDays = LOG_RETENTION_DAYS,
  now: () => Date = () => new Date(),
): Writable {
  mkdirSync(dir, { recursive: true });
  let day = '';
  return new Writable({
    write(chunk: Buffer, _enc, done) {
      const today = now().toISOString().slice(0, 10);
      if (today !== day) {
        day = today;
        pruneLogs(dir, prefix, retentionDays, now());
      }
      try {
        appendFileSync(join(dir, `${prefix}-${today}.log`), chunk);
        done();
      } catch (e) {
        done(e as Error);
      }
    },
  });
}

/** Deletes `<prefix>-YYYY-MM-DD.log` files older than `retentionDays`. Returns how many. */
export function pruneLogs(dir: string, prefix: string, retentionDays: number, now: Date): number {
  const cutoff = new Date(now.getTime() - retentionDays * 86_400_000).toISOString().slice(0, 10);
  const pattern = new RegExp(`^${prefix}-(\\d{4}-\\d{2}-\\d{2})\\.log$`);
  let removed = 0;
  for (const f of readdirSync(dir)) {
    const m = pattern.exec(f);
    if (m?.[1] !== undefined && m[1] < cutoff) {
      rmSync(join(dir, f), { force: true });
      removed += 1;
    }
  }
  return removed;
}
