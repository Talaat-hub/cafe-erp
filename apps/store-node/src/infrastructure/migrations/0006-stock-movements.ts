import { BASE_FIELDS, FIELD, strictSchema, type Migration } from './migration.ts';

const { _id, storeId } = BASE_FIELDS;

/**
 * Migration 0006 (Slice 2.3): stock movements, append-only (the app may only find and insert).
 * Quantities are integer thousandths, costs integer minor units. Never edit once applied.
 */
export const M0006_STOCK_MOVEMENTS: Migration = {
  id: '202611171400_stock_movements',
  collections: [
    {
      name: 'stock_movements',
      validator: strictSchema(
        ['_id', 'storeId', 'productId', 'kind', 'deltaMilli', 'balanceAfterMilli', 'at', 'by'],
        {
          _id,
          storeId,
          productId: FIELD.str,
          kind: { enum: ['receive', 'adjust-in', 'adjust-out', 'waste', 'sale', 'return'] },
          deltaMilli: FIELD.int,
          balanceAfterMilli: FIELD.int,
          unitCostMinor: { bsonType: ['int', 'long', 'null'] },
          reason: FIELD.str,
          reference: FIELD.str,
          at: FIELD.str,
          by: FIELD.str,
        },
      ),
      indexes: [
        { name: 'stock_movements_product_at', key: { storeId: 1, productId: 1, at: -1 } },
        { name: 'stock_movements_at', key: { storeId: 1, at: -1 } },
      ],
    },
  ],
};
