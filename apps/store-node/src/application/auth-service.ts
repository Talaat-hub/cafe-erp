import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  ADMIN_ONLY_PERMISSIONS,
  MANAGER_LEVEL_PERMISSIONS,
  PASSWORD_ONLY_PERMISSIONS,
  ROLE_NAMES,
  type RoleInput,
  type RoleView,
  effectivePermissions,
  type OwnerRecoveryRequest,
  type Permission,
  type RoleName,
  type SessionTokens,
  type OwnerRecoveryResult,
  type SetupOwnerResult,
  type SessionUser,
  type UserView,
} from '@cafe-erp/contracts/auth';
import type { AuditedAction } from '@cafe-erp/contracts/audit';
import { ERROR_CODES } from '@cafe-erp/contracts/errors';
import {
  AFTER_SUCCESS,
  DEFAULT_LOCKOUT,
  afterFailure,
  isLocked,
  type LockoutPolicy,
} from '../domain/lockout.ts';
import { verifyChain, type ChainResult } from './audit-chain.ts';
import { AppError } from './errors.ts';
import type {
  AuditInput,
  AuthRepo,
  RecoveryKitStore,
  RoleInfo,
  SecretHasher,
  SessionRecord,
  TokenIssuer,
  UserRecord,
} from './ports.ts';

/** Refresh tokens live one long shift (provisional default). */
export const REFRESH_HOURS = 12;

export const roleId = (name: RoleName) => `role:${name}`;

/** 32 symbols without I, O, 0, 1; 256 is a multiple of 32, so `byte % 32` is unbiased. */
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** Break-glass owner recovery code: 24 symbols (120 bits) in groups of 4 (CR-004). */
export function newRecoveryCode(): string {
  const s = Array.from(randomBytes(24), (b) => CODE_ALPHABET.charAt(b % 32)).join('');
  return s.match(/.{4}/g)?.join('-') ?? s;
}

/** Actor id recorded when the recovery code, not a signed-in user, made a change. */
export const RECOVERY_ACTOR = 'owner-recovery';

/** CR-004: a store has exactly one owner; the role moves only by ownership transfer. */
const isAdmin = (scope: Scope) => scope.roles.includes('owner');

/** Manager-level and Admin-only rights stay with the Admin (Principal 2026-11-17). */
function assertBelowManager(permissions: readonly Permission[], name: string): void {
  const p = permissions.find(
    (x) => MANAGER_LEVEL_PERMISSIONS.includes(x) || ADMIN_ONLY_PERMISSIONS.includes(x),
  );
  if (p !== undefined) {
    throw new AppError(
      ERROR_CODES.AUTH_FORBIDDEN,
      `Only the Admin can give ${name} role rights such as ${p}.`,
    );
  }
}

function roleView(r: RoleInfo, users: number): RoleView {
  return {
    name: r.name,
    label: r.label ?? r.name,
    permissions: [...r.permissions].sort(),
    system: r.system === true,
    archived: r.archived === true,
    users,
  };
}

function assertNotGrantingOwner(roles: readonly RoleName[]): void {
  if (roles.includes('owner')) {
    throw new AppError(
      ERROR_CODES.USER_SINGLE_OWNER,
      'A store has exactly one owner. Use ownership transfer instead.',
    );
  }
}
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/**
 * The authorized scope a use case receives (GLB-007): computed once per request from the user's
 * current roles, so a role change or deactivation takes effect on the next request.
 */
export interface Scope {
  userId: string;
  storeId: string;
  sessionId: string;
  /** The terminal the session was opened on (receipt numbering, D-019). */
  terminalId: string;
  method: 'password' | 'pin';
  roles: RoleName[];
  permissions: ReadonlySet<Permission>;
}

export interface AuthDeps {
  repo: AuthRepo;
  hasher: SecretHasher;
  tokens: TokenIssuer;
  kit: RecoveryKitStore;
  storeId: string;
  clock?: () => Date;
  lockout?: LockoutPolicy;
}

/** One answer for every sign-in failure: wrong secret, unknown user, inactive or locked. */
export const INVALID_MESSAGE = 'Wrong username or password, or the account is locked for a while.';
const invalid = () => new AppError(ERROR_CODES.AUTH_INVALID_CREDENTIALS, INVALID_MESSAGE);

export class AuthService {
  private readonly repo: AuthRepo;
  private readonly storeId: string;
  private readonly now: () => Date;
  private readonly lockout: LockoutPolicy;

  private readonly d: AuthDeps;
  /** Kit writes run one at a time: the kit file is not transactional (see setupOwner). */
  private setupQueue: Promise<unknown> = Promise.resolve();

  constructor(d: AuthDeps) {
    this.d = d;
    this.repo = d.repo;
    this.storeId = d.storeId;
    this.now = d.clock ?? (() => new Date());
    this.lockout = d.lockout ?? DEFAULT_LOCKOUT;
  }

  // ---------- setup

  async setupRequired(): Promise<boolean> {
    return (await this.repo.countUsers(this.storeId)) === 0;
  }

  /**
   * First run only: creates the store's one owner and signs them in. Refused once any user exists.
   * Also issues the break-glass owner recovery code (CR-004): sealed into the recovery kit under
   * the recovery passphrase first (a wrong passphrase stops setup before anything is written),
   * stored here as a hash only, and returned once for the owner to write down.
   */
  /*
   * Serialized in this process so a losing setup never touches the kit: a later setup sees
   * SETUP_ALREADY_DONE first. Without it, a loser could overwrite or roll back the winner's code
   * in the kit. The database guard still stops a second owner from any other process.
   */
  setupOwner(...args: Parameters<AuthService['setupOwnerOnce']>): Promise<SetupOwnerResult> {
    return this.serial(() => this.setupOwnerOnce(...args));
  }

  /** Runs kit-writing operations one at a time (owner setup and recovery). */
  private serial<T>(f: () => Promise<T>): Promise<T> {
    const run = this.setupQueue.then(f);
    this.setupQueue = run.catch(() => undefined);
    return run;
  }

  private async setupOwnerOnce(
    r: {
      username: string;
      displayName: string;
      password: string;
      pin?: string | undefined;
      recoveryPassphrase: string;
    },
    terminalId: string,
  ): Promise<SetupOwnerResult> {
    if (!(await this.setupRequired())) {
      throw new AppError(ERROR_CODES.SETUP_ALREADY_DONE, 'Setup is already complete.');
    }
    const at = this.now().toISOString();
    const user = await this.newUser(r, ['owner'], 'system', at);
    const recoveryCode = newRecoveryCode();
    const codeHash = await this.d.hasher.hash(recoveryCode);
    const undoKit = await this.d.kit.addOwnerCode(r.recoveryPassphrase, recoveryCode);
    try {
      return { ...(await this.createOwner(user, codeHash, terminalId, at)), recoveryCode };
    } catch (e) {
      undoKit(); // the database refused (another process won): the kit keeps the winner's code
      throw e;
    }
  }

  private createOwner(
    user: UserRecord,
    codeHash: string,
    terminalId: string,
    at: string,
  ): Promise<SessionTokens> {
    return this.repo.transaction(async (tx) => {
      await tx.guardUsers(this.storeId); // two parallel setups conflict here instead of both winning
      if ((await tx.countUsers(this.storeId)) > 0) {
        throw new AppError(ERROR_CODES.SETUP_ALREADY_DONE, 'Setup is already complete.');
      }
      await tx.insertUser(user);
      await tx.insertOwnerRecovery({
        _id: `owner-recovery:${this.storeId}`,
        storeId: this.storeId,
        codeHash,
        createdAt: at,
        createdBy: user._id,
        version: 1,
      });
      await this.audit(tx, 'system', 'user.create', user._id, {
        username: user.username,
        roles: ['owner'],
        via: 'setup',
        recoveryCode: 'issued',
      });
      return this.openSession(tx, user, 'password', terminalId, at);
    });
  }

  // ---------- login, refresh, logout

  login(username: string, password: string, terminalId: string): Promise<SessionTokens> {
    return this.signIn(username, password, 'password', terminalId);
  }

  /** POS PIN login: only for users with a PIN who may sell (03-ARCHITECTURE §9). */
  loginPin(username: string, pin: string, terminalId: string): Promise<SessionTokens> {
    return this.signIn(username, pin, 'pin', terminalId);
  }

  private async signIn(
    username: string,
    secret: string,
    method: 'password' | 'pin',
    terminalId: string,
  ): Promise<SessionTokens> {
    const now = this.now();
    const at = now.toISOString();
    const user = await this.repo.findUserByUsername(this.storeId, username);
    const encoded = user === null ? null : method === 'pin' ? user.pinHash : user.passwordHash;
    const posAllowed =
      method === 'password' || (user !== null && (await this.permissionsOf(user)).has('sale.sell'));

    if (user === null || encoded === null || !user.active || !posAllowed) {
      // Same answer and similar time whether or not the user exists (USR-003: no enumeration).
      // The attempted username is not recorded: it may be a mistyped password.
      await this.d.hasher.verifyDummy(secret);
      await this.repo.transaction((tx) =>
        this.audit(tx, user?._id ?? 'anonymous', 'auth.login.failed', user?._id ?? 'unknown', {
          method,
          reason: user === null ? 'unknown-user' : !user.active ? 'inactive' : 'not-permitted',
        }),
      );
      throw invalid();
    }

    if (isLocked(user, now)) {
      // While locked, every answer is the same and nothing is counted: the lock is no oracle for
      // the right secret (security review 1.4 #1), and guessing does not extend it.
      await this.d.hasher.verifyDummy(secret);
      await this.repo.transaction((tx) =>
        this.audit(tx, user._id, 'auth.login.locked', user._id, { method }),
      );
      throw invalid();
    }

    const ok = await this.d.hasher.verify(secret, encoded);
    const outcome = await this.repo.transaction(async (tx) => {
      // Re-read inside the transaction: a parallel burst may have locked the account meanwhile.
      const fresh = (await tx.findUserById(this.storeId, user._id)) ?? user;
      if (isLocked(fresh, now)) {
        await this.audit(tx, user._id, 'auth.login.locked', user._id, { method });
        return null;
      }
      if (!ok) {
        const next = afterFailure(fresh, now, this.lockout);
        await tx.updateUser(this.storeId, fresh._id, fresh.version, {
          failedAttempts: next.failedAttempts,
          lockedUntil: next.lockedUntil,
          updatedAt: at,
          updatedBy: 'system',
        });
        await this.audit(tx, user._id, 'auth.login.failed', user._id, {
          method,
          reason: 'wrong-secret',
        });
        if (next.lockedNow) {
          await this.audit(tx, 'system', 'auth.lockout', user._id, {
            lockedUntil: next.lockedUntil,
            threshold: this.lockout.threshold,
          });
        }
        return null;
      }
      if (fresh.failedAttempts !== 0 || fresh.lockedUntil !== null) {
        await tx.updateUser(this.storeId, fresh._id, fresh.version, {
          ...AFTER_SUCCESS,
          updatedAt: at,
          updatedBy: 'system',
        });
      }
      await this.audit(tx, user._id, 'auth.login.succeeded', user._id, { method, terminalId });
      return this.openSession(tx, fresh, method, terminalId, at);
    });
    // Thrown after the transaction so the failure's audit entry is committed.
    if (outcome === null) throw invalid();
    return outcome;
  }

  /**
   * Rotates the refresh token (11-SECURITY §6). The new session keeps the original expiry, so
   * refreshing never extends a session beyond 12 hours. Presenting an already-rotated token means
   * it was copied: every session of that user is revoked and the reuse is audited.
   */
  async refresh(refreshToken: string): Promise<SessionTokens> {
    const at = this.now().toISOString();
    const expired = () =>
      new AppError(ERROR_CODES.AUTH_SESSION_EXPIRED, 'Session expired; sign in again.');
    const outcome = await this.repo.transaction(async (tx) => {
      const s = await tx.findSessionByTokenHash(this.storeId, sha256(refreshToken));
      if (s === null) return null;
      if (s.revokedAt !== null) {
        const n = await tx.revokeUserSessions(this.storeId, s.userId, at);
        await this.audit(tx, s.userId, 'auth.refresh.reuse', s.userId, {
          sessionId: s._id,
          revoked: n,
        });
        return null;
      }
      if (Date.parse(s.expiresAt) <= Date.parse(at)) return null;
      const user = await tx.findUserById(this.storeId, s.userId);
      if (user === null || !user.active) return null;
      await tx.revokeSession(this.storeId, s._id, at);
      return this.openSession(tx, user, s.method, s.terminalId, at, s.expiresAt);
    });
    if (outcome === null) throw expired();
    return outcome;
  }

  async logout(scope: Scope): Promise<void> {
    const at = this.now().toISOString();
    await this.repo.transaction(async (tx) => {
      await tx.revokeSession(this.storeId, scope.sessionId, at);
      await this.audit(tx, scope.userId, 'auth.logout', scope.userId, {});
    });
  }

  /** Access token → authorized scope. Checks the session and the user's current roles. */
  async authenticate(accessToken: string | undefined): Promise<Scope> {
    if (accessToken === undefined || accessToken === '') {
      throw new AppError(ERROR_CODES.AUTH_REQUIRED, 'Sign in first.');
    }
    const claims = await this.d.tokens.verify(accessToken);
    const s = await this.repo.findSession(this.storeId, claims.sid);
    const user = await this.repo.findUserById(this.storeId, claims.sub);
    if (
      s === null ||
      s.revokedAt !== null ||
      s.userId !== claims.sub ||
      user === null ||
      !user.active
    ) {
      throw new AppError(ERROR_CODES.AUTH_SESSION_EXPIRED, 'Session ended; sign in again.');
    }
    const roles = await this.repo.roles(this.storeId);
    return {
      userId: user._id,
      storeId: this.storeId,
      sessionId: s._id,
      terminalId: s.terminalId,
      method: s.method,
      roles: user.roleIds.flatMap((id) => {
        const r = roles.get(id);
        return r === undefined ? [] : [r.name];
      }),
      permissions: await this.permissionsOf(user, roles),
    };
  }

  /** Deny by default; administrative permissions also need a password session. */
  authorize(scope: Scope, permission: Permission): void {
    if (!scope.permissions.has(permission)) {
      throw new AppError(ERROR_CODES.AUTH_FORBIDDEN, 'You are not allowed to do this.');
    }
    if (scope.method === 'pin' && PASSWORD_ONLY_PERMISSIONS.includes(permission)) {
      throw new AppError(
        ERROR_CODES.AUTH_PASSWORD_REQUIRED,
        'Sign in with your password for this.',
      );
    }
  }

  async me(scope: Scope): Promise<SessionUser> {
    const user = await this.repo.findUserById(this.storeId, scope.userId);
    if (user === null) throw new AppError(ERROR_CODES.AUTH_SESSION_EXPIRED, 'Session ended.');
    return this.sessionUser(user, scope.method);
  }

  // ---------- users (USR-001)

  async listUsers(scope: Scope): Promise<UserView[]> {
    this.authorize(scope, 'users.manage');
    const roles = await this.repo.roles(this.storeId);
    const all = (await this.repo.listUsers(this.storeId)).map((u) => this.view(u, roles));
    // Principal 2026-11-17: a Manager never sees the Admin in the user list.
    return isAdmin(scope) ? all : all.filter((u) => !u.roles.includes('owner'));
  }

  async createUser(
    scope: Scope,
    r: {
      username: string;
      displayName: string;
      password: string;
      pin?: string | undefined;
      roles: RoleName[];
    },
  ): Promise<UserView> {
    this.authorize(scope, 'users.manage');
    await this.assertCanGrant(scope, r.roles); // escalation is refused first, as AUTH_FORBIDDEN
    assertNotGrantingOwner(r.roles);
    const at = this.now().toISOString();
    const user = await this.newUser(r, r.roles, scope.userId, at);
    await this.repo.transaction(async (tx) => {
      await tx.insertUser(user);
      await this.audit(tx, scope.userId, 'user.create', user._id, {
        username: user.username,
        roles: r.roles,
        hasPin: user.pinHash !== null,
      });
    });
    return this.view(user, await this.repo.roles(this.storeId));
  }

  async updateUser(
    scope: Scope,
    id: string,
    r: {
      displayName?: string | undefined;
      roles?: RoleName[] | undefined;
      active?: boolean | undefined;
      password?: string | undefined;
      pin?: string | undefined;
    },
  ): Promise<UserView> {
    this.authorize(scope, 'users.manage');
    if (r.roles !== undefined) await this.assertCanGrant(scope, r.roles);
    const at = this.now().toISOString();
    const set: Partial<UserRecord> = { updatedAt: at, updatedBy: scope.userId };
    if (r.displayName !== undefined) set.displayName = r.displayName;
    if (r.roles !== undefined) set.roleIds = r.roles.map(roleId);
    if (r.active !== undefined) set.active = r.active;
    if (r.password !== undefined) set.passwordHash = await this.d.hasher.hash(r.password);
    if (r.pin !== undefined) set.pinHash = await this.d.hasher.hash(r.pin);
    if (r.password !== undefined || r.active === true) Object.assign(set, AFTER_SUCCESS);

    const updated = await this.repo.transaction(async (tx) => {
      await tx.guardUsers(this.storeId); // owner count checks are not skewed by a parallel change
      const target = await tx.findUserById(this.storeId, id);
      if (target === null) throw new AppError(ERROR_CODES.USER_NOT_FOUND, 'User not found.');
      const roles = await tx.roles(this.storeId);
      const targetPermissions = await this.permissionsOf(target, roles);
      // CR-004 (R-032): only the owner resets another manager's password or PIN.
      if (
        (r.password !== undefined || r.pin !== undefined) &&
        id !== scope.userId &&
        targetPermissions.has('users.manage') &&
        !scope.roles.includes('owner')
      ) {
        throw new AppError(
          ERROR_CODES.AUTH_FORBIDDEN,
          "Only the owner can reset another manager's password or PIN.",
        );
      }
      if (!this.roleNames(target, roles).includes('owner')) assertNotGrantingOwner(r.roles ?? []);
      // Nobody edits a user who holds permissions they do not hold themselves.
      for (const p of targetPermissions) {
        if (!scope.permissions.has(p)) {
          throw new AppError(
            ERROR_CODES.AUTH_FORBIDDEN,
            'You cannot change a user with more rights than you.',
          );
        }
      }
      const willBeOwner = (r.roles ?? this.roleNames(target, roles)).includes('owner');
      const willBeActive = r.active ?? target.active;
      if (
        this.roleNames(target, roles).includes('owner') &&
        target.active &&
        (!willBeOwner || !willBeActive)
      ) {
        const owners = (await tx.listUsers(this.storeId)).filter(
          (u) => u.active && this.roleNames(u, roles).includes('owner'),
        );
        if (owners.length <= 1) {
          throw new AppError(
            ERROR_CODES.USER_LAST_OWNER,
            'The store must keep its owner. Use ownership transfer instead.',
          );
        }
      }
      await tx.updateUser(this.storeId, id, target.version, set);
      // A new password or PIN, or a deactivation, ends that user's sessions at once.
      const revoked =
        r.password !== undefined || r.pin !== undefined || r.active === false
          ? await tx.revokeUserSessions(this.storeId, id, at)
          : 0;
      await this.audit(
        tx,
        scope.userId,
        r.active === false ? 'user.deactivate' : 'user.update',
        id,
        {
          sessionsRevoked: revoked,
          fields: Object.keys(r).sort(),
          ...(r.roles === undefined
            ? {}
            : { rolesBefore: this.roleNames(target, roles), rolesAfter: r.roles }),
          ...(r.active === undefined ? {} : { active: r.active }),
        },
      );
      const after = await tx.findUserById(this.storeId, id);
      if (after === null) throw new AppError(ERROR_CODES.USER_NOT_FOUND, 'User not found.');
      return after;
    });
    return this.view(updated, await this.repo.roles(this.storeId));
  }

  // ---------- roles and own password (Phase 2.1, Principal 2026-11-17)

  async listRoles(scope: Scope): Promise<RoleView[]> {
    this.authorize(scope, 'users.manage');
    const roles = await this.repo.roles(this.storeId);
    const users = await this.repo.listUsers(this.storeId);
    return [...roles.entries()]
      .filter(([, r]) => isAdmin(scope) || r.name !== 'owner')
      .map(([id, r]) => roleView(r, users.filter((u) => u.active && u.roleIds.includes(id)).length))
      .sort((a, b) => Number(b.system) - Number(a.system) || a.name.localeCompare(b.name));
  }

  /** A role may hold only what its creator holds; a Manager never makes a Manager-level role. */
  private assertRolePermissions(scope: Scope, permissions: readonly Permission[]): void {
    for (const p of permissions) {
      if (!scope.permissions.has(p)) {
        throw new AppError(ERROR_CODES.AUTH_FORBIDDEN, `You cannot give ${p}.`);
      }
    }
    if (!isAdmin(scope)) assertBelowManager(permissions, 'this');
  }

  private async customRole(name: string): Promise<RoleInfo> {
    const r = (await this.repo.roles(this.storeId)).get(roleId(name));
    if (r === undefined) throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unknown role ${name}.`);
    if (r.system === true) {
      throw new AppError(ERROR_CODES.ROLE_SYSTEM, 'Built-in roles cannot be changed.');
    }
    return r;
  }

  async createRole(scope: Scope, r: RoleInput): Promise<RoleView> {
    this.authorize(scope, 'roles.manage');
    if ((ROLE_NAMES as readonly string[]).includes(r.name)) {
      throw new AppError(ERROR_CODES.ROLE_SYSTEM, 'That is a built-in role name.');
    }
    this.assertRolePermissions(scope, r.permissions);
    const role: RoleInfo = { ...r, system: false, archived: false };
    const at = this.now().toISOString();
    await this.repo.transaction(async (tx) => {
      await tx.saveRole(this.storeId, role, at, scope.userId, true);
      await this.audit(tx, scope.userId, 'role.create', roleId(r.name), { ...r }, 'role');
    });
    return roleView(role, 0);
  }

  async updateRole(scope: Scope, r: RoleInput): Promise<RoleView> {
    this.authorize(scope, 'roles.manage');
    const before = await this.customRole(r.name);
    if (!isAdmin(scope)) assertBelowManager(before.permissions, r.name);
    this.assertRolePermissions(scope, r.permissions);
    const role: RoleInfo = { ...r, system: false, archived: before.archived === true };
    const at = this.now().toISOString();
    await this.repo.transaction(async (tx) => {
      await tx.saveRole(this.storeId, role, at, scope.userId, false);
      await this.audit(
        tx,
        scope.userId,
        'role.update',
        roleId(r.name),
        { before: before.permissions, after: r.permissions, label: r.label },
        'role',
      );
      // Permissions changed: holders sign in again so their sessions carry the new rights.
      for (const u of await tx.listUsers(this.storeId)) {
        if (u.roleIds.includes(roleId(r.name))) {
          await tx.revokeUserSessions(this.storeId, u._id, at);
        }
      }
    });
    return roleView(role, 0);
  }

  /** Archived, never deleted (users' history keeps the name); refused while active users hold it. */
  async archiveRole(scope: Scope, name: string): Promise<RoleView> {
    this.authorize(scope, 'roles.manage');
    const before = await this.customRole(name);
    if (!isAdmin(scope)) assertBelowManager(before.permissions, name);
    const users = await this.repo.listUsers(this.storeId);
    if (users.some((u) => u.active && u.roleIds.includes(roleId(name)))) {
      throw new AppError(ERROR_CODES.ROLE_IN_USE, 'Active users still hold this role.');
    }
    const role: RoleInfo = { ...before, archived: true };
    const at = this.now().toISOString();
    await this.repo.transaction(async (tx) => {
      await tx.saveRole(this.storeId, role, at, scope.userId, false);
      await this.audit(tx, scope.userId, 'role.archive', roleId(name), {}, 'role');
    });
    return roleView(role, 0);
  }

  /** Every signed-in user may change their own password (Seller and Delivery included). */
  async changeOwnPassword(scope: Scope, currentPassword: string, newPassword: string) {
    const me = await this.repo.findUserById(this.storeId, scope.userId);
    if (me === null) throw new AppError(ERROR_CODES.AUTH_SESSION_EXPIRED, 'Session ended.');
    await this.reenterPassword(me, currentPassword, 'user.password.self');
    const passwordHash = await this.d.hasher.hash(newPassword);
    const at = this.now().toISOString();
    await this.repo.transaction(async (tx) => {
      const fresh = (await tx.findUserById(this.storeId, me._id)) ?? me;
      await tx.updateUser(this.storeId, me._id, fresh.version, {
        passwordHash,
        updatedAt: at,
        updatedBy: me._id,
      });
      // A credential change ends every session (security review 1.4 SR-2): sign in again.
      const revoked = await tx.revokeUserSessions(this.storeId, me._id, at);
      await this.audit(tx, me._id, 'user.password.self', me._id, { sessionsRevoked: revoked });
    });
    return {};
  }

  // ---------- ownership (CR-004): exactly one active owner per store

  /** The owner hands ownership to another active user, re-entering their password. */
  async transferOwnership(scope: Scope, toUserId: string, password: string): Promise<UserView> {
    this.authorize(scope, 'users.manage');
    if (!scope.roles.includes('owner')) {
      throw new AppError(ERROR_CODES.AUTH_FORBIDDEN, 'Only the owner can transfer ownership.');
    }
    const me = await this.repo.findUserById(this.storeId, scope.userId);
    if (me === null) throw new AppError(ERROR_CODES.USER_NOT_FOUND, 'User not found.');
    await this.reenterPassword(me, password, 'owner.transfer');
    const at = this.now().toISOString();
    const to = await this.repo.transaction((tx) =>
      this.moveOwnership(tx, toUserId, scope.userId, 'owner.transfer', at),
    );
    return this.view(to, await this.repo.roles(this.storeId));
  }

  /**
   * A password re-entered for a sensitive action counts toward the sign-in lockout exactly like a
   * sign-in (TD 2026-11-17): no separate, unlimited guessing path. Locked: refused, not counted.
   */
  private async reenterPassword(user: UserRecord, password: string, purpose: string) {
    const now = this.now();
    const at = now.toISOString();
    if (isLocked(user, now)) {
      await this.d.hasher.verifyDummy(password);
      throw invalid();
    }
    if (await this.d.hasher.verify(password, user.passwordHash)) return;
    await this.repo.transaction(async (tx) => {
      const fresh = (await tx.findUserById(this.storeId, user._id)) ?? user;
      const next = afterFailure(fresh, now, this.lockout);
      await tx.updateUser(this.storeId, fresh._id, fresh.version, {
        failedAttempts: next.failedAttempts,
        lockedUntil: next.lockedUntil,
        updatedAt: at,
        updatedBy: 'system',
      });
      await this.audit(tx, user._id, 'auth.login.failed', user._id, {
        method: 'password',
        reason: 'wrong-secret',
        purpose,
      });
      if (next.lockedNow) {
        await this.audit(tx, 'system', 'auth.lockout', user._id, {
          lockedUntil: next.lockedUntil,
          threshold: this.lockout.threshold,
        });
      }
    });
    throw invalid();
  }

  /**
   * Break-glass (CR-004): the owner recovery code resets the owner's password or transfers
   * ownership. It is not an account and opens no session. Every use, failed or not, is audited.
   * Single use (TD 2026-11-17): a successful use replaces the code and seals the new one into a
   * new kit under the recovery passphrase; the new code is returned to be shown once.
   */
  recoverOwner(r: OwnerRecoveryRequest): Promise<OwnerRecoveryResult> {
    return this.serial(() => this.recoverOwnerOnce(r));
  }

  private async recoverOwnerOnce(r: OwnerRecoveryRequest): Promise<OwnerRecoveryResult> {
    const at = this.now().toISOString();
    const rec = await this.repo.findOwnerRecovery(this.storeId);
    if (rec === null) await this.d.hasher.verifyDummy(r.recoveryCode);
    const ok = rec !== null && (await this.d.hasher.verify(r.recoveryCode, rec.codeHash));
    const failed = async (reason: string) => {
      await this.repo.transaction((tx) =>
        this.audit(tx, RECOVERY_ACTOR, 'owner.recovery.failed', 'owner', {
          action: r.action,
          reason,
        }),
      );
      return new AppError(ERROR_CODES.AUTH_INVALID_CREDENTIALS, 'Wrong recovery code.');
    };
    if (!ok) throw await failed('wrong-code');
    const recoveryCode = newRecoveryCode();
    const codeHash = await this.d.hasher.hash(recoveryCode);
    const passwordHash =
      r.action === 'reset-password' ? await this.d.hasher.hash(r.newPassword) : null;
    let undoKit: () => void;
    try {
      undoKit = await this.d.kit.addOwnerCode(r.recoveryPassphrase, recoveryCode);
    } catch (e) {
      await failed('wrong-passphrase');
      throw e;
    }
    try {
      await this.repo.transaction(async (tx) => {
        const rotated = await tx.rotateOwnerRecovery(this.storeId, rec.codeHash, {
          codeHash,
          createdAt: at,
          createdBy: RECOVERY_ACTOR,
        });
        if (!rotated)
          throw new AppError(ERROR_CODES.AUTH_INVALID_CREDENTIALS, 'Code already used.');
        if (r.action === 'transfer') {
          await this.moveOwnership(tx, r.toUserId, RECOVERY_ACTOR, 'owner.recovery.transfer', at);
          return;
        }
        await tx.guardUsers(this.storeId);
        const owner = await this.currentOwner(tx);
        await tx.updateUser(this.storeId, owner._id, owner.version, {
          passwordHash: passwordHash ?? owner.passwordHash,
          ...AFTER_SUCCESS,
          updatedAt: at,
          updatedBy: RECOVERY_ACTOR,
        });
        const revoked = await tx.revokeUserSessions(this.storeId, owner._id, at);
        await this.audit(tx, RECOVERY_ACTOR, 'owner.recovery.reset', owner._id, {
          sessionsRevoked: revoked,
          codeRotated: true,
        });
      });
    } catch (e) {
      undoKit();
      throw e;
    }
    return { recoveryCode };
  }

  private async currentOwner(tx: AuthRepo): Promise<UserRecord> {
    const roles = await tx.roles(this.storeId);
    const owner = (await tx.listUsers(this.storeId)).find(
      (u) => u.active && this.roleNames(u, roles).includes('owner'),
    );
    if (owner === undefined) throw new AppError(ERROR_CODES.USER_NOT_FOUND, 'No active owner.');
    return owner;
  }

  /** The new owner holds only the owner role; the old owner becomes a manager. Both sign in again. */
  private async moveOwnership(
    tx: AuthRepo,
    toUserId: string,
    actorId: string,
    action: 'owner.transfer' | 'owner.recovery.transfer',
    at: string,
  ): Promise<UserRecord> {
    await tx.guardUsers(this.storeId);
    const owner = await this.currentOwner(tx);
    const target = await tx.findUserById(this.storeId, toUserId);
    if (target === null || !target.active) {
      throw new AppError(ERROR_CODES.USER_NOT_FOUND, 'User not found or inactive.');
    }
    if (target._id === owner._id) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'That user is already the owner.');
    }
    const stamp = { updatedAt: at, updatedBy: actorId };
    await tx.updateUser(this.storeId, owner._id, owner.version, {
      roleIds: [roleId('manager')],
      ...stamp,
    });
    await tx.updateUser(this.storeId, target._id, target.version, {
      roleIds: [roleId('owner')],
      ...stamp,
    });
    const revoked =
      (await tx.revokeUserSessions(this.storeId, owner._id, at)) +
      (await tx.revokeUserSessions(this.storeId, target._id, at));
    await this.audit(tx, actorId, action, target._id, {
      from: owner._id,
      to: target._id,
      sessionsRevoked: revoked,
      ...(action === 'owner.recovery.transfer' ? { codeRotated: true } : {}),
    });
    const after = await tx.findUserById(this.storeId, target._id);
    if (after === null) throw new AppError(ERROR_CODES.USER_NOT_FOUND, 'User not found.');
    return after;
  }

  // ---------- audit (AUD-001)

  async verifyAudit(scope: Scope): Promise<ChainResult> {
    this.authorize(scope, 'audit.read');
    return this.verifyAuditInternal();
  }

  /** Startup check (ADR-007); no scope: the Store Node itself runs it. */
  async verifyAuditInternal(): Promise<ChainResult> {
    return verifyChain(
      this.repo.auditEntries(this.storeId),
      await this.repo.auditHead(this.storeId),
    );
  }

  // ---------- helpers

  private async newUser(
    r: { username: string; displayName: string; password: string; pin?: string | undefined },
    roles: RoleName[],
    by: string,
    at: string,
  ): Promise<UserRecord> {
    return {
      _id: randomUUID(),
      storeId: this.storeId,
      username: r.username,
      displayName: r.displayName,
      passwordHash: await this.d.hasher.hash(r.password),
      pinHash: r.pin === undefined ? null : await this.d.hasher.hash(r.pin),
      roleIds: roles.map(roleId),
      active: true,
      failedAttempts: 0,
      lockedUntil: null,
      createdAt: at,
      createdBy: by,
      updatedAt: at,
      updatedBy: by,
      version: 1,
    };
  }

  /** Privilege escalation guard: a user may grant only roles within their own permissions. */
  private async assertCanGrant(scope: Scope, roles: RoleName[]): Promise<void> {
    const all = await this.repo.roles(this.storeId);
    for (const name of roles) {
      const r = all.get(roleId(name));
      if (r === undefined || r.archived === true)
        throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unknown role ${name}.`);
      // A Manager never creates another Manager (Principal 2026-11-17).
      if (!isAdmin(scope)) assertBelowManager(r.permissions, name);
      for (const p of r.permissions) {
        if (!scope.permissions.has(p)) {
          throw new AppError(ERROR_CODES.AUTH_FORBIDDEN, `You cannot grant the ${name} role.`);
        }
      }
    }
  }

  private roleNames(u: UserRecord, roles: Map<string, { name: RoleName }>): RoleName[] {
    return u.roleIds.flatMap((id) => {
      const r = roles.get(id);
      return r === undefined ? [] : [r.name];
    });
  }

  private async permissionsOf(
    u: UserRecord,
    roles?: Map<string, { name: RoleName; permissions: Permission[] }>,
  ): Promise<Set<Permission>> {
    const all = roles ?? (await this.repo.roles(this.storeId));
    return effectivePermissions(u.roleIds.flatMap((id) => all.get(id)?.permissions ?? []));
  }

  private async sessionUser(u: UserRecord, method: 'password' | 'pin'): Promise<SessionUser> {
    const roles = await this.repo.roles(this.storeId);
    return {
      userId: u._id,
      username: u.username,
      displayName: u.displayName,
      roles: this.roleNames(u, roles),
      permissions: [...(await this.permissionsOf(u, roles))].sort(),
      method,
    };
  }

  private view(u: UserRecord, roles: Map<string, { name: RoleName }>): UserView {
    return {
      userId: u._id,
      username: u.username,
      displayName: u.displayName,
      roles: this.roleNames(u, roles),
      active: u.active,
      hasPin: u.pinHash !== null,
      locked: isLocked(u, this.now()),
    };
  }

  private async openSession(
    tx: AuthRepo,
    user: UserRecord,
    method: 'password' | 'pin',
    terminalId: string,
    at: string,
    expiresAt: string = new Date(Date.parse(at) + REFRESH_HOURS * 3_600_000).toISOString(),
  ): Promise<SessionTokens> {
    const refreshToken = randomBytes(32).toString('base64url');
    const s: SessionRecord = {
      _id: randomUUID(),
      storeId: this.storeId,
      userId: user._id,
      tokenHash: sha256(refreshToken),
      method,
      terminalId,
      createdAt: at,
      expiresAt,
      revokedAt: null,
    };
    await tx.insertSession(s);
    const access = await this.d.tokens.sign({ sub: user._id, sid: s._id, amr: method });
    return {
      accessToken: access.token,
      refreshToken,
      accessExpiresAt: access.expiresAt,
      user: await this.sessionUser(user, method),
    };
  }

  private async audit(
    tx: AuthRepo,
    actorId: string,
    action: AuditedAction,
    entityId: string,
    payload: Record<string, unknown>,
    entityType = 'user',
  ): Promise<void> {
    const e: AuditInput = {
      storeId: this.storeId,
      at: this.now().toISOString(),
      actorId,
      action,
      entityType,
      entityId,
      payload,
    };
    await tx.appendAudit(e);
  }
}
