import type { FastifyInstance, FastifyRequest } from 'fastify';
import type { z } from 'zod';
import {
  AuditVerification,
  CreateUserRequest,
  LoginRequest,
  PinLoginRequest,
  RefreshRequest,
  OwnerRecoveryRequest,
  OwnerTransferRequest,
  SetupOwnerRequest,
  UpdateUserRequest,
} from '@cafe-erp/contracts/auth';
import { ERROR_CODES, type ErrorCode } from '@cafe-erp/contracts/errors';
import type { AuthService, Scope } from '../application/auth-service.ts';
import { AppError } from '../application/errors.ts';
import { registerOpRoutes, type OpHandlers } from './ops-routes.ts';

/** The user's access token travels beside the service token (which stays in Authorization). */
export const USER_TOKEN_HEADER = 'x-cafe-user-token';
export const TERMINAL_HEADER = 'x-cafe-terminal';

export const AUTH_API = {
  setup: '/api/v1/setup',
  setupOwner: '/api/v1/setup/owner',
  login: '/api/v1/auth/login',
  pin: '/api/v1/auth/pin',
  refresh: '/api/v1/auth/refresh',
  logout: '/api/v1/auth/logout',
  me: '/api/v1/auth/me',
  users: '/api/v1/users',
  auditVerify: '/api/v1/audit/verify',
  ownerTransfer: '/api/v1/owner/transfer',
  ownerRecovery: '/api/v1/owner/recovery',
} as const;

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const r = schema.safeParse(value ?? {});
  if (!r.success) {
    throw new AppError(
      ERROR_CODES.VALIDATION_ERROR,
      'Invalid request.',
      r.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
    );
  }
  return r.data;
}

/**
 * Sign-in rate limit (11-SECURITY §4): per username and overall, per minute. Lockout already
 * stops guessing one account; this stops spraying many accounts. In memory: single Store Node.
 */
export class LoginRateLimiter {
  private window = 0;
  private counts = new Map<string, number>();
  private readonly perUser: number;
  private readonly overall: number;
  private readonly now: () => number;
  constructor(perUser = 10, overall = 60, now: () => number = () => Date.now()) {
    this.perUser = perUser;
    this.overall = overall;
    this.now = now;
  }
  check(username: string): void {
    const w = Math.floor(this.now() / 60_000);
    if (w !== this.window) {
      this.window = w;
      this.counts.clear();
    }
    const u = (this.counts.get(`u:${username}`) ?? 0) + 1;
    const all = (this.counts.get('*') ?? 0) + 1;
    this.counts.set(`u:${username}`, u);
    this.counts.set('*', all);
    if (u > this.perUser || all > this.overall) {
      throw new AppError(ERROR_CODES.RATE_LIMITED, 'Too many sign-in attempts. Wait a minute.');
    }
  }
}

function terminalOf(req: FastifyRequest): string {
  const t = req.headers[TERMINAL_HEADER];
  return typeof t === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(t) ? t : 'local';
}

export function registerAuthRoutes(
  root: FastifyInstance,
  auth: AuthService,
  /** Why user routes are unavailable right now (starting, disk full), or null. */
  unavailable: () => ErrorCode | null = () => null,
  limiter = new LoginRateLimiter(),
  /** Business operations (Phase 2+), behind the same maintenance check. */
  ops?: Partial<OpHandlers>,
): void {
  void root.register((app, _opts, done) => {
    app.addHook('preHandler', (_req, _reply, next) => {
      const code = unavailable();
      next(
        code === null
          ? undefined
          : new AppError(code, 'The store is in maintenance. Try again shortly.'),
      );
    });
    routes(app, auth, limiter);
    if (ops !== undefined) {
      registerOpRoutes(app, auth, ops, (req) => {
        const t = req.headers[USER_TOKEN_HEADER];
        return typeof t === 'string' ? t : undefined;
      });
    }
    done();
  });
}

function routes(app: FastifyInstance, auth: AuthService, limiter: LoginRateLimiter): void {
  const scope = (req: FastifyRequest): Promise<Scope> => {
    const t = req.headers[USER_TOKEN_HEADER];
    return auth.authenticate(typeof t === 'string' ? t : undefined);
  };

  app.get(AUTH_API.setup, async () => ({ setupRequired: await auth.setupRequired() }));

  app.post(AUTH_API.setupOwner, async (req) => {
    const r = parse(SetupOwnerRequest, req.body);
    limiter.check(r.username);
    return auth.setupOwner(r, terminalOf(req));
  });

  app.post(AUTH_API.login, async (req) => {
    const r = parse(LoginRequest, req.body);
    limiter.check(r.username);
    return auth.login(r.username, r.password, terminalOf(req));
  });

  app.post(AUTH_API.pin, async (req) => {
    const r = parse(PinLoginRequest, req.body);
    limiter.check(r.username);
    return auth.loginPin(r.username, r.pin, terminalOf(req));
  });

  app.post(AUTH_API.refresh, async (req) =>
    auth.refresh(parse(RefreshRequest, req.body).refreshToken),
  );

  app.post(AUTH_API.logout, async (req, reply) => {
    await auth.logout(await scope(req));
    return reply.code(204).send();
  });

  app.get(AUTH_API.me, async (req) => auth.me(await scope(req)));

  app.get(AUTH_API.users, async (req) => auth.listUsers(await scope(req)));

  app.post(AUTH_API.users, async (req, reply) => {
    const s = await scope(req);
    const view = await auth.createUser(s, parse(CreateUserRequest, req.body));
    return reply.code(201).send(view);
  });

  app.patch<{ Params: { id: string } }>(`${AUTH_API.users}/:id`, async (req) => {
    const s = await scope(req);
    return auth.updateUser(s, req.params.id, parse(UpdateUserRequest, req.body));
  });

  app.post(AUTH_API.ownerTransfer, async (req) => {
    const s = await scope(req);
    const r = parse(OwnerTransferRequest, req.body);
    return auth.transferOwnership(s, r.toUserId, r.password);
  });

  // Break-glass (CR-004): no user session; the recovery code is the credential, so it shares
  // the sign-in rate limit.
  app.post(AUTH_API.ownerRecovery, async (req) => {
    const r = parse(OwnerRecoveryRequest, req.body);
    limiter.check('owner-recovery');
    return auth.recoverOwner(r);
  });

  app.get(AUTH_API.auditVerify, async (req) => {
    const r = await auth.verifyAudit(await scope(req));
    return AuditVerification.parse(r);
  });
}

/** HTTP status for each typed error the API can return. */
export const STATUS_OF: Partial<Record<string, number>> = {
  VALIDATION_ERROR: 400,
  ROUTE_NOT_FOUND: 404,
  AUTH_INVALID_CREDENTIALS: 401,
  AUTH_REQUIRED: 401,
  AUTH_SESSION_EXPIRED: 401,
  AUTH_FORBIDDEN: 403,
  AUTH_PASSWORD_REQUIRED: 403,
  USER_NOT_FOUND: 404,
  USER_USERNAME_TAKEN: 409,
  USER_LAST_OWNER: 409,
  USER_SINGLE_OWNER: 409,
  ROLE_NAME_TAKEN: 409,
  ROLE_IN_USE: 409,
  ROLE_SYSTEM: 409,
  CATALOG_IN_USE: 409,
  CATALOG_DUPLICATE: 409,
  NOT_FOUND: 404,
  STOCK_NEGATIVE: 409,
  BACKUP_KEY_INVALID: 409, // owner setup: the recovery kit is not on this machine
  RECOVERY_PASSPHRASE_WRONG: 400,
  SETUP_ALREADY_DONE: 409,
  CONFLICT: 409,
  AUTH_LOCKED: 423,
  RATE_LIMITED: 429,
  HEALTH_STARTING: 503,
  HEALTH_DB_DOWN: 503,
  DISK_LOW: 503,
};
