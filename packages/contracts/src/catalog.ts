import { z } from 'zod';

/*
 * Catalog (Slice 2.2): categories, units, products. Money is integer minor units (piastres) and
 * quantities integer thousandths (ADR-005): never floats.
 */
const Id = z.string().min(1).max(64);
const Name = z.string().trim().min(1).max(80);
const Minor = z.number().int().min(0).max(1_000_000_000);
const Milli = z.number().int().min(0).max(1_000_000_000);

export const Category = z.strictObject({ id: Id, name: Name, active: z.boolean() });
export type Category = z.infer<typeof Category>;
export const CategoryInput = z.strictObject({ name: Name });

export const Unit = z.strictObject({
  id: Id,
  name: Name,
  abbreviation: z.string().trim().min(1).max(12),
  active: z.boolean(),
});
export type Unit = z.infer<typeof Unit>;
export const UnitInput = z.strictObject({
  name: Name,
  abbreviation: z.string().trim().min(1).max(12),
});

export const ProductInput = z.strictObject({
  name: Name,
  sku: z.string().trim().min(1).max(40),
  barcode: z.string().trim().max(40).default(''),
  categoryId: Id.nullable().default(null),
  unitId: Id.nullable().default(null),
  priceMinor: Minor,
  costMinor: Minor.default(0),
  /** Low-stock threshold, in thousandths of the unit. */
  minStockMilli: Milli.default(0),
});
export type ProductInput = z.infer<typeof ProductInput>;
export const Product = ProductInput.extend({
  id: Id,
  active: z.boolean(),
  /** Current stock in thousandths of the unit; changed only by stock movements (Slice 2.3). */
  stockMilli: z.number().int(),
});
export type Product = z.infer<typeof Product>;

export const IdInput = z.strictObject({ id: Id });
export const Updated = <T extends z.ZodRawShape>(shape: z.ZodObject<T>) =>
  z.strictObject({ id: Id, changes: shape });

/** "12.50" → 1250 (two decimals), without floating point. Null when not a valid amount. */
export function parseMinor(text: string, decimals = 2): number | null {
  const m = new RegExp(`^(\\d{1,9})(?:[.,](\\d{1,${String(decimals)}}))?$`).exec(text.trim());
  if (m === null) return null;
  const frac = (m[2] ?? '').padEnd(decimals, '0');
  return Number(m[1]) * 10 ** decimals + Number(frac === '' ? '0' : frac);
}

/** 1250 → "12.50". */
export function formatMinor(minor: number, decimals = 2): string {
  const sign = minor < 0 ? '-' : '';
  const abs = Math.abs(minor);
  const unit = 10 ** decimals;
  return `${sign}${String(Math.trunc(abs / unit))}.${String(abs % unit).padStart(decimals, '0')}`;
}
