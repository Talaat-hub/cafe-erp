import { randomUUID } from 'node:crypto';
import { MongoServerError, type ClientSession, type Document } from 'mongodb';
import type { Category, Product, ProductInput, Unit } from '@cafe-erp/contracts/catalog';
import { ERROR_CODES } from '@cafe-erp/contracts/errors';
import type { StoreDb } from '../infrastructure/store-db.ts';
import type { Scope } from './auth-service.ts';
import { AppError } from './errors.ts';

type Kind = 'categories' | 'units' | 'products';
interface Doc extends Document {
  _id: string;
  storeId: string;
  version: number;
}
const DUPLICATE_KEY = 11000;

/**
 * Categories, units and products (Slice 2.2). Every change is one transaction with its audit
 * entry. Delete marks only an unused record deleted (kept for history, hidden from lists); one in
 * use must be deactivated instead.
 */
export class CatalogService {
  private readonly s: StoreDb;
  constructor(s: StoreDb) {
    this.s = s;
  }

  private col(kind: Kind) {
    return this.s.col<Doc>(kind);
  }

  async list(kind: 'categories'): Promise<Category[]>;
  async list(kind: 'units'): Promise<Unit[]>;
  async list(kind: 'products'): Promise<Product[]>;
  async list(kind: Kind): Promise<unknown[]> {
    const docs = await this.col(kind)
      .find({ storeId: this.s.storeId, deleted: false })
      .sort({ name: 1 })
      .toArray();
    return docs.map(toView);
  }

  private async write<T>(
    scope: Scope,
    kind: Kind,
    op: string,
    id: string,
    fn: (session: ClientSession) => Promise<T>,
  ): Promise<T> {
    try {
      return await this.s.tx(async (session) => {
        const out = await fn(session);
        await this.s.audit(session, scope.userId, 'catalog.change', kind, id, { op });
        return out;
      });
    } catch (e) {
      if (e instanceof MongoServerError && e.code === DUPLICATE_KEY) {
        throw new AppError(ERROR_CODES.CATALOG_DUPLICATE, 'That name or SKU is already used.');
      }
      throw e;
    }
  }

  async create(scope: Scope, kind: Kind, input: Record<string, unknown>): Promise<unknown> {
    if (kind === 'products') await this.checkRefs(input);
    const at = this.s.now().toISOString();
    const doc: Doc = {
      _id: randomUUID(),
      storeId: this.s.storeId,
      ...input,
      ...(kind === 'products' ? { stockMilli: 0 } : {}),
      active: true,
      deleted: false,
      createdAt: at,
      createdBy: scope.userId,
      updatedAt: at,
      updatedBy: scope.userId,
      version: 1,
    };
    await this.write(scope, kind, 'create', doc._id, (session) =>
      this.col(kind).insertOne(doc, { session }),
    );
    return toView(doc);
  }

  async update(
    scope: Scope,
    kind: Kind,
    id: string,
    changes: Record<string, unknown>,
  ): Promise<unknown> {
    if (kind === 'products') await this.checkRefs(changes);
    const at = this.s.now().toISOString();
    const after = await this.write(scope, kind, 'update', id, async (session) => {
      const r = await this.col(kind).findOneAndUpdate(
        { _id: id, storeId: this.s.storeId, deleted: false },
        { $set: { ...changes, updatedAt: at, updatedBy: scope.userId }, $inc: { version: 1 } },
        { session, returnDocument: 'after' },
      );
      if (r === null) throw new AppError(ERROR_CODES.NOT_FOUND, 'Not found.');
      return r;
    });
    return toView(after);
  }

  async remove(scope: Scope, kind: Kind, id: string): Promise<Record<string, never>> {
    await this.write(scope, kind, 'delete', id, async (session) => {
      const doc = await this.col(kind).findOne(
        { _id: id, storeId: this.s.storeId, deleted: false },
        { session },
      );
      if (doc === null) throw new AppError(ERROR_CODES.NOT_FOUND, 'Not found.');
      if (await this.inUse(kind, doc, session)) {
        throw new AppError(
          ERROR_CODES.CATALOG_IN_USE,
          'It is in use. Deactivate it instead of deleting it.',
        );
      }
      await this.col(kind).updateOne(
        { _id: id, storeId: this.s.storeId },
        {
          $set: {
            deleted: true,
            active: false,
            updatedAt: this.s.now().toISOString(),
            updatedBy: scope.userId,
          },
          $inc: { version: 1 },
        },
        { session },
      );
    });
    return {};
  }

  /** A category or unit with products, or a product with stock or history, is in use. */
  private async inUse(kind: Kind, doc: Doc, session: ClientSession): Promise<boolean> {
    const products = this.col('products');
    if (kind === 'categories') {
      return (
        (await products.countDocuments(
          { storeId: this.s.storeId, categoryId: doc._id, deleted: false },
          { session },
        )) > 0
      );
    }
    if (kind === 'units') {
      return (
        (await products.countDocuments(
          { storeId: this.s.storeId, unitId: doc._id, deleted: false },
          { session },
        )) > 0
      );
    }
    if (doc['stockMilli'] !== 0) return true;
    // A product with stock history is kept (Slice 2.3). Sales add their check in Slice 2.4.
    const moved = await this.s
      .col('stock_movements')
      .countDocuments({ storeId: this.s.storeId, productId: doc._id }, { session, limit: 1 });
    return moved > 0;
  }

  private async checkRefs(p: Partial<ProductInput>): Promise<void> {
    for (const [field, kind] of [
      ['categoryId', 'categories'],
      ['unitId', 'units'],
    ] as const) {
      const id = p[field];
      if (id === null || id === undefined) continue;
      const found = await this.col(kind).countDocuments({
        _id: id,
        storeId: this.s.storeId,
        deleted: false,
      });
      if (found === 0) throw new AppError(ERROR_CODES.VALIDATION_ERROR, `Unknown ${field}.`);
    }
  }
}

const META = new Set([
  '_id',
  'storeId',
  'createdAt',
  'createdBy',
  'updatedAt',
  'updatedBy',
  'version',
  'deleted',
]);

function toView(d: Document): unknown {
  const out: Record<string, unknown> = { id: d['_id'] as string };
  for (const [k, v] of Object.entries(d)) if (!META.has(k)) out[k] = v;
  return out;
}
