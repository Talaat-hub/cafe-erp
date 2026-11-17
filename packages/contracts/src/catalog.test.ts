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
