import { describe, expect, it } from 'vitest';
import { allocate, divRound, inclusiveTax, lineGross, priceSale } from './pos.ts';

describe('POS pricing (05-DOMAIN-RULES §2, §4, §23.1)', () => {
  it('rounds half-up, symmetric for negatives', () => {
    expect(divRound(5n, 2n)).toBe(3n);
    expect(divRound(-5n, 2n)).toBe(-3n);
    expect(divRound(4n, 3n)).toBe(1n);
  });

  it('worked example 23.1: 2 × 70.00, 10% off, VAT 14% inclusive', () => {
    const p = priceSale([{ unitPriceMinor: 7000, quantityMilli: 2000 }], 1400, 1400);
    expect(p).toMatchObject({ subtotalMinor: 14000, discountMinor: 1400, totalMinor: 12600 });
    expect(p.taxMinor).toBe(1547);
    expect(inclusiveTax(14000, 1400)).toBe(1719); // 14000 − 12281 gross ex-tax
  });

  it('allocates an order discount exactly, largest remainder first, ties to the lowest index', () => {
    expect(allocate(100, [1, 1, 1])).toEqual([34, 33, 33]);
    expect(allocate(10, [333, 333, 334])).toEqual([3, 3, 4]);
    for (const [d, w] of [
      [999, [1234, 5678, 91011]],
      [1, [3, 3]],
      [0, [5, 5]],
    ] as const) {
      expect(allocate(d, w).reduce((a, b) => a + b, 0)).toBe(d);
    }
  });

  it('tax is per line and sums; a discount never exceeds the subtotal', () => {
    const p = priceSale(
      [
        { unitPriceMinor: 4500, quantityMilli: 1000 },
        { unitPriceMinor: 1999, quantityMilli: 3000 },
      ],
      100_000,
      1400,
    );
    expect(p.discountMinor).toBe(p.subtotalMinor);
    expect(p.totalMinor).toBe(0);
    expect(p.lines.reduce((a, l) => a + l.taxMinor, 0)).toBe(p.taxMinor);
  });

  it('weighs fractional quantities exactly (half-up)', () => {
    expect(lineGross(1999, 1500)).toBe(2999); // 29.985 → 29.99
    expect(lineGross(3333, 333)).toBe(1110); // 11.09889 → 11.10
  });
});
