import { describe, expect, it } from 'vitest';
import { formatMinor, parseMinor, ProductInput } from './catalog.ts';

describe('money and quantity text (ADR-005: integers only)', () => {
  it('parses amounts to minor units without floating point', () => {
    expect(parseMinor('12.50')).toBe(1250);
    expect(parseMinor('12,5')).toBe(1250);
    expect(parseMinor('0.07')).toBe(7);
    expect(parseMinor('19.99')).toBe(1999); // 19.99 * 100 is 1998.9999… in floating point
    expect(parseMinor('3')).toBe(300);
    expect(parseMinor('1.250', 3)).toBe(1250);
  });
  it('refuses what is not an amount', () => {
    for (const bad of ['', '-1', '1.234', 'abc', '1e3', '1.2.3', ' . ']) {
      expect(parseMinor(bad), bad).toBeNull();
    }
  });
  it('formats minor units', () => {
    expect(formatMinor(1250)).toBe('12.50');
    expect(formatMinor(7)).toBe('0.07');
    expect(formatMinor(-5)).toBe('-0.05');
    expect(formatMinor(1500, 3)).toBe('1.500');
  });
  it('a product price must be a non-negative integer', () => {
    const base = { name: 'Latte', sku: 'LAT', priceMinor: 4500 };
    expect(ProductInput.safeParse(base).success).toBe(true);
    expect(ProductInput.safeParse({ ...base, priceMinor: 45.5 }).success).toBe(false);
    expect(ProductInput.safeParse({ ...base, priceMinor: -1 }).success).toBe(false);
  });
});

describe('stock rules (Slice 2.3)', () => {
  it('signs movements: in positive, out negative', async () => {
    const { signedDelta } = await import('./inventory.ts');
    expect(signedDelta('receive', 1000)).toBe(1000);
    expect(signedDelta('adjust-in', 5)).toBe(5);
    expect(signedDelta('return', 5)).toBe(5);
    expect(signedDelta('adjust-out', 5)).toBe(-5);
    expect(signedDelta('waste', 5)).toBe(-5);
    expect(signedDelta('sale', 5)).toBe(-5);
  });
  it('moving average cost, integer and half-up (D-014)', async () => {
    const { movingAverage } = await import('./inventory.ts');
    expect(movingAverage(0, 0, 10_000, 1500)).toBe(1500);
    // 10 at 15.00 + 5 at 18.00 = 240.00 / 15 = 16.00
    expect(movingAverage(10_000, 1500, 5_000, 1800)).toBe(1600);
    // 1 at 1.00 + 2 at 1.00... + rounding: 1 at 1.00 + 2 at 2.00 = 5.00/3 = 1.666 -> 1.67
    expect(movingAverage(1_000, 100, 2_000, 200)).toBe(167);
    // negative stock never counts as value
    expect(movingAverage(-500, 999, 1_000, 300)).toBe(300);
    // big numbers stay exact: (9e8 × 999 999 999 + 1e8 × 1) / 1e9 = 899 999 999.2 → 899 999 999
    expect(movingAverage(900_000_000, 999_999_999, 100_000_000, 1)).toBe(899_999_999);
  });
});
