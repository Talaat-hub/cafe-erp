import { useCallback, useEffect, useState } from 'react';
import {
  addDays,
  formatMinor,
  localDay,
  type CafeBridge,
  type DashboardSummary,
  type EmployeeKpi,
} from '@cafe-erp/contracts';
import type { RpcError } from '@cafe-erp/contracts/errors';
import { ErrorLine, run } from '../ui.tsx';

/** Accessible SVG bar chart: values are also in the table/labels; no chart library needed. */
export function BarChart({
  title,
  bars,
  format,
}: {
  title: string;
  bars: { label: string; value: number }[];
  format: (v: number) => string;
}) {
  const max = Math.max(1, ...bars.map((b) => b.value));
  const w = 36;
  const h = 140;
  return (
    <figure className="chart">
      <figcaption>{title}</figcaption>
      <svg
        role="img"
        aria-label={title}
        viewBox={`0 0 ${String(bars.length * w + 8)} ${String(h + 34)}`}
        width="100%"
      >
        {bars.map((b, i) => {
          const bh = Math.round((b.value / max) * h);
          return (
            <g key={b.label} transform={`translate(${String(i * w + 4)},0)`}>
              <title>{`${b.label}: ${format(b.value)}`}</title>
              <rect x={4} y={h - bh + 12} width={w - 8} height={bh} className="bar" />
              <text x={w / 2} y={h + 26} textAnchor="middle" className="axis">
                {b.label}
              </text>
              <text x={w / 2} y={h - bh + 9} textAnchor="middle" className="value">
                {b.value === 0 ? '' : format(b.value)}
              </text>
            </g>
          );
        })}
      </svg>
    </figure>
  );
}

const money = (v: number) => formatMinor(v).replace(/\.00$/, '');
/** Cairo business day, never the device's UTC day (D-004). */
const initialRange = () => {
  const today = localDay(new Date());
  return { from: addDays(today, -29), to: today };
};

/** Dashboard and employee KPIs (Slice 2.6, item D). Admin and Manager. */
export function DashboardPage({ bridge }: { bridge: CafeBridge }) {
  const [s, setS] = useState<DashboardSummary | null>(null);
  const [kpis, setKpis] = useState<EmployeeKpi[]>([]);
  const [range] = useState(initialRange);
  const [from, setFrom] = useState(range.from);
  const [to, setTo] = useState(range.to);
  const [picked, setPicked] = useState<string | null>(null);
  const [error, setError] = useState<RpcError | null>(null);

  const load = useCallback(async () => {
    const [a, b] = await Promise.all([
      run(() => bridge.api('dashboard.summary', {})),
      run(() => bridge.api('kpi.employees', { from, to })),
    ]);
    if (a.ok) setS(a.data);
    if (b.ok) setKpis(b.data);
    setError(a.ok ? (b.ok ? null : b.error) : a.error);
  }, [bridge, from, to]);
  useEffect(() => {
    void load();
  }, [load]);

  const one = kpis.find((k) => k.userId === picked) ?? null;

  return (
    <section data-testid="page-dashboard">
      <h2>Dashboard</h2>
      <ErrorLine error={error} testId="dashboard-error" />
      {s !== null && (
        <>
          <div className="tiles">
            <div className="tile" data-testid="tile-revenue">
              <span>Sales today</span>
              <strong>{formatMinor(s.today.revenueMinor)}</strong>
            </div>
            <div className="tile">
              <span>Tickets</span>
              <strong>{s.today.salesCount}</strong>
            </div>
            <div className="tile">
              <span>Average ticket</span>
              <strong>{formatMinor(s.today.avgTicketMinor)}</strong>
            </div>
            <div className="tile">
              <span>Returns today</span>
              <strong>{formatMinor(s.today.refundsMinor)}</strong>
            </div>
            <div className={s.lowStock > 0 ? 'tile warn' : 'tile'}>
              <span>Low stock</span>
              <strong>{s.lowStock}</strong>
            </div>
            <div className="tile">
              <span>Follow-ups due</span>
              <strong>{s.dueFollowUps}</strong>
            </div>
          </div>
          <BarChart
            title="Sales, last 7 days"
            bars={s.days.map((d) => ({ label: d.day.slice(5), value: d.revenueMinor }))}
            format={money}
          />
          <h3>Top products (30 days)</h3>
          <table>
            <tbody>
              {s.topProducts.map((p) => (
                <tr key={p.name}>
                  <td>{p.name}</td>
                  <td className="num">{formatMinor(p.quantityMilli, 3)}</td>
                  <td className="num">{formatMinor(p.revenueMinor)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
      <h3>Employee performance</h3>
      <p>
        <label>
          From{' '}
          <input
            type="date"
            value={from}
            onChange={(e) => {
              setFrom(e.target.value);
            }}
          />
        </label>{' '}
        <label>
          To{' '}
          <input
            type="date"
            value={to}
            onChange={(e) => {
              setTo(e.target.value);
            }}
          />
        </label>
      </p>
      <BarChart
        title="Sales by employee"
        bars={kpis.map((k) => ({ label: k.name.slice(0, 6), value: k.revenueMinor }))}
        format={money}
      />
      <table data-testid="kpi-table">
        <thead>
          <tr>
            <th>Employee</th>
            <th className="num">Sales</th>
            <th className="num">Revenue</th>
            <th className="num">Avg ticket</th>
            <th className="num">Returns</th>
            <th className="num">Days</th>
            <th className="num">Hours</th>
            <th className="num">Breaks (h)</th>
            <th className="num">Per hour</th>
          </tr>
        </thead>
        <tbody>
          {kpis.map((k) => (
            <tr
              key={k.userId}
              className="clickable"
              onClick={() => {
                setPicked(k.userId);
              }}
            >
              <td>{k.name}</td>
              <td className="num">{k.salesCount}</td>
              <td className="num">{formatMinor(k.revenueMinor)}</td>
              <td className="num">{formatMinor(k.avgTicketMinor)}</td>
              <td className="num">{formatMinor(k.refundsMinor)}</td>
              <td className="num">{k.daysPresent}</td>
              <td className="num">{(k.workedMinutes / 60).toFixed(1)}</td>
              <td className="num">{(k.breakMinutes / 60).toFixed(1)}</td>
              <td className="num">{formatMinor(k.revenuePerHourMinor)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {one !== null && (
        <BarChart
          title={`${one.name}: sales per day`}
          bars={one.daily.map((d) => ({ label: d.day.slice(5), value: d.revenueMinor }))}
          format={money}
        />
      )}
    </section>
  );
}
