import { describe, expect, it } from 'vitest';
import { loyaltyEarned, segmentOf } from './crm.ts';

describe('CRM rules (Slice 2.5)', () => {
  const now = new Date('2026-11-18T12:00:00Z');
  const base = {
    visits: 5,
    totalSpentMinor: 50_000,
    createdAt: '2026-01-01T00:00:00Z',
    lastPurchaseAt: '2026-11-10T00:00:00Z',
  };
  it('segments customers from stored stats', () => {
    expect(segmentOf(base, now)).toBe('regular');
    expect(segmentOf({ ...base, visits: 25 }, now)).toBe('vip');
    expect(segmentOf({ ...base, totalSpentMinor: 600_000 }, now)).toBe('vip');
    expect(segmentOf({ ...base, lastPurchaseAt: '2026-08-01T00:00:00Z' }, now)).toBe('inactive');
    expect(segmentOf({ ...base, createdAt: '2026-11-01T00:00:00Z' }, now)).toBe('new');
    expect(segmentOf({ ...base, visits: 1 }, now)).toBe('new');
  });
  it('earns 1 point per whole 10.00, rounding down', () => {
    expect(loyaltyEarned(999)).toBe(0);
    expect(loyaltyEarned(1000)).toBe(1);
    expect(loyaltyEarned(12_600)).toBe(12);
  });
});
