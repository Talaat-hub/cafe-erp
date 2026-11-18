import { randomUUID } from 'node:crypto';
import type { ClientSession, Document } from 'mongodb';
import { ERROR_CODES } from '@cafe-erp/contracts/errors';
import {
  DEFAULT_TAX_RATE_BP,
  DISCOUNT_LIMIT_BP,
  divRound,
  priceSale,
  type Sale,
  type SaleInput,
  type SaleLine,
} from '@cafe-erp/contracts/pos';
import type { StoreDb } from '../infrastructure/store-db.ts';
import type { Scope } from './auth-service.ts';
import { AppError } from './errors.ts';
import type { CrmService } from './crm-service.ts';
import type { InventoryService } from './inventory-service.ts';

interface ProductDoc extends Document {
  _id: string;
  name: string;
  sku: string;
  priceMinor: number;
  active: boolean;
  deleted: boolean;
}
type StoredLine = Omit<SaleLine, 'returnedMilli'>;
interface SaleDoc extends Document {
  _id: string;
  storeId: string;
  number: string;
  terminalId: string;
  day: string;
  at: string;
  by: string;
  byName: string;
  customerId: string | null;
  lines: StoredLine[];
  productIds: string[];
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  totalMinor: number;
  payment: { method: 'cash' | 'card'; tenderedMinor: number; changeMinor: number };
  note: string;
}
interface ReturnDoc extends Document {
  _id: string;
  storeId: string;
  saleId: string;
  at: string;
  by: string;
  lines: { productId: string; quantityMilli: number; refundMinor: number }[];
  refundMinor: number;
  reason: string;
}

/** Local business day YYYY-MM-DD (Africa/Cairo, D-004; the 04:00 boundary arrives in Phase 5). */
export function localDay(d: Date, timeZone = 'Africa/Cairo'): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, dateStyle: 'short' }).format(d);
}

/**
 * POS sales (Slice 2.4). Prices come from the catalog on the server, never from the terminal.
 * The sale, its receipt number and every stock deduction are one transaction; a sale that would
 * take stock below zero is refused (D-013). Posted sales are never edited: a return is a separate
 * append-only record with its own stock movement.
 */
export class PosService {
  private readonly s: StoreDb;
  private readonly inventory: InventoryService;
  private readonly crm: CrmService;
  constructor(s: StoreDb, inventory: InventoryService, crm: CrmService) {
    this.s = s;
    this.inventory = inventory;
    this.crm = crm;
  }

  async sell(scope: Scope, r: SaleInput): Promise<Sale> {
    const ids = [...new Set(r.lines.map((l) => l.productId))];
    const products = new Map(
      (
        await this.s
          .col<ProductDoc>('products')
          .find({ _id: { $in: ids }, storeId: this.s.storeId, deleted: false, active: true })
          .toArray()
      ).map((p) => [p._id, p]),
    );
    const lines = r.lines.map((l) => {
      const p = products.get(l.productId);
      if (p === undefined) throw new AppError(ERROR_CODES.NOT_FOUND, 'A product is not for sale.');
      return { p, quantityMilli: l.quantityMilli };
    });
    const priced = priceSale(
      lines.map((l) => ({ unitPriceMinor: l.p.priceMinor, quantityMilli: l.quantityMilli })),
      r.discountMinor,
      DEFAULT_TAX_RATE_BP,
    );
    if (priced.discountMinor > 0) {
      this.require(scope, 'discount.withinLimit', 'You may not give discounts.');
      const overLimit = priced.discountMinor * 10_000 > priced.subtotalMinor * DISCOUNT_LIMIT_BP;
      if (overLimit) this.require(scope, 'discount.aboveLimit', 'This discount needs a manager.');
    }
    const tendered = r.payment.method === 'cash' ? r.payment.tenderedMinor : priced.totalMinor;
    if (tendered < priced.totalMinor) {
      throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'Cash tendered is less than the total.');
    }
    const now = this.s.now();
    const at = now.toISOString();
    const day = localDay(now);
    const byName = await this.displayName(scope.userId);
    return this.s.tx(async (session) => {
      const number = await this.nextNumber(session, scope.terminalId, day);
      const doc: SaleDoc = {
        _id: randomUUID(),
        storeId: this.s.storeId,
        number,
        terminalId: scope.terminalId,
        day,
        at,
        by: scope.userId,
        byName,
        customerId: r.customerId,
        lines: lines.map((l, i) => {
          const pl = priced.lines[i];
          if (pl === undefined) throw new Error('pricing mismatch');
          return {
            productId: l.p._id,
            name: l.p.name,
            sku: l.p.sku,
            quantityMilli: l.quantityMilli,
            unitPriceMinor: l.p.priceMinor,
            grossMinor: pl.grossMinor,
            discountMinor: pl.discountMinor,
            netMinor: pl.netMinor,
            taxRateBp: DEFAULT_TAX_RATE_BP,
            taxMinor: pl.taxMinor,
          };
        }),
        productIds: ids,
        subtotalMinor: priced.subtotalMinor,
        discountMinor: priced.discountMinor,
        taxMinor: priced.taxMinor,
        totalMinor: priced.totalMinor,
        payment: {
          method: r.payment.method,
          tenderedMinor: tendered,
          changeMinor: tendered - priced.totalMinor,
        },
        note: r.note,
      };
      for (const l of doc.lines) {
        await this.inventory.apply(session, scope.userId, {
          productId: l.productId,
          kind: 'sale',
          quantityMilli: l.quantityMilli,
          unitCostMinor: null,
          reason: '',
          reference: number,
        });
      }
      if (r.customerId !== null) {
        await this.crm.recordPurchase(session, r.customerId, doc.totalMinor, at);
      }
      await this.s.col<SaleDoc>('sales').insertOne(doc, { session });
      if (doc.discountMinor * 10_000 > doc.subtotalMinor * DISCOUNT_LIMIT_BP) {
        await this.s.audit(session, scope.userId, 'discount.override', 'sale', doc._id, {
          number,
          discountMinor: doc.discountMinor,
          subtotalMinor: doc.subtotalMinor,
        });
      }
      return this.view(doc, []);
    });
  }

  async list(
    scope: Scope,
    q: { from: string | null; to: string | null; limit: number },
  ): Promise<Sale[]> {
    const today = localDay(this.s.now());
    const filter: Document = {
      storeId: this.s.storeId,
      day: { $gte: q.from ?? today, $lte: q.to ?? today },
    };
    // Without reports.all a user sees only their own sales.
    if (!scope.permissions.has('reports.all')) filter['by'] = scope.userId;
    const docs = await this.s
      .col<SaleDoc>('sales')
      .find(filter)
      .sort({ at: -1 })
      .limit(q.limit)
      .toArray();
    const returns = await this.s
      .col<ReturnDoc>('sale_returns')
      .find({ storeId: this.s.storeId, saleId: { $in: docs.map((d) => d._id) } })
      .toArray();
    return docs.map((d) =>
      this.view(
        d,
        returns.filter((x) => x.saleId === d._id),
      ),
    );
  }

  /** A partial or full return: refund each line in proportion, back into stock. */
  async return(
    scope: Scope,
    r: { saleId: string; lines: { productId: string; quantityMilli: number }[]; reason: string },
  ): Promise<Sale> {
    return this.s.tx(async (session) => {
      const sale = await this.s
        .col<SaleDoc>('sales')
        .findOne({ _id: r.saleId, storeId: this.s.storeId }, { session });
      if (sale === null) throw new AppError(ERROR_CODES.NOT_FOUND, 'Sale not found.');
      const before = await this.s
        .col<ReturnDoc>('sale_returns')
        .find({ storeId: this.s.storeId, saleId: sale._id }, { session })
        .toArray();
      const returned = returnedByProduct(before);
      const lines = r.lines.map((l) => {
        const line = sale.lines.find((x) => x.productId === l.productId);
        if (line === undefined) {
          throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'That product is not on the sale.');
        }
        const already = returned.get(l.productId) ?? 0;
        if (already + l.quantityMilli > line.quantityMilli) {
          throw new AppError(ERROR_CODES.VALIDATION_ERROR, 'More than was sold.');
        }
        // Cumulative rounding: the refunds of a fully returned line add up to its net exactly.
        const refund =
          Number(
            divRound(
              BigInt(line.netMinor) * BigInt(already + l.quantityMilli),
              BigInt(line.quantityMilli),
            ),
          ) - Number(divRound(BigInt(line.netMinor) * BigInt(already), BigInt(line.quantityMilli)));
        returned.set(l.productId, already + l.quantityMilli);
        return { productId: l.productId, quantityMilli: l.quantityMilli, refundMinor: refund };
      });
      const doc: ReturnDoc = {
        _id: randomUUID(),
        storeId: this.s.storeId,
        saleId: sale._id,
        at: this.s.now().toISOString(),
        by: scope.userId,
        lines,
        refundMinor: lines.reduce((a, l) => a + l.refundMinor, 0),
        reason: r.reason,
      };
      for (const l of lines) {
        await this.inventory.apply(session, scope.userId, {
          productId: l.productId,
          kind: 'return',
          quantityMilli: l.quantityMilli,
          unitCostMinor: null,
          reason: r.reason,
          reference: sale.number,
        });
      }
      await this.s.col<ReturnDoc>('sale_returns').insertOne(doc, { session });
      await this.s.audit(session, scope.userId, 'sale.refund', 'sale', sale._id, {
        number: sale.number,
        refundMinor: doc.refundMinor,
        reason: r.reason,
      });
      return this.view(sale, [...before, doc]);
    });
  }

  private require(scope: Scope, p: 'discount.withinLimit' | 'discount.aboveLimit', msg: string) {
    if (!scope.permissions.has(p)) throw new AppError(ERROR_CODES.AUTH_FORBIDDEN, msg);
  }

  private async displayName(userId: string): Promise<string> {
    const u = await this.s.col<Document>('users').findOne({ _id: userId as never });
    return typeof u?.['displayName'] === 'string' ? u['displayName'] : userId;
  }

  /** RCP-{terminal}-{YYYYMMDD}-{seq:04} (D-019), per terminal and day, gap-free in the transaction. */
  private async nextNumber(session: ClientSession, terminal: string, day: string): Promise<string> {
    const key = `receipt:${this.s.storeId}:${terminal}:${day}`;
    const c = await this.s
      .col<{ _id: string; storeId: string; value: number }>('sequences')
      .findOneAndUpdate(
        { _id: key },
        { $inc: { value: 1 }, $set: { storeId: this.s.storeId } },
        { session, upsert: true, returnDocument: 'after' },
      );
    const seq = c?.value ?? 1;
    return `RCP-${terminal}-${day.replaceAll('-', '')}-${String(seq).padStart(4, '0')}`;
  }

  private view(d: SaleDoc, returns: ReturnDoc[]): Sale {
    const returned = returnedByProduct(returns);
    return {
      id: d._id,
      number: d.number,
      at: d.at,
      by: d.by,
      byName: d.byName,
      customerId: d.customerId,
      lines: d.lines.map((l) => ({ ...l, returnedMilli: returned.get(l.productId) ?? 0 })),
      subtotalMinor: d.subtotalMinor,
      discountMinor: d.discountMinor,
      taxMinor: d.taxMinor,
      totalMinor: d.totalMinor,
      payment: d.payment,
      refundedMinor: returns.reduce((a, x) => a + x.refundMinor, 0),
      note: d.note,
    };
  }
}

function returnedByProduct(returns: ReturnDoc[]): Map<string, number> {
  const m = new Map<string, number>();
  for (const r of returns) {
    for (const l of r.lines) m.set(l.productId, (m.get(l.productId) ?? 0) + l.quantityMilli);
  }
  return m;
}
