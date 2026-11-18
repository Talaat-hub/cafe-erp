import { z } from 'zod';

/** Dashboard and employee KPIs (Slice 2.6, Principal item D). Admin and Manager only. */
const Int = z.number().int();
const Day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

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

export const KpiQuery = z.strictObject({ from: Day, to: Day });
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
