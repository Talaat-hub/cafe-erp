import { BASE_FIELDS, FIELD, strictSchema, type Migration } from './migration.ts';

const { _id, storeId, createdAt, createdBy, updatedAt, updatedBy, version } = BASE_FIELDS;
const day = { bsonType: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' };

/**
 * Migration 0008 (Slice 2.5): CRM. Personal fields hold AES-256-GCM ciphertext (`enc:v1:…`,
 * FieldCipher); `nameIndex`/`phoneIndex` are keyed blind indexes for exact lookups. Interactions
 * are append-only. Never edit once applied.
 */
export const M0008_CRM: Migration = {
  id: '202611181000_crm',
  collections: [
    {
      name: 'customers',
      validator: strictSchema(
        ['_id', 'storeId', 'name', 'active', 'createdAt', 'createdBy', 'version'],
        {
          _id,
          storeId,
          createdAt,
          createdBy,
          updatedAt,
          updatedBy,
          version,
          name: FIELD.str,
          phone: FIELD.str,
          email: FIELD.str,
          address: FIELD.str,
          notes: FIELD.str,
          nameIndex: FIELD.str,
          phoneIndex: FIELD.str,
          tags: { bsonType: 'array', items: FIELD.str },
          discountBp: { ...FIELD.int, minimum: 0, maximum: 10_000 },
          active: { bsonType: 'bool' },
          visits: { ...FIELD.int, minimum: 0 },
          totalSpentMinor: FIELD.int,
          loyaltyPoints: FIELD.int,
          lastPurchaseAt: { bsonType: ['string', 'null'] },
        },
      ),
      indexes: [
        { name: 'customers_store_phone', key: { storeId: 1, phoneIndex: 1 } },
        { name: 'customers_store_tags', key: { storeId: 1, tags: 1 } },
      ],
    },
    {
      name: 'customer_interactions',
      validator: strictSchema(['_id', 'storeId', 'customerId', 'kind', 'text', 'at', 'by'], {
        _id,
        storeId,
        customerId: FIELD.str,
        kind: { enum: ['call', 'visit', 'whatsapp', 'email', 'note', 'complaint'] },
        text: FIELD.str,
        at: FIELD.str,
        by: FIELD.str,
      }),
      indexes: [{ name: 'interactions_customer_at', key: { storeId: 1, customerId: 1, at: -1 } }],
    },
    {
      name: 'customer_tasks',
      validator: strictSchema(
        ['_id', 'storeId', 'customerId', 'title', 'dueDay', 'done', 'createdAt', 'createdBy'],
        {
          _id,
          storeId,
          createdAt,
          createdBy,
          updatedAt,
          updatedBy,
          version,
          customerId: FIELD.str,
          title: FIELD.str,
          dueDay: day,
          done: { bsonType: 'bool' },
        },
      ),
      indexes: [{ name: 'tasks_store_due', key: { storeId: 1, done: 1, dueDay: 1 } }],
    },
  ],
};
