import type { Document } from 'mongodb';
import { addDays, localDay } from '@cafe-erp/contracts/dashboard';
import type { DashboardSummary, EmployeeKpi } from '@cafe-erp/contracts/dashboard';
import type { StoreDb } from '../infrastructure/store-db.ts';
import type { Scope } from './auth-service.ts';
import type { CrmService } from './crm-service.ts';
import type { InventoryService } from './inventory-service.ts';

/** Per user and period: from attendance (Slice 2.7). */
export type AttendanceTotals = (
  from: string,
  to: string,
) => Promise<Map<string, { daysPresent: number; workedMinutes: number; breakMinutes: number }>>;

interface Line {
  productId: string;
  name: string;
  quantityMilli: number;
  netMinor: number;
}
interface SaleRow {
  _id: string;
  day: string;
  by: string;
  totalMinor: number;
  lines: Line[];
}
interface ReturnRow {
  saleId: string;
  at: string;
  by: string;
  refundMinor: number;
}

const avg = (total: number, n: number) => (n === 0 ? 0 : Math.round(total / n));

/**
 * Dashboard and employee KPIs (Slice 2.6, item D). Read-only aggregates over sales, returns,
 * stock, follow-ups and attendance. A Manager never sees the Admin's figures (like the user list).
 */
export class DashboardService {
  private readonly s: StoreDb;
  private readonly inventory: InventoryService;
  private readonly crm: CrmService;
  private readonly attendance: AttendanceTotals;
  constructor(
    s: StoreDb,
    inventory: InventoryService,
    crm: CrmService,
    attendance: AttendanceTotals = () =>
      Promise.resolve(
        new Map<string, { daysPresent: number; workedMinutes: number; breakMinutes: number }>(),
      ),
  ) {
    this.s = s;
    this.inventory = inventory;
    this.crm = crm;
    this.attendance = attendance;
  }

  private sales(from: string, to: string) {
    return this.s
      .col<SaleRow & Document>('sales')
      .find(
        { storeId: this.s.storeId, day: { $gte: from, $lte: to } },
        { projection: { _id: 1, day: 1, by: 1, totalMinor: 1, lines: 1 } },
      )
      .toArray();
  }

  /**
   * Refunds on the given sales. `sale_returns.by` is the user who processed the return, so an
   * employee KPI credits the processor (not the original seller); the policy question is recorded
   * in `handoff/STATE-AUDIT-2026-12-07.md` and must not change without an owner decision.
   */
  private returns(saleIds: string[]) {
    return this.s
      .col<ReturnRow & Document>('sale_returns')
      .find({ storeId: this.s.storeId, saleId: { $in: saleIds } })
      .toArray();
  }

  async summary(): Promise<DashboardSummary> {
    const now = this.s.now();
    const today = localDay(now);
    // Calendar arithmetic, not `now - 6 × 24h`: a DST change must not duplicate or skip a day.
    const days = Array.from({ length: 7 }, (_, i) => addDays(today, i - 6));
    const month = addDays(today, -29);
    const sales = await this.sales(month, today);
    const todays = sales.filter((x) => x.day === today);
    // "Returns today" = refunds recorded against the sales made today; the return's own timestamp
    // is not filtered (current 2.6 behaviour, see the audit note on attribution).
    const refunds = await this.returns(todays.map((x) => x._id));
    const revenue = todays.reduce((a, x) => a + x.totalMinor, 0);
    const top = new Map<string, { name: string; quantityMilli: number; revenueMinor: number }>();
    for (const sale of sales) {
      for (const l of sale.lines) {
        const t = top.get(l.productId) ?? { name: l.name, quantityMilli: 0, revenueMinor: 0 };
        t.quantityMilli += l.quantityMilli;
        t.revenueMinor += l.netMinor;
        top.set(l.productId, t);
      }
    }
    return {
      day: today,
      today: {
        salesCount: todays.length,
        revenueMinor: revenue,
        avgTicketMinor: avg(revenue, todays.length),
        refundsMinor: refunds.reduce((a, x) => a + x.refundMinor, 0),
      },
      days: days.map((day) => {
        const ofDay = sales.filter((x) => x.day === day);
        return {
          day,
          salesCount: ofDay.length,
          revenueMinor: ofDay.reduce((a, x) => a + x.totalMinor, 0),
        };
      }),
      topProducts: [...top.values()].sort((a, b) => b.revenueMinor - a.revenueMinor).slice(0, 10),
      lowStock: (await this.inventory.low()).length,
      dueFollowUps: (await this.crm.dueTasks(today)).length,
    };
  }

  async employees(scope: Scope, from: string, to: string): Promise<EmployeeKpi[]> {
    const [users, roles, sales, presence] = await Promise.all([
      this.s.col<Document>('users').find({ storeId: this.s.storeId }).toArray(),
      this.s.col<Document>('roles').find({ storeId: this.s.storeId }).toArray(),
      this.sales(from, to),
      this.attendance(from, to),
    ]);
    const refunds = await this.returns(sales.map((x) => x._id));
    const roleName = new Map(roles.map((r) => [String(r['_id']), String(r['name'])]));
    const admin = scope.roles.includes('owner');
    return users
      .map((u) => {
        const id = String(u['_id']);
        const userRoles = (u['roleIds'] as string[]).map((r) => roleName.get(r) ?? r);
        const mine = sales.filter((x) => x.by === id);
        const back = refunds.filter((x) => x.by === id);
        const revenue = mine.reduce((a, x) => a + x.totalMinor, 0);
        const p = presence.get(id) ?? { daysPresent: 0, workedMinutes: 0, breakMinutes: 0 };
        const daily = new Map<string, number>();
        for (const x of mine) daily.set(x.day, (daily.get(x.day) ?? 0) + x.totalMinor);
        return {
          userId: id,
          name: String(u['displayName']),
          roles: userRoles,
          salesCount: mine.length,
          revenueMinor: revenue,
          avgTicketMinor: avg(revenue, mine.length),
          itemsMilli: mine.reduce(
            (a, x) => a + x.lines.reduce((b, l) => b + l.quantityMilli, 0),
            0,
          ),
          refundsCount: back.length,
          refundsMinor: back.reduce((a, x) => a + x.refundMinor, 0),
          ...p,
          revenuePerHourMinor:
            p.workedMinutes === 0 ? 0 : Math.round((revenue * 60) / p.workedMinutes),
          daily: [...daily.entries()].sort().map(([day, revenueMinor]) => ({ day, revenueMinor })),
        };
      })
      .filter((k) => admin || !k.roles.includes('owner'))
      .sort((a, b) => b.revenueMinor - a.revenueMinor);
  }
}
