import { randomUUID } from 'node:crypto';
import type { ClientSession, Document } from 'mongodb';
import type { Product } from '@cafe-erp/contracts/catalog';
import { ERROR_CODES } from '@cafe-erp/contracts/errors';
import {
  movingAverage,
  signedDelta,
  type StockKind,
  type StockMoveInput,
  type StockMovement,
} from '@cafe-erp/contracts/inventory';
import type { StoreDb } from '../infrastructure/store-db.ts';
import type { Scope } from './auth-service.ts';
import type { CatalogService } from './catalog-service.ts';
import { AppError } from './errors.ts';

interface ProductDoc extends Document {
  _id: string;
  storeId: string;
  stockMilli: number;
  costMinor: number;
  deleted: boolean;
}

interface MovementDoc extends Document {
  _id: string;
  storeId: string;
  productId: string;
  kind: StockKind;
  deltaMilli: number;
  balanceAfterMilli: number;
  unitCostMinor: number | null;
  reason: string;
  reference: string;
  at: string;
  by: string;
}

/**
 * Stock (Slice 2.3). The product's `stockMilli` and the append-only movement change together in
 * one transaction; the decrement is conditional, so stock never goes below zero under races
 * (D-013: negative stock blocked).
 */
export class InventoryService {
  private readonly s: StoreDb;
  private readonly catalog: CatalogService;
  constructor(s: StoreDb, catalog: CatalogService) {
    this.s = s;
    this.catalog = catalog;
  }

  async move(scope: Scope, r: StockMoveInput): Promise<StockMovement> {
    if (r.kind !== 'receive' && r.unitCostMinor !== null) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'A unit cost belongs to a receipt only.');
    }
    return this.s.tx(async (session) => {
      const m = await this.apply(session, scope.userId, {
        productId: r.productId,
        kind: r.kind,
        quantityMilli: r.quantityMilli,
        unitCostMinor: r.unitCostMinor,
        reason: r.reason,
        reference: '',
      });
      await this.s.audit(session, scope.userId, 'stock.adjust', 'product', r.productId, {
        kind: r.kind,
        deltaMilli: m.deltaMilli,
        balanceAfterMilli: m.balanceAfterMilli,
        reason: r.reason,
      });
      return m;
    });
  }

  /** Inside a caller's transaction: also used by the POS for sales and returns (Slice 2.4). */
  async apply(
    session: ClientSession,
    by: string,
    m: {
      productId: string;
      kind: StockKind;
      quantityMilli: number;
      unitCostMinor: number | null;
      reason: string;
      reference: string;
    },
  ): Promise<StockMovement> {
    const products = this.s.col<ProductDoc>('products');
    const delta = signedDelta(m.kind, m.quantityMilli);
    const filter = { _id: m.productId, storeId: this.s.storeId, deleted: false };
    const current = await products.findOne(filter, { session });
    if (current === null) throw new AppError(ERROR_CODES.NOT_FOUND, 'Product not found.');
    const at = this.s.now().toISOString();
    const set: Document = { updatedAt: at, updatedBy: by };
    if (m.kind === 'receive' && m.unitCostMinor !== null) {
      set['costMinor'] = movingAverage(
        current.stockMilli,
        current.costMinor,
        m.quantityMilli,
        m.unitCostMinor,
      );
    }
    const after = await products.findOneAndUpdate(
      delta < 0 ? { ...filter, stockMilli: { $gte: -delta } } : filter,
      { $inc: { stockMilli: delta, version: 1 }, $set: set },
      { session, returnDocument: 'after' },
    );
    if (after === null) {
      throw new AppError(ERROR_CODES.STOCK_NEGATIVE, 'Not enough stock for this.');
    }
    const doc: MovementDoc = {
      _id: randomUUID(),
      storeId: this.s.storeId,
      productId: m.productId,
      kind: m.kind,
      deltaMilli: delta,
      balanceAfterMilli: after.stockMilli,
      unitCostMinor: m.unitCostMinor,
      reason: m.reason,
      reference: m.reference,
      at,
      by,
    };
    await this.s.col<MovementDoc>('stock_movements').insertOne(doc, { session });
    return view(doc);
  }

  async history(productId: string | null, limit: number): Promise<StockMovement[]> {
    const docs = await this.s
      .col<MovementDoc>('stock_movements')
      .find({ storeId: this.s.storeId, ...(productId === null ? {} : { productId }) })
      .sort({ at: -1 })
      .limit(limit)
      .toArray();
    return docs.map(view);
  }

  /** Active products at or below their low-stock level (a level of 0 means "not tracked"). */
  async low(): Promise<Product[]> {
    return (await this.catalog.list('products')).filter(
      (p) => p.active && p.minStockMilli > 0 && p.stockMilli <= p.minStockMilli,
    );
  }
}

function view(d: MovementDoc): StockMovement {
  return {
    id: d._id,
    productId: d.productId,
    kind: d.kind,
    deltaMilli: d.deltaMilli,
    balanceAfterMilli: d.balanceAfterMilli,
    unitCostMinor: d.unitCostMinor,
    reason: d.reason,
    reference: d.reference,
    at: d.at,
    by: d.by,
  };
}
