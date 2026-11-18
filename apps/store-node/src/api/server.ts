import { createHash, randomUUID, timingSafeEqual } from 'node:crypto';
import type { Writable } from 'node:stream';
import Fastify, { type FastifyInstance, type FastifyReply, type FastifyRequest } from 'fastify';
import { ERROR_CODES, type ErrorCode, type ErrorDetail } from '@cafe-erp/contracts/errors';
import {
  HealthQuery,
  STORE_NODE_API,
  type ErrorEnvelope,
  type StoreHealth,
} from '@cafe-erp/contracts/store-node';
import type { AuthService } from '../application/auth-service.ts';
import { AppError } from '../application/errors.ts';
import { LoginRateLimiter, registerAuthRoutes, STATUS_OF } from './auth-routes.ts';
import type { OpHandlers } from './ops-routes.ts';

export interface ServerOptions {
  /** The port this server listens on; part of the Host allowlist. */
  port: number;
  /** SHA-256 (hex) of the per-install bearer token. The token itself is never stored here. */
  tokenSha256: string;
  getHealth: () => Promise<StoreHealth>;
  /** JSON log destination (rotating file in production); no logging when absent. */
  logStream?: Writable;
  /** Users, sessions and audit (Slice 1.4); without it only health is served. */
  auth?: AuthService;
  /** Why user routes are unavailable right now, or null (see registerAuthRoutes). */
  unavailable?: () => ErrorCode | null;
  /** Business operations (Phase 2+); needs `auth`. */
  ops?: Partial<OpHandlers>;
  /** Sign-in rate limiter; tests pass one with a fixed clock. */
  loginLimiter?: LoginRateLimiter;
}

/** Pino redaction paths (11-SECURITY §13.1): tokens, passwords, keys never reach a log line. */
export const LOG_REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers["x-cafe-user-token"]',
  'req.headers.cookie',
  '*.password',
  '*.pin',
  '*.refreshToken',
  '*.accessToken',
  '*.newPassword',
  '*.recoveryCode',
  '*.recoveryPassphrase',
  '*.pwd',
  '*.token',
  '*.backupKey',
  '*.key',
];

/** Requests are tiny in v1; anything bigger is hostile or a bug. */
export const BODY_LIMIT_BYTES = 16 * 1024;

function sha256(text: string): Buffer {
  return createHash('sha256').update(text).digest();
}

function sendError(
  req: FastifyRequest,
  reply: FastifyReply,
  status: number,
  code: ErrorCode,
  message: string,
  details?: ErrorDetail[],
): FastifyReply {
  const body: ErrorEnvelope = {
    error: {
      code,
      message,
      ...(details === undefined ? {} : { details }),
      correlationId: req.id,
      retryable: status === 503,
    },
  };
  return reply.code(status).send(body);
}

/**
 * TB-2 (03-ARCHITECTURE §4): loopback only, Host allowlist (DNS-rebinding defence), no browser
 * Origin, per-install bearer token. One undifferentiated rejection so a caller learns nothing
 * about which check failed.
 */
function isAuthorized(req: FastifyRequest, opts: ServerOptions): boolean {
  const allowedHosts = [`127.0.0.1:${String(opts.port)}`, `localhost:${String(opts.port)}`];
  if (!allowedHosts.includes(req.headers.host ?? '')) return false;
  if (req.headers.origin !== undefined) return false;
  const auth = req.headers.authorization ?? '';
  if (!auth.startsWith('Bearer ')) return false;
  const expected = Buffer.from(opts.tokenSha256, 'hex');
  return expected.length === 32 && timingSafeEqual(sha256(auth.slice(7)), expected);
}

export function buildServer(opts: ServerOptions): FastifyInstance {
  const app = Fastify({
    bodyLimit: BODY_LIMIT_BYTES,
    genReqId: () => randomUUID(),
    logger:
      opts.logStream === undefined
        ? false
        : {
            stream: opts.logStream,
            // No hostname in log lines: logs end up in support bundles.
            base: { pid: process.pid },
            redact: { paths: LOG_REDACT_PATHS, censor: '[redacted]' },
          },
  });

  app.addHook('onRequest', async (req, reply) => {
    if (!isAuthorized(req, opts)) {
      return sendError(req, reply, 401, ERROR_CODES.STORE_NODE_UNAUTHORIZED, 'Unauthorized.');
    }
    return undefined;
  });

  app.get(STORE_NODE_API.health, async (req, reply) => {
    const query = HealthQuery.safeParse(req.query);
    if (!query.success) {
      return sendError(
        req,
        reply,
        400,
        ERROR_CODES.VALIDATION_ERROR,
        'Invalid request.',
        query.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      );
    }
    const health = await opts.getHealth();
    return reply.code(health.status === 'ok' ? 200 : 503).send(health);
  });

  if (opts.auth !== undefined) {
    registerAuthRoutes(app, opts.auth, opts.unavailable, opts.loginLimiter, opts.ops);
  }

  app.setNotFoundHandler((req, reply) =>
    sendError(req, reply, 404, ERROR_CODES.ROUTE_NOT_FOUND, 'Not found.'),
  );

  // Never leak stack traces or internal messages (11-SECURITY §4).
  app.setErrorHandler((err: { statusCode?: number }, req, reply) => {
    if (err instanceof AppError) {
      const mapped = STATUS_OF[err.code];
      if (mapped !== undefined) {
        return sendError(req, reply, mapped, err.code, err.message, err.details);
      }
    }
    // The database went away mid-request: a maintenance answer, not an internal error.
    const name = (err as { name?: string }).name ?? '';
    if (/^Mongo(ServerSelection|Network|NotConnected|Topology)/.test(name)) {
      return sendError(
        req,
        reply,
        503,
        ERROR_CODES.HEALTH_DB_DOWN,
        'The database is not available.',
      );
    }
    const status = err.statusCode ?? 500;
    if (status >= 400 && status < 500) {
      return sendError(req, reply, status, ERROR_CODES.VALIDATION_ERROR, 'Invalid request.');
    }
    req.log.error({ err }, 'unhandled error');
    return sendError(req, reply, 500, ERROR_CODES.INTERNAL_ERROR, 'Internal error.');
  });

  return app;
}
