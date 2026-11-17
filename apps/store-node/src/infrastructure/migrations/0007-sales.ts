import { BASE_FIELDS, FIELD, strictSchema, type Migration } from './migration.ts';

const { _id, storeId } = BASE_FIELDS;
const int = FIELD.int;
const arr = { bsonType: 'array' };

/**
 * Migration 0007 (Slice 2.4): sales and sale returns, both append-only (the app may only find and
 * insert). Money in integer minor units, quantities in thousandths. Never edit once applied.
 */
export const M0007_SALES: Migration = {
  id: '202611171500_sales',
  collections: [
    {
      name: 'sales',
      validator: strictSchema(
        [
          '_id',
          'storeId',
          'number',
          'terminalId',
          'day',
          'at',
          'by',
          'lines',
          'totalMinor',
          'payment',
        ],
        {
          _id,
          storeId,
          number: FIELD.str,
          terminalId: FIELD.str,
          day: { bsonType: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$' },
          at: FIELD.str,
          by: FIELD.str,
          byName: FIELD.str,
          customerId: { bsonType: ['string', 'null'] },
          lines: { ...arr, minItems: 1, items: FIELD.obj },
          productIds: { ...arr, items: FIELD.str },
          subtotalMinor: int,
          discountMinor: int,
          taxMinor: int,
          totalMinor: int,
          payment: FIELD.obj,
          note: FIELD.str,
        },
      ),
      indexes: [
        { name: 'sales_store_number_unique', key: { storeId: 1, number: 1 }, unique: true },
        { name: 'sales_store_day', key: { storeId: 1, day: 1, at: -1 } },
        { name: 'sales_store_by_day', key: { storeId: 1, by: 1, day: 1 } },
        { name: 'sales_store_products', key: { storeId: 1, productIds: 1 } },
      ],
    },
    {
      name: 'sale_returns',
      validator: strictSchema(['_id', 'storeId', 'saleId', 'at', 'by', 'lines', 'refundMinor'], {
        _id,
        storeId,
        saleId: FIELD.str,
        at: FIELD.str,
        by: FIELD.str,
        lines: { ...arr, minItems: 1, items: FIELD.obj },
        refundMinor: int,
        reason: FIELD.str,
      }),
      indexes: [{ name: 'sale_returns_sale', key: { storeId: 1, saleId: 1 } }],
    },
  ],
};
