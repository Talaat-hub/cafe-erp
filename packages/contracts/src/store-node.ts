import { z } from 'zod';
import { ERROR_CODES } from './errors.ts';

// Desktop main ↔ Store Node HTTP contract (TB-2, 03-ARCHITECTURE §5). Loopback only in v1.

export const STORE_NODE_API = { health: '/api/v1/health' } as const;

/** Default port from 03-ARCHITECTURE §11; provisioning may choose another. */
export const STORE_NODE_DEFAULT_PORT = 4780;

const errorCode = z.enum(Object.values(ERROR_CODES));

export const ErrorDetailSchema = z.strictObject({ path: z.string(), message: z.string() });

/** Typed error envelope (03-ARCHITECTURE §5.1). Never carries stack traces or secrets. */
export const ErrorEnvelope = z.strictObject({
  error: z.strictObject({
    code: errorCode,
    message: z.string(),
    details: z.array(ErrorDetailSchema).optional(),
    correlationId: z.string().min(1),
    retryable: z.boolean(),
  }),
});
export type ErrorEnvelope = z.infer<typeof ErrorEnvelope>;

/** `GET /api/v1/health` takes no query parameters; unknown ones are rejected (GLB-006). */
export const HealthQuery = z.strictObject({});

export const StoreHealth = z.strictObject({
  status: z.enum(['ok', 'maintenance']),
  /** Why the store is in maintenance; null when status is ok. Shown as the support code. */
  code: z
    .enum([ERROR_CODES.HEALTH_DB_DOWN, ERROR_CODES.HEALTH_STARTING, ERROR_CODES.DISK_LOW])
    .nullable(),
  db: z.enum(['up', 'down']),
  /** Free space on the data drive; `low` is a safe-stop (maintenance with DISK_LOW). */
  disk: z.strictObject({ status: z.enum(['ok', 'low']), freeMb: z.int().min(0) }),
  /** Last backup (OPS-003). A failed backup is loud but never stops sales. */
  backup: z.strictObject({
    status: z.enum(['ok', 'stale', 'failed', 'never']),
    lastAt: z.iso.datetime().nullable(),
    code: errorCode.nullable(),
  }),
  /** Audit hash chain verified at startup (ADR-007); `broken` never stops sales but is loud. */
  audit: z.enum(['ok', 'broken', 'unchecked']),
  /** Last applied migration id, or null before the first migration. */
  schemaVersion: z.string().min(1).nullable(),
  serviceVersion: z.string().min(1),
});
export type StoreHealth = z.infer<typeof StoreHealth>;

/** 32 random bytes, base64url: 43 characters. */
export const SERVICE_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** `client.json`, written by provisioning and read by the desktop main process only. */
export const StoreNodeClientConfig = z.strictObject({
  port: z.int().min(1024).max(65535),
  token: z.string().regex(SERVICE_TOKEN_PATTERN),
});
export type StoreNodeClientConfig = z.infer<typeof StoreNodeClientConfig>;
