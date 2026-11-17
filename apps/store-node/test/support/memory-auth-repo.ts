import { ROLE_NAMES, ROLE_PERMISSIONS } from '@cafe-erp/contracts/auth';
import { ERROR_CODES } from '@cafe-erp/contracts/errors';
import { auditHash, GENESIS_HASH } from '../../src/application/audit-chain.ts';
import { roleId } from '../../src/application/auth-service.ts';
import { AppError } from '../../src/application/errors.ts';
import type {
  RoleInfo,
  AuditEntry,
  AuditInput,
  AuthRepo,
  OwnerRecoveryRecord,
  RecoveryKitStore,
  SessionRecord,
  UserRecord,
} from '../../src/application/ports.ts';

interface State {
  users: Map<string, UserRecord>;
  sessions: Map<string, SessionRecord>;
  roles: Map<string, RoleInfo>;
  audit: AuditEntry[];
  head: number;
  ownerRecovery: Map<string, OwnerRecoveryRecord>;
}

/**
 * In-memory AuthRepo for unit and E2E tests. Transactions are all-or-nothing: the state is
 * snapshotted and restored if the callback throws, like a MongoDB transaction.
 */
export class MemoryAuthRepo implements AuthRepo {
  state: State = {
    users: new Map(),
    sessions: new Map(),
    roles: new Map(),
    audit: [],
    head: 0,
    ownerRecovery: new Map(),
  };

  countUsers(storeId: string) {
    return Promise.resolve(
      [...this.state.users.values()].filter((u) => u.storeId === storeId).length,
    );
  }
  findUserByUsername(storeId: string, username: string) {
    const u = [...this.state.users.values()].find(
      (x) => x.storeId === storeId && x.username === username,
    );
    return Promise.resolve(u === undefined ? null : structuredClone(u));
  }
  findUserById(storeId: string, id: string) {
    const u = this.state.users.get(id);
    return Promise.resolve(u?.storeId === storeId ? structuredClone(u) : null);
  }
  listUsers(storeId: string) {
    return Promise.resolve(
      [...this.state.users.values()]
        .filter((u) => u.storeId === storeId)
        .map((u) => structuredClone(u)),
    );
  }
  insertUser(u: UserRecord) {
    if (
      [...this.state.users.values()].some(
        (x) => x.storeId === u.storeId && x.username === u.username,
      )
    ) {
      return Promise.reject(
        new AppError(ERROR_CODES.USER_USERNAME_TAKEN, 'Username already exists.'),
      );
    }
    this.state.users.set(u._id, structuredClone(u));
    return Promise.resolve();
  }
  updateUser(storeId: string, id: string, version: number, set: Partial<UserRecord>) {
    const u = this.state.users.get(id);
    if (u?.storeId !== storeId || u.version !== version) {
      return Promise.reject(new AppError(ERROR_CODES.CONFLICT, 'Changed by someone else.'));
    }
    this.state.users.set(id, { ...u, ...structuredClone(set), version: u.version + 1 });
    return Promise.resolve();
  }
  saveRole(_storeId: string, r: RoleInfo, _at: string, _by: string, create: boolean) {
    const id = roleId(r.name);
    if (create && this.state.roles.has(id)) {
      return Promise.reject(new AppError(ERROR_CODES.ROLE_NAME_TAKEN, 'Role exists.'));
    }
    if (!create && this.state.roles.get(id)?.system === true) return Promise.resolve();
    this.state.roles.set(id, { ...structuredClone(r), system: false });
    return Promise.resolve();
  }
  roles() {
    return Promise.resolve(new Map(this.state.roles));
  }
  syncSystemRoles() {
    for (const name of ROLE_NAMES) {
      this.state.roles.set(roleId(name), {
        name,
        permissions: [...ROLE_PERMISSIONS[name]],
        system: true,
      });
    }
    return Promise.resolve();
  }
  insertSession(s: SessionRecord) {
    this.state.sessions.set(s._id, structuredClone(s));
    return Promise.resolve();
  }
  findSession(storeId: string, id: string) {
    const s = this.state.sessions.get(id);
    return Promise.resolve(s?.storeId === storeId ? structuredClone(s) : null);
  }
  findSessionByTokenHash(storeId: string, tokenHash: string) {
    const s = [...this.state.sessions.values()].find(
      (x) => x.storeId === storeId && x.tokenHash === tokenHash,
    );
    return Promise.resolve(s === undefined ? null : structuredClone(s));
  }
  revokeSession(storeId: string, id: string, at: string) {
    const s = this.state.sessions.get(id);
    if (s?.storeId !== storeId || s.revokedAt !== null) return Promise.resolve(false);
    s.revokedAt = at;
    return Promise.resolve(true);
  }
  revokeUserSessions(storeId: string, userId: string, at: string) {
    let n = 0;
    for (const s of this.state.sessions.values()) {
      if (s.storeId === storeId && s.userId === userId && s.revokedAt === null) {
        s.revokedAt = at;
        n += 1;
      }
    }
    return Promise.resolve(n);
  }
  guardUsers() {
    return Promise.resolve(); // single-threaded: nothing to serialise
  }
  findOwnerRecovery(storeId: string) {
    const r = this.state.ownerRecovery.get(storeId);
    return Promise.resolve(r === undefined ? null : structuredClone(r));
  }
  insertOwnerRecovery(r: OwnerRecoveryRecord) {
    if (this.state.ownerRecovery.has(r.storeId)) {
      return Promise.reject(new AppError(ERROR_CODES.USER_SINGLE_OWNER, 'Owner exists.'));
    }
    this.state.ownerRecovery.set(r.storeId, structuredClone(r));
    return Promise.resolve();
  }
  rotateOwnerRecovery(
    storeId: string,
    expectedHash: string,
    next: { codeHash: string; createdAt: string; createdBy: string },
  ) {
    const r = this.state.ownerRecovery.get(storeId);
    if (r?.codeHash !== expectedHash) return Promise.resolve(false);
    this.state.ownerRecovery.set(storeId, { ...r, ...next, version: r.version + 1 });
    return Promise.resolve(true);
  }
  appendAudit(e: AuditInput) {
    const seq = this.state.head + 1;
    const prevHash = this.state.audit.at(-1)?.hash ?? GENESIS_HASH;
    const base = { ...structuredClone(e), _id: `audit-${String(seq)}`, seq };
    const entry: AuditEntry = { ...base, prevHash, hash: auditHash(prevHash, base) };
    this.state.audit.push(entry);
    this.state.head = seq;
    return Promise.resolve(entry);
  }
  auditHead() {
    return Promise.resolve(this.state.head);
  }
  async *auditEntries(storeId: string): AsyncGenerator<AuditEntry> {
    await Promise.resolve();
    for (const e of [...this.state.audit].sort((a, b) => a.seq - b.seq)) {
      if (e.storeId === storeId) yield structuredClone(e);
    }
  }
  async transaction<T>(fn: (repo: AuthRepo) => Promise<T>): Promise<T> {
    const snapshot = structuredClone(this.state);
    try {
      return await fn(this);
    } catch (e) {
      this.state = snapshot;
      throw e;
    }
  }
}

/** In-memory recovery kit: records sealed codes; a passphrase other than `passphrase` is wrong. */
export class MemoryKit implements RecoveryKitStore {
  codes: string[] = [];
  readonly passphrase: string;
  constructor(passphrase = 'test recovery passphrase') {
    this.passphrase = passphrase;
  }
  addOwnerCode(passphrase: string, code: string) {
    if (passphrase !== this.passphrase) {
      return Promise.reject(
        new AppError(ERROR_CODES.RECOVERY_PASSPHRASE_WRONG, 'Wrong recovery passphrase.'),
      );
    }
    this.codes.push(code);
    return Promise.resolve(() => {
      this.codes = this.codes.filter((c) => c !== code);
    });
  }
}
