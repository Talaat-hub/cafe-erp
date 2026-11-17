import { BASE_FIELDS, FIELD, strictSchema, type Migration } from './migration.ts';

const { _id, storeId, createdAt, createdBy } = BASE_FIELDS;
const sha256Hex = { bsonType: 'string', pattern: '^[0-9a-f]{64}$' };

/** Migration 0001 (Slice 1.2): the system collections of 04-DATA-MODEL §3.1. Never edit once applied. */
export const M0001_INIT: Migration = {
  id: '202611091200_init',
  collections: [
    {
      name: 'schema_migrations',
      validator: strictSchema(['_id', 'checksum', 'appliedAt', 'durationMs'], {
        _id,
        checksum: sha256Hex,
        appliedAt: FIELD.str,
        durationMs: { ...FIELD.int, minimum: 0 },
      }),
      indexes: [],
    },
    {
      name: 'settings',
      validator: strictSchema(['_id', 'storeId', 'createdAt', 'createdBy', 'version'], {
        ...BASE_FIELDS,
        storeProfile: FIELD.obj,
        currency: FIELD.str,
        tax: FIELD.obj,
        locale: FIELD.str,
        timezone: FIELD.str,
        businessDayBoundary: { bsonType: 'string', pattern: '^([01][0-9]|2[0-3]):[0-5][0-9]$' },
        numbering: FIELD.obj,
        features: FIELD.obj,
      }),
      indexes: [{ name: 'settings_storeId_unique', key: { storeId: 1 }, unique: true }],
    },
    {
      // Append-only with a hash chain (ADR-007); the chain itself is Slice 1.4.
      name: 'audit_log',
      validator: strictSchema(
        ['_id', 'storeId', 'at', 'actorId', 'action', 'entityType', 'entityId', 'prevHash', 'hash'],
        {
          _id,
          storeId,
          createdAt,
          createdBy,
          at: FIELD.str,
          actorId: FIELD.str,
          action: FIELD.str,
          entityType: FIELD.str,
          entityId: FIELD.str,
          payload: FIELD.obj,
          prevHash: FIELD.str,
          hash: FIELD.str,
        },
      ),
      indexes: [
        { name: 'audit_log_at', key: { at: 1 } },
        { name: 'audit_log_actorId', key: { actorId: 1 } },
        { name: 'audit_log_entity', key: { entityType: 1, entityId: 1 } },
      ],
    },
    {
      // `_id` = `type:terminal:period`; `value` advances only by atomic `$inc` inside the transaction.
      name: 'sequences',
      validator: strictSchema(['_id', 'storeId', 'value'], {
        ...BASE_FIELDS,
        value: { ...FIELD.int, minimum: 0 },
      }),
      indexes: [],
    },
  ],
};
