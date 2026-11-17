import { randomUUID } from 'node:crypto';
import { MongoServerError, type ClientSession, type Db, type MongoClient } from 'mongodb';
import {
  ROLE_NAMES,
  ROLE_PERMISSIONS,
  type Permission,
  type RoleName,
} from '@cafe-erp/contracts/auth';
import { ERROR_CODES } from '@cafe-erp/contracts/errors';
import { auditHash, GENESIS_HASH } from '../application/audit-chain.ts';
import { roleId } from '../application/auth-service.ts';
import { AppError } from '../application/errors.ts';
import type {
  AuditEntry,
  AuditInput,
  AuthRepo,
  OwnerRecoveryRecord,
  RoleInfo,
  SessionRecord,
  UserRecord,
} from '../application/ports.ts';

interface RoleDoc {
  _id: string;
  storeId: string;
  name: RoleName;
  permissions: Permission[];
  system: boolean;
  label?: string;
  archived?: boolean;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
  version: number;
}
interface CounterDoc {
  _id: string;
  storeId: string;
  value: number;
  updatedAt?: string;
}

const DUPLICATE_KEY = 11000;

/**
 * MongoDB AuthRepo. Every method takes the current session when inside `transaction`, so a
 * login (user + session + audit) or a user change (user + audit) is one transaction (GLB-003).
 * The audit chain is serialised by a per-store counter in `sequences`: concurrent appends conflict
 * on that document and the driver retries the transaction.
 */
export class MongoAuthRepo implements AuthRepo {
  private readonly client: MongoClient;
  private readonly db: Db;
  private readonly session: ClientSession | undefined;

  constructor(client: MongoClient, db: Db, session?: ClientSession) {
    this.client = client;
    this.db = db;
    this.session = session;
  }

  private get o() {
    return this.session === undefined ? {} : { session: this.session };
  }
  private users() {
    return this.db.collection<UserRecord>('users');
  }
  private sessions() {
    return this.db.collection<SessionRecord>('auth_sessions');
  }
  private roleDocs() {
    return this.db.collection<RoleDoc>('roles');
  }
  private audits() {
    return this.db.collection<AuditEntry>('audit_log');
  }
  private counters() {
    return this.db.collection<CounterDoc>('sequences');
  }

  countUsers(storeId: string) {
    return this.users().countDocuments({ storeId }, this.o);
  }
  findUserByUsername(storeId: string, username: string) {
    return this.users().findOne({ storeId, username }, this.o);
  }
  findUserById(storeId: string, id: string) {
    return this.users().findOne({ storeId, _id: id }, this.o);
  }
  listUsers(storeId: string) {
    return this.users().find({ storeId }, this.o).sort({ username: 1 }).toArray();
  }
  async insertUser(u: UserRecord) {
    try {
      await this.users().insertOne(u, this.o);
    } catch (e) {
      if (e instanceof MongoServerError && e.code === DUPLICATE_KEY) {
        throw new AppError(ERROR_CODES.USER_USERNAME_TAKEN, 'Username already exists.');
      }
      throw e;
    }
  }
  async updateUser(storeId: string, id: string, version: number, set: Partial<UserRecord>) {
    const r = await this.users().updateOne(
      { storeId, _id: id, version },
      { $set: set, $inc: { version: 1 } },
      this.o,
    );
    if (r.matchedCount !== 1) throw new AppError(ERROR_CODES.CONFLICT, 'Changed by someone else.');
  }
  async roles(storeId: string) {
    const docs = await this.roleDocs().find({ storeId }, this.o).toArray();
    return new Map(
      docs.map((d) => [
        d._id,
        {
          name: d.name,
          permissions: d.permissions,
          label: d.label,
          system: d.system,
          archived: d.archived === true,
        },
      ]),
    );
  }
  async saveRole(storeId: string, r: RoleInfo, at: string, by: string, create: boolean) {
    const fields = {
      storeId,
      name: r.name,
      label: r.label ?? r.name,
      permissions: r.permissions,
      system: false,
      archived: r.archived === true,
      updatedAt: at,
      updatedBy: by,
    };
    if (create) {
      try {
        await this.roleDocs().insertOne(
          { _id: roleId(r.name), ...fields, createdAt: at, createdBy: by, version: 1 },
          this.o,
        );
      } catch (e) {
        if (e instanceof MongoServerError && e.code === DUPLICATE_KEY) {
          throw new AppError(ERROR_CODES.ROLE_NAME_TAKEN, 'A role with this name exists.');
        }
        throw e;
      }
      return;
    }
    await this.roleDocs().updateOne(
      { _id: roleId(r.name), storeId, system: false },
      { $set: fields, $inc: { version: 1 } },
      this.o,
    );
  }
  async syncSystemRoles(storeId: string, at: string) {
    for (const name of ROLE_NAMES) {
      await this.roleDocs().updateOne(
        { _id: roleId(name) },
        {
          $set: {
            storeId,
            name,
            permissions: [...ROLE_PERMISSIONS[name]],
            system: true,
            updatedAt: at,
            updatedBy: 'system',
          },
          $setOnInsert: { createdAt: at, createdBy: 'system', version: 1 },
        },
        { ...this.o, upsert: true },
      );
    }
  }
  async insertSession(s: SessionRecord) {
    await this.sessions().insertOne(s, this.o);
  }
  findSession(storeId: string, id: string) {
    return this.sessions().findOne({ storeId, _id: id }, this.o);
  }
  findSessionByTokenHash(storeId: string, tokenHash: string) {
    return this.sessions().findOne({ storeId, tokenHash }, this.o);
  }
  async revokeSession(storeId: string, id: string, at: string) {
    const r = await this.sessions().updateOne(
      { storeId, _id: id, revokedAt: null },
      { $set: { revokedAt: at } },
      this.o,
    );
    return r.modifiedCount === 1;
  }
  async revokeUserSessions(storeId: string, userId: string, at: string) {
    const r = await this.sessions().updateMany(
      { storeId, userId, revokedAt: null },
      { $set: { revokedAt: at } },
      this.o,
    );
    return r.modifiedCount;
  }
  async guardUsers(storeId: string) {
    await this.counters().updateOne(
      { _id: `users-guard:${storeId}` },
      { $inc: { value: 1 }, $set: { storeId } },
      { ...this.o, upsert: true },
    );
  }
  findOwnerRecovery(storeId: string) {
    return this.db.collection<OwnerRecoveryRecord>('owner_recovery').findOne({ storeId }, this.o);
  }
  async insertOwnerRecovery(r: OwnerRecoveryRecord) {
    try {
      await this.db.collection<OwnerRecoveryRecord>('owner_recovery').insertOne(r, this.o);
    } catch (e) {
      if (e instanceof MongoServerError && e.code === DUPLICATE_KEY) {
        throw new AppError(ERROR_CODES.USER_SINGLE_OWNER, 'The store already has an owner.');
      }
      throw e;
    }
  }
  async rotateOwnerRecovery(
    storeId: string,
    expectedHash: string,
    next: { codeHash: string; createdAt: string; createdBy: string },
  ) {
    const r = await this.db
      .collection<OwnerRecoveryRecord>('owner_recovery')
      .updateOne({ storeId, codeHash: expectedHash }, { $set: next, $inc: { version: 1 } }, this.o);
    return r.modifiedCount === 1;
  }
  async appendAudit(e: AuditInput) {
    const counter = await this.counters().findOneAndUpdate(
      { _id: `audit:${e.storeId}` },
      { $inc: { value: 1 }, $set: { storeId: e.storeId, updatedAt: e.at } },
      { ...this.o, upsert: true, returnDocument: 'after' },
    );
    const seq = counter?.value ?? 1;
    const prev =
      seq === 1 ? null : await this.audits().findOne({ storeId: e.storeId, seq: seq - 1 }, this.o);
    const prevHash = prev?.hash ?? GENESIS_HASH;
    const base = { ...e, _id: randomUUID(), seq };
    const entry: AuditEntry = { ...base, prevHash, hash: auditHash(prevHash, base) };
    await this.audits().insertOne(entry, this.o);
    return entry;
  }
  async auditHead(storeId: string) {
    const c = await this.counters().findOne({ _id: `audit:${storeId}` }, this.o);
    return c?.value ?? 0;
  }
  async *auditEntries(storeId: string): AsyncGenerator<AuditEntry> {
    yield* this.audits()
      .find({ storeId, seq: { $exists: true } }, this.o)
      .sort({ seq: 1 });
  }
  transaction<T>(fn: (repo: AuthRepo) => Promise<T>): Promise<T> {
    if (this.session !== undefined) return fn(this); // already inside one
    return this.client.withSession((s) =>
      s.withTransaction(() => fn(new MongoAuthRepo(this.client, this.db, s))),
    );
  }
}
