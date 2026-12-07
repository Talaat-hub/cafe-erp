import { z } from 'zod';

/** Dashboard and employee KPIs (Slice 2.6, Principal item D). Admin and Manager only. */
const Int = z.number().int();

/** UTC calendar day of an instant, `YYYY-MM-DD`. */
export function utcDay(d: Date): string {
  return d.toISOString().slice(0, 10);
}

/** Local business day `YYYY-MM-DD` (D-004: Africa/Cairo, never the device's UTC day). */
export function localDay(d: Date, timeZone = 'Africa/Cairo'): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone, dateStyle: 'short' }).format(d);
}

/** True only for a real proleptic-Gregorian calendar day: rejects 2026-02-31 and 2025-02-29. */
export function isCalendarDay(day: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return false;
  const d = new Date(`${day}T00:00:00.000Z`);
  return !Number.isNaN(d.getTime()) && utcDay(d) === day;
}

/** `day` shifted by `days`, calendar-exact: no 24-hour arithmetic, so DST cannot move the day. */
export function addDays(day: string, days: number): string {
  if (!isCalendarDay(day) || !Number.isInteger(days)) {
    throw new RangeError(`addDays: invalid day or offset (${day}, ${String(days)}).`);
  }
  const d = new Date(`${day}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return utcDay(d);
}

/** Inclusive number of calendar days in [from, to]. Both must be valid calendar days. */
export function daySpan(from: string, to: string): number {
  const start = Date.parse(`${from}T00:00:00.000Z`);
  const end = Date.parse(`${to}T00:00:00.000Z`);
  return Math.round((end - start) / 86_400_000) + 1;
}

/** Longest employee-KPI range accepted: one leap year, inclusive. */
export const MAX_KPI_DAYS = 366;

const Day = z.string().refine(isCalendarDay, 'Must be a real calendar day in YYYY-MM-DD form.');

export const DashboardSummary = z.strictObject({
  day: Day,
  today: z.strictObject({
    salesCount: Int,
    revenueMinor: Int,
    avgTicketMinor: Int,
    refundsMinor: Int,
  }),
  days: z.array(z.strictObject({ day: Day, salesCount: Int, revenueMinor: Int })),
  topProducts: z.array(z.strictObject({ name: z.string(), quantityMilli: Int, revenueMinor: Int })),
  lowStock: Int,
  dueFollowUps: Int,
});
export type DashboardSummary = z.infer<typeof DashboardSummary>;

/**
 * `kpi.employees` range. Exact-head stabilization (2026-12-07): the contract rejects impossible
 * calendar days, reversed ranges and spans longer than one leap year, so an invalid query is a
 * typed 400 and can never scan the whole history or reach the attendance day loop.
 */
export const KpiQuery = z
  .strictObject({ from: Day, to: Day })
  .refine((q) => q.from <= q.to, {
    message: '`from` must not be after `to`.',
    path: ['from'],
  })
  .refine((q) => daySpan(q.from, q.to) <= MAX_KPI_DAYS, {
    message: `Range must not exceed ${String(MAX_KPI_DAYS)} days.`,
    path: ['to'],
  });

export const EmployeeKpi = z.strictObject({
  userId: z.string(),
  name: z.string(),
  roles: z.array(z.string()),
  salesCount: Int,
  revenueMinor: Int,
  avgTicketMinor: Int,
  itemsMilli: Int,
  refundsCount: Int,
  refundsMinor: Int,
  /** From attendance (Slice 2.7); zero until punches exist. */
  daysPresent: Int,
  workedMinutes: Int,
  breakMinutes: Int,
  /** Revenue per worked hour, minor units; 0 without attendance. */
  revenuePerHourMinor: Int,
  daily: z.array(z.strictObject({ day: Day, revenueMinor: Int })),
});
export type EmployeeKpi = z.infer<typeof EmployeeKpi>;
