import { describe, expect, it } from 'vitest';
import {
  KpiQuery,
  MAX_KPI_DAYS,
  addDays,
  daySpan,
  isCalendarDay,
  localDay,
  utcDay,
} from './dashboard.ts';

describe('Dashboard calendar helpers (D-004: Africa/Cairo, calendar-exact)', () => {
  it('accepts only real calendar days', () => {
    expect(isCalendarDay('2026-12-07')).toBe(true);
    expect(isCalendarDay('2024-02-29')).toBe(true); // leap year
    expect(isCalendarDay('2000-02-29')).toBe(true); // 400-year rule
    expect(isCalendarDay('2025-02-29')).toBe(false);
    expect(isCalendarDay('1900-02-29')).toBe(false); // 100-year rule
    expect(isCalendarDay('2026-02-31')).toBe(false);
    expect(isCalendarDay('2026-04-31')).toBe(false);
    expect(isCalendarDay('2026-13-01')).toBe(false);
    expect(isCalendarDay('2026-00-10')).toBe(false);
    expect(isCalendarDay('2026-01-00')).toBe(false);
    expect(isCalendarDay('2026-1-01')).toBe(false);
    expect(isCalendarDay('07-12-2026')).toBe(false);
  });

  it('shifts by calendar days across leap days and year boundaries, never by 24 hours', () => {
    expect(addDays('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDays('2024-02-29', 1)).toBe('2024-03-01');
    expect(addDays('2025-02-28', 1)).toBe('2025-03-01');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2027-01-01', -1)).toBe('2026-12-31');
    expect(addDays('2026-12-07', -6)).toBe('2026-12-01');
    expect(addDays('2026-12-07', 0)).toBe('2026-12-07');
    expect(() => addDays('2026-02-31', 1)).toThrow(/invalid day/);
    expect(() => addDays('2026-12-07', 1.5)).toThrow(/invalid day/);
  });

  it('computes the Cairo business day, not the UTC day, around local midnight', () => {
    // 22:00Z on 7 December is 00:00 on 8 December in Cairo (UTC+2).
    const instant = new Date('2026-12-07T22:00:00.000Z');
    expect(utcDay(instant)).toBe('2026-12-07');
    expect(localDay(instant)).toBe('2026-12-08');
    expect(localDay(new Date('2026-12-07T21:59:59.999Z'))).toBe('2026-12-07');
    // Summer DST in Cairo is UTC+3: 21:00Z is already the next local day.
    expect(localDay(new Date('2026-07-01T21:00:00.000Z'))).toBe('2026-07-02');
  });

  it('counts calendar days inclusively', () => {
    expect(daySpan('2026-12-07', '2026-12-07')).toBe(1);
    expect(daySpan('2026-12-01', '2026-12-07')).toBe(7);
    expect(daySpan('2024-01-01', '2024-12-31')).toBe(366); // leap year
    expect(daySpan('2026-01-01', '2026-12-31')).toBe(365);
  });
});

describe('KpiQuery range validation', () => {
  const parse = (from: string, to: string) => KpiQuery.safeParse({ from, to });

  it('accepts a same-day range and one full leap year', () => {
    expect(parse('2026-12-07', '2026-12-07').success).toBe(true);
    expect(parse('2024-01-01', '2024-12-31').success).toBe(true);
    expect(daySpan('2024-01-01', '2024-12-31')).toBe(MAX_KPI_DAYS);
  });

  it('rejects an impossible calendar day', () => {
    expect(parse('2026-02-31', '2026-03-01').success).toBe(false);
    expect(parse('2025-02-29', '2025-03-01').success).toBe(false);
  });

  it('rejects a reversed range', () => {
    expect(parse('2026-12-08', '2026-12-07').success).toBe(false);
  });

  it('rejects a range longer than MAX_KPI_DAYS', () => {
    expect(parse('2024-01-01', '2025-01-01').success).toBe(false);
    const result = parse('2024-01-01', '2025-01-01');
    expect(result.success).toBe(false);
    if (!result.success) {
      expect(result.error.issues.some((i) => i.message.includes('366'))).toBe(true);
    }
  });

  it('rejects extra keys', () => {
    expect(KpiQuery.safeParse({ from: '2026-12-07', to: '2026-12-07', extra: 1 }).success).toBe(
      false,
    );
  });
});
