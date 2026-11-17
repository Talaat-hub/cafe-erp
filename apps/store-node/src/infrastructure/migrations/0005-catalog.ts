import { BASE_FIELDS, FIELD, strictSchema, type Migration } from './migration.ts';

const { _id, storeId, createdAt, createdBy, updatedAt, updatedBy, version } = BASE_FIELDS;
const base = { _id, storeId, createdAt, createdBy, updatedAt, updatedBy, version };
const required = [
  '_id',
  'storeId',
  'name',
  'active',
  'deleted',
  'createdAt',
  'createdBy',
  'version',
];
const live = { deleted: false };
const nonNegInt = { ...FIELD.int, minimum: 0 };
const nullableStr = { bsonType: ['string', 'null'] };

/**
 * Migration 0005 (Slice 2.2): catalog collections. Integers only for money (minor units) and
 * quantities (thousandths), ADR-005. "Delete" sets `deleted` (no remove privilege, history kept);
 * names and SKUs are unique among records not deleted. Never edit once applied.
 */
export const M0005_CATALOG: Migration = {
  id: '202611171300_catalog',
  collections: [
    {
      name: 'categories',
      validator: strictSchema(required, {
        ...base,
        name: FIELD.str,
        active: { bsonType: 'bool' },
        deleted: { bsonType: 'bool' },
      }),
      indexes: [
        {
          name: 'categories_store_name_unique',
          key: { storeId: 1, name: 1 },
          unique: true,
          partial: live,
        },
      ],
    },
    {
      name: 'units',
      validator: strictSchema([...required, 'abbreviation'], {
        ...base,
        name: FIELD.str,
        abbreviation: FIELD.str,
        active: { bsonType: 'bool' },
        deleted: { bsonType: 'bool' },
      }),
      indexes: [
        {
          name: 'units_store_name_unique',
          key: { storeId: 1, name: 1 },
          unique: true,
          partial: live,
        },
      ],
    },
    {
      name: 'products',
      validator: strictSchema(
        [...required, 'sku', 'priceMinor', 'costMinor', 'minStockMilli', 'stockMilli'],
        {
          ...base,
          name: FIELD.str,
          sku: FIELD.str,
          barcode: FIELD.str,
          categoryId: nullableStr,
          unitId: nullableStr,
          priceMinor: nonNegInt,
          costMinor: nonNegInt,
          minStockMilli: nonNegInt,
          stockMilli: FIELD.int,
          active: { bsonType: 'bool' },
          deleted: { bsonType: 'bool' },
        },
      ),
      indexes: [
        {
          name: 'products_store_sku_unique',
          key: { storeId: 1, sku: 1 },
          unique: true,
          partial: live,
        },
        { name: 'products_store_barcode', key: { storeId: 1, barcode: 1 } },
        { name: 'products_store_category', key: { storeId: 1, categoryId: 1 } },
        { name: 'products_store_name', key: { storeId: 1, name: 1 } },
      ],
    },
  ],
};
