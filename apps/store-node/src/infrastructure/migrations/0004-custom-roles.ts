import { BASE_FIELDS, FIELD, strictSchema, type Migration } from './migration.ts';

const { _id, storeId, createdAt, createdBy, updatedAt, updatedBy, version } = BASE_FIELDS;

/**
 * Migration 0004 (Slice 2.1, Principal 2026-11-17): custom roles. The `roles` validator no longer
 * lists role names and permissions (Zod checks those against the contracts); it checks their
 * shape, so later slices can add permissions without another migration. Adds an optional label
 * and `archived` (a custom role is archived, never deleted).
 * DDL only (collMod on an existing collection). Never edit once applied.
 */
export const M0004_CUSTOM_ROLES: Migration = {
  id: '202611171200_custom_roles',
  collections: [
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
        name: { bsonType: 'string', pattern: '^[a-z][a-z0-9_-]{1,31}$' },
        label: { ...FIELD.str, maxLength: 60 },
        permissions: {
          bsonType: 'array',
          items: { bsonType: 'string', pattern: '^[a-z]+(\\.[a-zA-Z]+)+$' },
        },
        system: { bsonType: 'bool' },
        /** Archived instead of deleted: users' history keeps the name. */
        archived: { bsonType: 'bool' },
      }),
      indexes: [{ name: 'roles_store_name_unique', key: { storeId: 1, name: 1 }, unique: true }],
    },
  ],
};
