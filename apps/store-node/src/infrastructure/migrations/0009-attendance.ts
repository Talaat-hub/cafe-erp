import { BASE_FIELDS, FIELD, strictSchema, type Migration } from './migration.ts';

const { _id, storeId } = BASE_FIELDS;

/**
 * Migration 0009 (Slice 2.7): attendance. Punches are append-only and unique per source key (a
 * machine punch imported twice is stored once). Links map the fingerprint machine's user number to
 * an app user (0 = unlinked). Never edit once applied.
 */
export const M0009_ATTENDANCE: Migration = {
  id: '202611181200_attendance',
  collections: [
    {
      name: 'attendance_links',
      validator: strictSchema(['_id', 'storeId', 'userNo'], {
        _id,
        storeId,
        userNo: { ...FIELD.int, minimum: 0 },
      }),
      indexes: [
        {
          name: 'attendance_links_store_no_unique',
          key: { storeId: 1, userNo: 1 },
          unique: true,
          partial: { userNo: { $gt: 0 } },
        },
      ],
    },
    {
      name: 'attendance_punches',
      validator: strictSchema(['_id', 'storeId', 'key', 'at', 'type', 'source'], {
        _id,
        storeId,
        key: FIELD.str,
        userNo: { bsonType: ['int', 'long', 'null'] },
        userId: { bsonType: ['string', 'null'] },
        at: FIELD.str,
        type: { enum: ['in', 'out', 'break_out', 'break_in', 'punch'] },
        source: { enum: ['machine', 'app'] },
      }),
      indexes: [
        { name: 'attendance_punches_key_unique', key: { storeId: 1, key: 1 }, unique: true },
        { name: 'attendance_punches_at', key: { storeId: 1, at: 1 } },
      ],
    },
  ],
};
