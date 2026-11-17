import type { Permission, RoleName } from '@cafe-erp/contracts/auth';

// Repository and service ports for Slice 1.4. The application layer depends only on these; the
// MongoDB implementation lives in infrastructure, an in-memory one in the tests.

export interface UserRecord {
  _id: string;
  storeId: string;
  username: string;
  displayName: string;
  passwordHash: string;
  pinHash: string | null;
  roleIds: string[];
  active: boolean;
  failedAttempts: number;
  lockedUntil: string | null;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
  version: number;
}

export interface SessionRecord {
  _id: string;
  storeId: string;
  userId: string;
  tokenHash: string;
  method: 'password' | 'pin';
  terminalId: string;
  createdAt: string;
  expiresAt: string;
  revokedAt: string | null;
}

/** The store's break-glass owner recovery code: its Argon2id hash only (CR-004). */
export interface OwnerRecoveryRecord {
  _id: string;
  storeId: string;
  codeHash: string;
  createdAt: string;
  createdBy: string;
  version: number;
}

export interface AuditInput {
  storeId: string;
  at: string;
  actorId: string;
  action: string;
  entityType: string;
  entityId: string;
  payload: Record<string, unknown>;
}

export interface AuditEntry extends AuditInput {
  _id: string;
  seq: number;
  prevHash: string;
  hash: string;
}

export interface RoleInfo {
  name: RoleName;
  permissions: Permission[];
  label?: string | undefined;
  system?: boolean | undefined;
  archived?: boolean | undefined;
}

export interface AuthRepo {
  countUsers(storeId: string): Promise<number>;
  findUserByUsername(storeId: string, username: string): Promise<UserRecord | null>;
  findUserById(storeId: string, id: string): Promise<UserRecord | null>;
  listUsers(storeId: string): Promise<UserRecord[]>;
  /** Throws USER_USERNAME_TAKEN on a duplicate username. */
  insertUser(u: UserRecord): Promise<void>;
  /** Optimistic concurrency: throws CONFLICT when `version` no longer matches. */
  updateUser(storeId: string, id: string, version: number, set: Partial<UserRecord>): Promise<void>;
  /** Roles of the store keyed by id, as stored (permissions are data). */
  roles(storeId: string): Promise<Map<string, RoleInfo>>;
  /** Inserts (ROLE_NAME_TAKEN on a duplicate) or updates a custom role; never a system role. */
  saveRole(storeId: string, r: RoleInfo, at: string, by: string, create: boolean): Promise<void>;
  /** Creates or refreshes the system roles from the contract matrix. */
  syncSystemRoles(storeId: string, at: string): Promise<void>;
  insertSession(s: SessionRecord): Promise<void>;
  findSession(storeId: string, id: string): Promise<SessionRecord | null>;
  findSessionByTokenHash(storeId: string, tokenHash: string): Promise<SessionRecord | null>;
  /** Revokes every live session of a user; returns how many. */
  revokeUserSessions(storeId: string, userId: string, at: string): Promise<number>;
  /**
   * Inside a transaction: touches a per-store guard document so two transactions that read the
   * user list and then write different users (setup, last owner) conflict instead of both winning.
   */
  guardUsers(storeId: string): Promise<void>;
  /** Returns false when the session was already revoked (it never "un-revokes"). */
  revokeSession(storeId: string, id: string, at: string): Promise<boolean>;
  findOwnerRecovery(storeId: string): Promise<OwnerRecoveryRecord | null>;
  /** Stores the store's one recovery-code hash; a second insert is USER_SINGLE_OWNER. */
  insertOwnerRecovery(r: OwnerRecoveryRecord): Promise<void>;
  /** Replaces the hash only if it is still `expectedHash` (single use under races). */
  rotateOwnerRecovery(
    storeId: string,
    expectedHash: string,
    next: { codeHash: string; createdAt: string; createdBy: string },
  ): Promise<boolean>;
  /** Appends to the per-store hash chain inside the current transaction. */
  appendAudit(e: AuditInput): Promise<AuditEntry>;
  /** Last sequence number handed out by the chain counter (0 when empty). */
  auditHead(storeId: string): Promise<number>;
  /** Audit entries of a store in `seq` order. */
  auditEntries(storeId: string): AsyncIterable<AuditEntry>;
  /** Runs `fn` atomically (GLB-003); retried on transient conflicts. */
  transaction<T>(fn: (repo: AuthRepo) => Promise<T>): Promise<T>;
}

/** The recovery kit file on this machine (11-SECURITY §11.2, CR-004). */
export interface RecoveryKitStore {
  /**
   * Seals the owner recovery code into the kit under the recovery passphrase. The passphrase
   * must open the kit's backup key and that key must be this machine's, else
   * RECOVERY_PASSPHRASE_WRONG and nothing is written. Returns an undo that restores the old kit.
   */
  addOwnerCode(passphrase: string, code: string): Promise<() => void>;
}

export interface SecretHasher {
  hash(secret: string): Promise<string>;
  verify(secret: string, encoded: string): Promise<boolean>;
  /** Spends the same time as a real verification (no user enumeration by timing). */
  verifyDummy(secret: string): Promise<void>;
}

export interface AccessClaims {
  sub: string;
  sid: string;
  amr: 'password' | 'pin';
}

export interface TokenIssuer {
  sign(c: AccessClaims): Promise<{ token: string; expiresAt: string }>;
  /** Throws AUTH_SESSION_EXPIRED when expired, AUTH_REQUIRED when invalid. */
  verify(token: string): Promise<AccessClaims>;
}
