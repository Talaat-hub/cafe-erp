import type { ClientSession, Db, Document, MongoClient } from 'mongodb';
import type { AuditedAction } from '@cafe-erp/contracts/audit';
import type { FieldCipher } from './field-crypto.ts';
import { MongoAuthRepo } from './mongo-auth-repo.ts';

/*
 * Shared database access for the Phase 2+ services. Services use the official driver directly
 * (no repository layer per domain) and are tested against a real replica set. Every write that
 * matters runs in `tx`, and its audit entry joins the same transaction and hash chain (AUD-001).
 */
export class StoreDb {
  readonly client: MongoClient;
  readonly db: Db;
  readonly storeId: string;
  readonly now: () => Date;
  /** Encrypts personal fields at rest (item A). */
  readonly cipher: FieldCipher;

  constructor(
    client: MongoClient,
    db: Db,
    storeId: string,
    cipher: FieldCipher,
    now: () => Date = () => new Date(),
  ) {
    this.client = client;
    this.db = db;
    this.storeId = storeId;
    this.cipher = cipher;
    this.now = now;
  }

  col<T extends Document>(name: string) {
    return this.db.collection<T>(name);
  }

  tx<T>(fn: (session: ClientSession) => Promise<T>): Promise<T> {
    return this.client.withSession((s) => s.withTransaction(() => fn(s)));
  }

  async audit(
    session: ClientSession,
    actorId: string,
    action: AuditedAction,
    entityType: string,
    entityId: string,
    payload: Record<string, unknown> = {},
  ): Promise<void> {
    await new MongoAuthRepo(this.client, this.db, session).appendAudit({
      storeId: this.storeId,
      at: this.now().toISOString(),
      actorId,
      action,
      entityType,
      entityId,
      payload,
    });
  }
}
