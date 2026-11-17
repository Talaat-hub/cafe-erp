import { BASE_FIELDS, strictSchema, type Migration } from './migration.ts';

const { _id, storeId, createdAt, createdBy, updatedAt, updatedBy, version } = BASE_FIELDS;

/**
 * Migration 0003 (Slice 1.4, CR-004): the break-glass owner recovery code. Only its Argon2id hash
 * is stored, one document per store; the code itself lives in the recovery kit, encrypted under
 * the recovery passphrase. It is not a user and opens no session. Never edit once applied.
 */
export const M0003_OWNER_RECOVERY: Migration = {
  id: '202611101300_owner_recovery',
  collections: [
    {
      name: 'owner_recovery',
      validator: strictSchema(['_id', 'storeId', 'codeHash', 'createdAt', 'createdBy', 'version'], {
        _id,
        storeId,
        createdAt,
        createdBy,
        updatedAt,
        updatedBy,
        version,
        codeHash: { bsonType: 'string', pattern: '^\\$argon2id\\$' },
      }),
      indexes: [{ name: 'owner_recovery_store_unique', key: { storeId: 1 }, unique: true }],
    },
  ],
};
