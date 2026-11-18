import { createHash } from 'node:crypto';
import type { Document } from 'mongodb';

export interface IndexSpec {
  name: string;
  key: Record<string, 1 | -1>;
  unique?: boolean;
  /** partialFilterExpression: e.g. uniqueness among records not deleted. */
  partial?: Document;
}

export interface CollectionSpec {
  name: string;
  /** `$jsonSchema` validator: defense in depth behind Zod (04-DATA-MODEL §7.3). */
  validator: Document;
  indexes: IndexSpec[];
}

/**
 * A forward-only migration, declared as data so its checksum covers everything it does.
 * Name format `YYYYMMDDHHMM_<slug>` (04-DATA-MODEL §7.1). An applied migration is never edited.
 */
export interface Migration {
  id: string;
  collections: CollectionSpec[];
}

export function migrationChecksum(m: Migration): string {
  return createHash('sha256').update(JSON.stringify(m)).digest('hex');
}

const str = { bsonType: 'string' } as const;
const int = { bsonType: ['int', 'long'] } as const;
const obj = { bsonType: 'object' } as const;

/** Every document carries these (04-DATA-MODEL §2). Integers only: no doubles anywhere. */
export const BASE_FIELDS = {
  _id: str,
  storeId: str,
  createdAt: str,
  createdBy: str,
  updatedAt: str,
  updatedBy: str,
  version: { ...int, minimum: 0 },
} as const;

export function strictSchema(required: string[], properties: Record<string, Document>): Document {
  return {
    $jsonSchema: { bsonType: 'object', additionalProperties: false, required, properties },
  };
}

export const FIELD = { str, int, obj } as const;
