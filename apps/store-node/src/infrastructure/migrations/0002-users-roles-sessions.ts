// Frozen copies of the Slice 1.4 lists: this migration is applied and must never change
// (its checksum covers them). Later role and permission changes are migration 0004.
const ROLE_NAMES = [
  'owner',
  'manager',
  'cashier',
  'barista',
  'storekeeper',
  'accountant',
  'auditor',
];
const PERMISSIONS = [
  'sale.sell',
  'sale.void.beforeSend',
  'sale.void.afterSend',
  'sale.refund',
  'discount.withinLimit',
  'discount.aboveLimit',
  'menu.change',
  'stock.adjust',
  'purchasing.manage',
  'finance.journal',
  'users.manage',
  'reports.all',
  'reports.ownShift',
  'reports.stock',
  'reports.finance',
  'reports.readOnly',
  'audit.read',
  'admin.license',
  'admin.backup',
  'admin.settings',
];
import { BASE_FIELDS, FIELD, strictSchema, type Migration } from './migration.ts';

const { _id, storeId, createdAt, createdBy, updatedAt, updatedBy, version } = BASE_FIELDS;
const nullableStr = { bsonType: ['string', 'null'] };
const sha256Hex = { bsonType: 'string', pattern: '^[0-9a-f]{64}$' };
const nonNegInt = { ...FIELD.int, minimum: 0 };

/**
 * Migration 0002 (Slice 1.4): users, roles and sessions (04-DATA-MODEL §3.1), and the audit
 * chain's sequence number (AUD-001). Never edit once applied.
 */
export const M0002_USERS: Migration = {
  id: '202611100900_users_roles_sessions',
  collections: [
    {
      name: 'users',
      validator: strictSchema(
        [
          '_id',
          'storeId',
          'username',
          'displayName',
          'passwordHash',
          'pinHash',
          'roleIds',
          'active',
          'failedAttempts',
          'lockedUntil',
          'createdAt',
          'createdBy',
          'version',
        ],
        {
          _id,
          storeId,
          createdAt,
          createdBy,
          updatedAt,
          updatedBy,
          version,
          username: { bsonType: 'string', pattern: '^[a-z0-9._-]{3,32}$' },
          displayName: { bsonType: 'string', minLength: 1, maxLength: 64 },
          passwordHash: { bsonType: 'string', pattern: '^\\$argon2id\\$' },
          pinHash: { bsonType: ['string', 'null'], pattern: '^\\$argon2id\\$' },
          roleIds: { bsonType: 'array', items: FIELD.str, minItems: 1 },
          active: { bsonType: 'bool' },
          failedAttempts: nonNegInt,
          lockedUntil: nullableStr,
        },
      ),
      indexes: [
        { name: 'users_store_username_unique', key: { storeId: 1, username: 1 }, unique: true },
      ],
    },
    {
      name: 'roles',
      validator: strictSchema(['_id', 'storeId', 'name', 'permissions', 'system'], {
        _id,
        storeId,
        createdAt,
        createdBy,
        updatedAt,
        updatedBy,
        version,
        name: { enum: [...ROLE_NAMES] },
        permissions: { bsonType: 'array', items: { enum: [...PERMISSIONS] } },
        system: { bsonType: 'bool' },
      }),
      indexes: [{ name: 'roles_store_name_unique', key: { storeId: 1, name: 1 }, unique: true }],
    },
    {
      // Append-only plus revoke (04-DATA-MODEL §3.1): rotation inserts a new session.
      name: 'auth_sessions',
      validator: strictSchema(
        [
          '_id',
          'storeId',
          'userId',
          'tokenHash',
          'method',
          'terminalId',
          'createdAt',
          'expiresAt',
          'revokedAt',
        ],
        {
          _id,
          storeId,
          createdAt,
          userId: FIELD.str,
          tokenHash: sha256Hex,
          method: { enum: ['password', 'pin'] },
          terminalId: FIELD.str,
          expiresAt: FIELD.str,
          revokedAt: nullableStr,
        },
      ),
      indexes: [
        { name: 'auth_sessions_tokenHash_unique', key: { tokenHash: 1 }, unique: true },
        { name: 'auth_sessions_user', key: { storeId: 1, userId: 1 } },
      ],
    },
    {
      // Adds `seq` (required) to the 0001 validator and a unique per-store chain order.
      name: 'audit_log',
      validator: strictSchema(
        [
          '_id',
          'storeId',
          'seq',
          'at',
          'actorId',
          'action',
          'entityType',
          'entityId',
          'prevHash',
          'hash',
        ],
        {
          _id,
          storeId,
          createdAt,
          createdBy,
          seq: { ...FIELD.int, minimum: 1 },
          at: FIELD.str,
          actorId: FIELD.str,
          action: FIELD.str,
          entityType: FIELD.str,
          entityId: FIELD.str,
          payload: FIELD.obj,
          prevHash: sha256Hex,
          hash: sha256Hex,
        },
      ),
      indexes: [{ name: 'audit_log_store_seq_unique', key: { storeId: 1, seq: 1 }, unique: true }],
    },
  ],
};
