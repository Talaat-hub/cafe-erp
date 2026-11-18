import { useCallback, useEffect, useState } from 'react';
import { parsePunches, splitRows, type AttendanceDay, type CafeBridge } from '@cafe-erp/contracts';
import type { RpcError } from '@cafe-erp/contracts/errors';
import { ErrorLine, run } from '../ui.tsx';

const iso = (d: Date) => d.toISOString().slice(0, 10);
const hours = (m: number) => (m / 60).toFixed(2);
/** Machine clocks are local time: this PC's offset (Africa/Cairo on site). */
const offset = () => -new Date().getTimezoneOffset();

/** Clock in / out / break for the signed-in user (everyone). */
export function ClockButtons({ bridge }: { bridge: CafeBridge }) {
  const [last, setLast] = useState<string | null>(null);
  const [error, setError] = useState<RpcError | null>(null);
  const clock = async (type: 'in' | 'out' | 'break_out' | 'break_in') => {
    const r = await run(() => bridge.api('attendance.clock', { type }));
    setError(r.ok ? null : r.error);
    if (r.ok) setLast(`${type.replace('_', ' ')} at ${new Date(r.data.at).toLocaleTimeString()}`);
  };
  return (
    <div className="card" data-testid="clock">
      <h3>Attendance</h3>
      <p>
        <button type="button" data-testid="clock-in" onClick={() => void clock('in')}>
          Clock in
        </button>{' '}
        <button type="button" onClick={() => void clock('break_out')}>
          Start break
        </button>{' '}
        <button type="button" onClick={() => void clock('break_in')}>
          End break
        </button>{' '}
        <button type="button" onClick={() => void clock('out')}>
          Clock out
        </button>
      </p>
      {last !== null && <p role="status">Recorded: {last}</p>}
      <ErrorLine error={error} testId="clock-error" />
    </div>
  );
}

/** Attendance management (Slice 2.7, item E): machine import, number links, day summaries. */
export function AttendancePage({ bridge }: { bridge: CafeBridge }) {
  const [links, setLinks] = useState<{ userId: string; name: string; userNo: number | null }[]>([]);
  const [days, setDays] = useState<AttendanceDay[]>([]);
  const [from, setFrom] = useState(iso(new Date(Date.now() - 6 * 86_400_000)));
  const [to, setTo] = useState(iso(new Date()));
  const [report, setReport] = useState<string | null>(null);
  const [error, setError] = useState<RpcError | null>(null);

  const load = useCallback(async () => {
    const [l, d] = await Promise.all([
      run(() => bridge.api('attendance.links', {})),
      run(() => bridge.api('attendance.days', { from, to })),
    ]);
    if (l.ok) setLinks(l.data);
    if (d.ok) setDays(d.data);
    setError(l.ok ? (d.ok ? null : d.error) : l.error);
  }, [bridge, from, to]);
  useEffect(() => {
    void load();
  }, [load]);

  const importFile = async (file: File) => {
    const { punches, skipped } = parsePunches(splitRows(await file.text()), offset());
    let added = 0;
    let duplicates = 0;
    const unknown = new Set<number>();
    for (let i = 0; i < punches.length; i += 300) {
      const r = await run(() =>
        bridge.api('attendance.import', { punches: punches.slice(i, i + 300) }),
      );
      if (!r.ok) {
        setError(r.error);
        return;
      }
      added += r.data.added;
      duplicates += r.data.duplicates;
      for (const n of r.data.unknownUserNos) unknown.add(n);
    }
    setReport(
      `${String(added)} added, ${String(duplicates)} already imported, ${String(skipped)} unreadable rows` +
        (unknown.size > 0
          ? `; machine numbers not linked to a user: ${[...unknown].join(', ')}`
          : ''),
    );
    await load();
  };

  return (
    <section data-testid="page-attendance">
      <h2>Attendance</h2>
      <div className="card">
        <h3>Import from the fingerprint machine</h3>
        <p>
          Export the attendance log from the machine (USB: attlog.dat, or an Excel/CSV export) and
          choose the file. Importing the same file again does not double count.
        </p>
        <input
          type="file"
          accept=".dat,.txt,.csv,.tsv"
          data-testid="attendance-file"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f !== undefined) void importFile(f);
          }}
        />
        {report !== null && (
          <p role="status" data-testid="attendance-report">
            {report}
          </p>
        )}
      </div>
      <h3>Machine numbers</h3>
      <table>
        <tbody>
          {links.map((l) => (
            <tr key={l.userId}>
              <td>{l.name}</td>
              <td>
                <input
                  aria-label={`Machine number of ${l.name}`}
                  inputMode="numeric"
                  defaultValue={l.userNo ?? ''}
                  onBlur={(e) => {
                    const v = e.target.value.trim();
                    const userNo = v === '' ? null : Number(v);
                    if (userNo !== null && (!Number.isInteger(userNo) || userNo < 1)) return;
                    void run(() =>
                      bridge.api('attendance.link', { userId: l.userId, userNo }),
                    ).then(async (r) => {
                      setError(r.ok ? null : r.error);
                      await load();
                    });
                  }}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3>Days</h3>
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
      <ErrorLine error={error} testId="attendance-error" />
      <table data-testid="attendance-days">
        <thead>
          <tr>
            <th>Day</th>
            <th>Employee</th>
            <th>In</th>
            <th>Out</th>
            <th className="num">Worked (h)</th>
            <th className="num">Breaks (h)</th>
          </tr>
        </thead>
        <tbody>
          {days.map((d) => (
            <tr key={`${d.userId}${d.day}`}>
              <td>{d.day}</td>
              <td>{d.name}</td>
              <td>{d.firstIn === null ? '—' : new Date(d.firstIn).toLocaleTimeString()}</td>
              <td>
                {d.lastOut === null
                  ? d.open
                    ? 'still in'
                    : '—'
                  : new Date(d.lastOut).toLocaleTimeString()}
              </td>
              <td className="num">{hours(d.workedMinutes)}</td>
              <td className="num">{hours(d.breakMinutes)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
