import { createHash, randomBytes, randomUUID } from 'node:crypto';
import {
  PASSWORD_ONLY_PERMISSIONS,
  effectivePermissions,
  type Permission,
  type RoleName,
  type SessionTokens,
  type SessionUser,
  type UserView,
} from '@cafe-erp/contracts/auth';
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
  SecretHasher,
  SessionRecord,
  TokenIssuer,
  UserRecord,
} from './ports.ts';

/** Refresh tokens live one long shift (provisional default). */
export const REFRESH_HOURS = 12;

export const roleId = (name: RoleName) => `role:${name}`;
const sha256 = (s: string) => createHash('sha256').update(s).digest('hex');

/**
 * The authorized scope a use case receives (GLB-007): computed once per request from the user's
 * current roles, so a role change or deactivation takes effect on the next request.
 */
export interface Scope {
  userId: string;
  storeId: string;
  sessionId: string;
  method: 'password' | 'pin';
  roles: RoleName[];
  permissions: ReadonlySet<Permission>;
}

export interface AuthDeps {
  repo: AuthRepo;
  hasher: SecretHasher;
  tokens: TokenIssuer;
  storeId: string;
  clock?: () => Date;
  lockout?: LockoutPolicy;
}

const invalid = () =>
  new AppError(ERROR_CODES.AUTH_INVALID_CREDENTIALS, 'Wrong username or password.');

export class AuthService {
  private readonly repo: AuthRepo;
  private readonly storeId: string;
  private readonly now: () => Date;
  private readonly lockout: LockoutPolicy;

  private readonly d: AuthDeps;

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

  /** First run only: creates the owner and signs them in. Refused once any user exists. */
  async setupOwner(
    r: { username: string; displayName: string; password: string; pin?: string | undefined },
    terminalId: string,
  ): Promise<SessionTokens> {
    const at = this.now().toISOString();
    const user = await this.newUser(r, ['owner'], 'system', at);
    const tokens = await this.repo.transaction(async (tx) => {
      if ((await tx.countUsers(this.storeId)) > 0) {
        throw new AppError(ERROR_CODES.SETUP_ALREADY_DONE, 'Setup is already complete.');
      }
      await tx.insertUser(user);
      await this.audit(tx, 'system', 'user.create', user._id, {
        username: user.username,
        roles: ['owner'],
        via: 'setup',
      });
      return this.openSession(tx, user, 'password', terminalId, at);
    });
    return tokens;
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
      await this.d.hasher.verifyDummy(secret);
      await this.repo.transaction((tx) =>
        this.audit(tx, user?._id ?? 'anonymous', 'auth.login.failed', user?._id ?? 'unknown', {
          method,
          reason: user === null ? 'unknown-user' : !user.active ? 'inactive' : 'not-permitted',
          usernameHash: sha256(username).slice(0, 16),
        }),
      );
      throw invalid();
    }

    const ok = await this.d.hasher.verify(secret, encoded);
    if (ok && isLocked(user, now)) {
      // Revealed only to someone who knows the secret.
      await this.repo.transaction((tx) =>
        this.audit(tx, user._id, 'auth.login.locked', user._id, {
          method,
          lockedUntil: user.lockedUntil,
        }),
      );
      throw new AppError(
        ERROR_CODES.AUTH_LOCKED,
        `Account locked until ${user.lockedUntil ?? ''}.`,
      );
    }
    if (!ok && isLocked(user, now)) {
      // Audited, but not counted: a locked account's lock is not extended by more guesses.
      await this.repo.transaction((tx) =>
        this.audit(tx, user._id, 'auth.login.failed', user._id, { method, reason: 'locked' }),
      );
      throw invalid();
    }
    if (!ok) {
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
          method,
          reason: 'wrong-secret',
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

    return this.repo.transaction(async (tx) => {
      const fresh = (await tx.findUserById(this.storeId, user._id)) ?? user;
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
  }

  /** Rotates the refresh token: the old one is revoked; reusing it fails (11-SECURITY §6). */
  async refresh(refreshToken: string): Promise<SessionTokens> {
    const at = this.now().toISOString();
    return this.repo.transaction(async (tx) => {
      const s = await tx.findSessionByTokenHash(this.storeId, sha256(refreshToken));
      if (s === null || s.revokedAt !== null || Date.parse(s.expiresAt) <= Date.parse(at)) {
        throw new AppError(ERROR_CODES.AUTH_SESSION_EXPIRED, 'Session expired; sign in again.');
      }
      const user = await tx.findUserById(this.storeId, s.userId);
      if (user === null || !user.active) {
        throw new AppError(ERROR_CODES.AUTH_SESSION_EXPIRED, 'Session expired; sign in again.');
      }
      await tx.revokeSession(this.storeId, s._id, at);
      return this.openSession(tx, user, s.method, s.terminalId, at);
    });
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
    return (await this.repo.listUsers(this.storeId)).map((u) => this.view(u, roles));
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
    await this.assertCanGrant(scope, r.roles);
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
      const target = await tx.findUserById(this.storeId, id);
      if (target === null) throw new AppError(ERROR_CODES.USER_NOT_FOUND, 'User not found.');
      const roles = await tx.roles(this.storeId);
      // Nobody edits a user who holds permissions they do not hold themselves.
      for (const p of await this.permissionsOf(target, roles)) {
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
            'The store must keep at least one active owner.',
          );
        }
      }
      await tx.updateUser(this.storeId, id, target.version, set);
      await this.audit(
        tx,
        scope.userId,
        r.active === false ? 'user.deactivate' : 'user.update',
        id,
        {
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
      if (r === undefined)
        throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unknown role ${name}.`);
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
      expiresAt: new Date(Date.parse(at) + REFRESH_HOURS * 3_600_000).toISOString(),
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
    action: string,
    entityId: string,
    payload: Record<string, unknown>,
  ): Promise<void> {
    const e: AuditInput = {
      storeId: this.storeId,
      at: this.now().toISOString(),
      actorId,
      action,
      entityType: 'user',
      entityId,
      payload,
    };
    await tx.appendAudit(e);
  }
}
