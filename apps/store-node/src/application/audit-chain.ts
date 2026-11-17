import { createHash } from 'node:crypto';
import type { AuditEntry, AuditInput } from './ports.ts';

/*
 * Audit hash chain (AUD-001, ADR-007, 11-SECURITY §8): per store, entry n stores
 * prevHash = hash(n-1) and hash = SHA-256(prevHash || canonical(entry)). Entry 1 links to GENESIS.
 * Verification detects any edit, deletion, insertion or reorder. Tamper evidence, not immutability
 * against someone who can rewrite the whole database and chain.
 */
export const GENESIS_HASH = '0'.repeat(64);

/** JSON with object keys sorted at every level, so the hash never depends on key order. */
export function canonical(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  const entries = Object.entries(value as Record<string, unknown>)
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${canonical(v)}`).join(',')}}`;
}

export function auditHash(prevHash: string, e: AuditInput & { _id: string; seq: number }): string {
  const { _id, seq, storeId, at, actorId, action, entityType, entityId, payload } = e;
  return createHash('sha256')
    .update(prevHash)
    .update(canonical({ _id, seq, storeId, at, actorId, action, entityType, entityId, payload }))
    .digest('hex');
}

export interface ChainResult {
  ok: boolean;
  count: number;
  firstBadSeq: number | null;
}

/**
 * Walks entries in `seq` order and reports the first entry that breaks the chain. `head` is the
 * chain counter: entries missing from the end (truncation) are reported as `head` itself.
 */
export async function verifyChain(
  entries: AsyncIterable<AuditEntry>,
  head: number,
): Promise<ChainResult> {
  let expectedSeq = 1;
  let prev = GENESIS_HASH;
  let count = 0;
  for await (const e of entries) {
    count += 1;
    const ok = e.seq === expectedSeq && e.prevHash === prev && auditHash(prev, e) === e.hash;
    if (!ok) return { ok: false, count, firstBadSeq: e.seq };
    prev = e.hash;
    expectedSeq += 1;
  }
  if (count !== head) return { ok: false, count, firstBadSeq: Math.min(count + 1, head) };
  return { ok: true, count, firstBadSeq: null };
}
