import { describe, expect, it } from 'vitest';
import { parseMachineTime, parsePunches, splitRows, summarizeDay } from './attendance.ts';

const CAIRO = 120; // UTC+2 (machine clocks are local)

describe('fingerprint machine exports (Principal item E)', () => {
  it('reads a ZKTeco attlog.dat (no header, tab separated)', () => {
    const text =
      '    7\t2026-11-16 08:01:22\t1\t0\t1\t0\n    7\t2026-11-16 17:02:00\t1\t1\t1\t0\nbad line\n';
    const { punches, skipped } = parsePunches(splitRows(text), CAIRO);
    expect(punches).toEqual([
      { userNo: 7, at: '2026-11-16T06:01:22.000Z', type: 'in' },
      { userNo: 7, at: '2026-11-16T15:02:00.000Z', type: 'out' },
    ]);
    expect(skipped).toBe(1);
  });

  it('reads an Excel/CSV export with Arabic headers and day-first dates', () => {
    const text =
      'رقم الموظف,التاريخ والوقت,الحالة\n12,16/11/2026 9:00 AM,حضور\n12,16/11/2026 1:00 PM,استراحة\n';
    const { punches } = parsePunches(splitRows(text), CAIRO);
    expect(punches.map((p) => p.type)).toEqual(['in', 'break_out']);
    expect(punches[1]?.at).toBe('2026-11-16T11:00:00.000Z');
  });

  it('refuses impossible dates instead of rolling them over', () => {
    expect(parseMachineTime('2026-02-30 08:00', CAIRO)).toBeNull();
    expect(parseMachineTime('2026-11-16 08:00', 0)).toBe('2026-11-16T08:00:00.000Z');
  });

  it('works out worked and break minutes; an open shift is not counted', () => {
    const at = (h: number, m = 0) => new Date(Date.UTC(2026, 10, 16, h, m)).toISOString();
    expect(
      summarizeDay([
        { at: at(8), type: 'in' },
        { at: at(12), type: 'break_out' },
        { at: at(12, 30), type: 'break_in' },
        { at: at(17), type: 'out' },
      ]),
    ).toMatchObject({ workedMinutes: 510, breakMinutes: 30, open: false });
    expect(summarizeDay([{ at: at(8), type: 'in' }])).toMatchObject({
      workedMinutes: 0,
      open: true,
    });
    // statusless punches alternate in/out
    expect(
      summarizeDay([
        { at: at(9), type: 'punch' },
        { at: at(10), type: 'punch' },
      ]),
    ).toMatchObject({ workedMinutes: 60 });
  });
});
