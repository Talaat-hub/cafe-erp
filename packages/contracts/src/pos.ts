import { z } from 'zod';

/*
 * POS (Slice 2.4). Pricing follows 05-DOMAIN-RULES §2 and §4: integers only, half-up, tax per
 * line on the line amount after its share of the order discount (inclusive VAT by default, D-003),
 * the order discount allocated by largest remainder so the shares sum exactly.
 */
const Id = z.string().min(1).max(64);

/** D-003: VAT 14% included in prices; the rate is snapshotted on every sale line. */
export const DEFAULT_TAX_RATE_BP = 1400;
/** A discount above this share of the subtotal needs `discount.aboveLimit` (and is audited). */
export const DISCOUNT_LIMIT_BP = 1000;

export const SaleLineInput = z.strictObject({
  productId: Id,
  quantityMilli: z.number().int().min(1).max(1_000_000_000),
});
export const SaleInput = z.strictObject({
  lines: z.array(SaleLineInput).min(1).max(200),
  discountMinor: z.number().int().min(0).max(1_000_000_000).default(0),
  customerId: Id.nullable().default(null),
  payment: z.strictObject({
    method: z.enum(['cash', 'card']),
    /** Cash only: what the customer handed over (change = tendered − total). */
    tenderedMinor: z.number().int().min(0).max(1_000_000_000).default(0),
  }),
  note: z.string().trim().max(200).default(''),
});
export type SaleInput = z.infer<typeof SaleInput>;

export const SaleLine = z.strictObject({
  productId: Id,
  name: z.string(),
  sku: z.string(),
  quantityMilli: z.number().int(),
  unitPriceMinor: z.number().int(),
  grossMinor: z.number().int(),
  discountMinor: z.number().int(),
  netMinor: z.number().int(),
  taxRateBp: z.number().int(),
  taxMinor: z.number().int(),
  returnedMilli: z.number().int(),
});
export type SaleLine = z.infer<typeof SaleLine>;

export const Sale = z.strictObject({
  id: Id,
  number: z.string(),
  at: z.string(),
  by: z.string(),
  byName: z.string(),
  customerId: Id.nullable(),
  lines: z.array(SaleLine),
  subtotalMinor: z.number().int(),
  discountMinor: z.number().int(),
  taxMinor: z.number().int(),
  totalMinor: z.number().int(),
  payment: z.strictObject({
    method: z.enum(['cash', 'card']),
    tenderedMinor: z.number().int(),
    changeMinor: z.number().int(),
  }),
  refundedMinor: z.number().int(),
  note: z.string(),
});
export type Sale = z.infer<typeof Sale>;

export const SalesQuery = z.strictObject({
  /** Local day YYYY-MM-DD bounds (inclusive); empty = today. */
  from: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .default(null),
  to: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .nullable()
    .default(null),
  limit: z.number().int().min(1).max(1000).default(200),
});

export const ReturnInput = z.strictObject({
  saleId: Id,
  lines: z.array(SaleLineInput).min(1).max(200),
  reason: z.string().trim().min(1).max(200),
});

/** round(x) = sign(x)·floor(|x| + 0.5) for a rational n/d, exact (BigInt). */
export function divRound(n: bigint, d: bigint): bigint {
  const neg = n < 0n !== d < 0n;
  const a = n < 0n ? -n : n;
  const b = d < 0n ? -d : d;
  const q = (2n * a + b) / (2n * b);
  return neg ? -q : q;
}

/** Line gross = unit price × quantity (thousandths), half-up. */
export function lineGross(unitPriceMinor: number, quantityMilli: number): number {
  return Number(divRound(BigInt(unitPriceMinor) * BigInt(quantityMilli), 1000n));
}

/** Splits D over the gross amounts proportionally; sums exactly to D (05 §4.2). */
export function allocate(total: number, weights: readonly number[]): number[] {
  const sum = weights.reduce((a, b) => a + b, 0);
  if (sum === 0 || total === 0) return weights.map(() => 0);
  const raw = weights.map((w) => {
    const n = BigInt(total) * BigInt(w);
    return { floor: Number(n / BigInt(sum)), rem: n % BigInt(sum) };
  });
  let left = total - raw.reduce((a, r) => a + r.floor, 0);
  const order = raw
    .map((r, i) => ({ i, rem: r.rem }))
    .sort((a, b) => (a.rem === b.rem ? a.i - b.i : a.rem > b.rem ? -1 : 1));
  const out = raw.map((r) => r.floor);
  for (const o of order) {
    if (left === 0) break;
    out[o.i] = (out[o.i] ?? 0) + 1;
    left -= 1;
  }
  return out;
}

/** Inclusive tax of a tax-inclusive amount (05 §2.2). */
export function inclusiveTax(amountMinor: number, rateBp: number): number {
  return Number(divRound(BigInt(amountMinor) * BigInt(rateBp), BigInt(10_000 + rateBp)));
}

export interface PricedLine {
  grossMinor: number;
  discountMinor: number;
  netMinor: number;
  taxMinor: number;
}

/** Prices a sale: per-line gross, allocated order discount, per-line inclusive tax, totals. */
export function priceSale(
  lines: readonly { unitPriceMinor: number; quantityMilli: number }[],
  orderDiscountMinor: number,
  taxRateBp: number,
): {
  lines: PricedLine[];
  subtotalMinor: number;
  discountMinor: number;
  taxMinor: number;
  totalMinor: number;
} {
  const gross = lines.map((l) => lineGross(l.unitPriceMinor, l.quantityMilli));
  const subtotal = gross.reduce((a, b) => a + b, 0);
  const discount = Math.min(orderDiscountMinor, subtotal);
  const shares = allocate(discount, gross);
  const priced = gross.map((g, i) => {
    const d = shares[i] ?? 0;
    const net = g - d;
    return {
      grossMinor: g,
      discountMinor: d,
      netMinor: net,
      taxMinor: inclusiveTax(net, taxRateBp),
    };
  });
  return {
    lines: priced,
    subtotalMinor: subtotal,
    discountMinor: discount,
    taxMinor: priced.reduce((a, l) => a + l.taxMinor, 0),
    totalMinor: subtotal - discount,
  };
}
