import { z } from 'zod';

/*
 * Stock movements (Slice 2.3). Append-only: a mistake is corrected by another movement.
 * Quantities are integer thousandths of the product's unit, costs integer minor units (ADR-005).
 */
const Id = z.string().min(1).max(64);
const Milli = z.number().int().min(1).max(1_000_000_000);

export const STOCK_KINDS = [
  'receive',
  'adjust-in',
  'adjust-out',
  'waste',
  'sale',
  'return',
] as const;
export type StockKind = (typeof STOCK_KINDS)[number];
/** Kinds a person enters on the inventory screen; sale and return come from the POS. */
export const MANUAL_KINDS = ['receive', 'adjust-in', 'adjust-out', 'waste'] as const;

export const StockMoveInput = z.strictObject({
  productId: Id,
  kind: z.enum(MANUAL_KINDS),
  quantityMilli: Milli,
  /** Receive only: cost per unit, feeding the moving average (D-014). */
  unitCostMinor: z.number().int().min(0).max(1_000_000_000).nullable().default(null),
  reason: z.string().trim().max(200).default(''),
});
export type StockMoveInput = z.infer<typeof StockMoveInput>;

export const StockMovement = z.strictObject({
  id: Id,
  productId: Id,
  kind: z.enum(STOCK_KINDS),
  /** Signed: positive in, negative out. */
  deltaMilli: z.number().int(),
  balanceAfterMilli: z.number().int(),
  unitCostMinor: z.number().int().nullable(),
  reason: z.string(),
  reference: z.string(),
  at: z.string(),
  by: z.string(),
});
export type StockMovement = z.infer<typeof StockMovement>;

export const StockHistoryInput = z.strictObject({
  productId: Id.nullable().default(null),
  limit: z.number().int().min(1).max(500).default(100),
});

/** Signed delta of a movement kind (in = +, out = −). */
export function signedDelta(kind: StockKind, quantityMilli: number): number {
  return kind === 'receive' || kind === 'adjust-in' || kind === 'return'
    ? quantityMilli
    : -quantityMilli;
}

/**
 * Moving weighted average cost after receiving (D-014), integer minor units, half-up.
 * Uses BigInt: stock (thousandths) × cost can exceed 2^53.
 */
export function movingAverage(
  stockMilli: number,
  costMinor: number,
  inMilli: number,
  unitCostMinor: number,
): number {
  const before = BigInt(Math.max(stockMilli, 0));
  const total = before + BigInt(inMilli);
  if (total === 0n) return unitCostMinor;
  const value = before * BigInt(costMinor) + BigInt(inMilli) * BigInt(unitCostMinor);
  return Number((value * 2n + total) / (2n * total));
}
