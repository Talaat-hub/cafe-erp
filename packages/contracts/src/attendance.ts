import { z } from 'zod';

/*
 * Attendance (Slice 2.7, Principal item E). The fingerprint machine's user number is linked to an
 * app user. Punches come from the machine (file import now; a live device port is wired for later)
 * or from the app (clock in / out / break). No database here: parsing and the day rules are pure.
 */
export const PUNCH_TYPES = ['in', 'out', 'break_out', 'break_in', 'punch'] as const;
export type PunchType = (typeof PUNCH_TYPES)[number];

export const PunchInput = z.strictObject({
  userNo: z.number().int().min(1).max(999_999),
  at: z.iso.datetime(),
  type: z.enum(PUNCH_TYPES),
});
export type PunchInput = z.infer<typeof PunchInput>;
export const ImportPunches = z.strictObject({ punches: z.array(PunchInput).min(1).max(300) });
export const ImportResult = z.strictObject({
  added: z.number().int(),
  duplicates: z.number().int(),
  unknownUserNos: z.array(z.number().int()),
});

export const AttendanceLink = z.strictObject({
  userId: z.string().min(1).max(64),
  userNo: z.number().int().min(1).max(999_999).nullable(),
});

export const AttendanceDay = z.strictObject({
  userId: z.string(),
  name: z.string(),
  day: z.string(),
  firstIn: z.string().nullable(),
  lastOut: z.string().nullable(),
  workedMinutes: z.number().int(),
  breakMinutes: z.number().int(),
  open: z.boolean(),
});
export type AttendanceDay = z.infer<typeof AttendanceDay>;

const H = {
  user: [
    'ac-no',
    'ac-no.',
    'ac no',
    'no.',
    'no',
    'user id',
    'userid',
    'user no',
    'user no.',
    'pin',
    'enroll no',
    'enrollnumber',
    'emp no',
    'employee no',
    'id',
    'رقم المستخدم',
    'الرقم',
    'رقم الموظف',
  ],
  datetime: [
    'date/time',
    'datetime',
    'date time',
    'checktime',
    'check time',
    'time stamp',
    'التاريخ والوقت',
  ],
  date: ['date', 'التاريخ'],
  time: ['time', 'الوقت'],
  status: ['status', 'state', 'type', 'punch state', 'checktype', 'check type', 'الحالة', 'النوع'],
};
const STATUS: Record<string, PunchType> = {
  '0': 'in',
  'c/in': 'in',
  'check in': 'in',
  checkin: 'in',
  in: 'in',
  'clock in': 'in',
  i: 'in',
  حضور: 'in',
  دخول: 'in',
  '1': 'out',
  'c/out': 'out',
  'check out': 'out',
  checkout: 'out',
  out: 'out',
  'clock out': 'out',
  o: 'out',
  انصراف: 'out',
  خروج: 'out',
  '2': 'break_out',
  'break out': 'break_out',
  'بداية استراحة': 'break_out',
  استراحة: 'break_out',
  '3': 'break_in',
  'break in': 'break_in',
  'نهاية استراحة': 'break_in',
  'عودة من استراحة': 'break_in',
  '4': 'in',
  'overtime in': 'in',
  '5': 'out',
  'overtime out': 'out',
};
const norm = (s: string | undefined) => (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ');

/** "2026-11-16 08:01:22", "16/11/2026 8:01 AM" … as machine-local time → ISO (UTC). */
export function parseMachineTime(value: string, tzOffsetMinutes: number): string | null {
  const v = value.trim();
  const m =
    /^(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?$/i.exec(v) ??
    /^(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?$/i.exec(v);
  if (m === null) return null;
  const [y, mo, d] =
    (m[1] ?? '').length === 4
      ? [+(m[1] ?? 0), +(m[2] ?? 0), +(m[3] ?? 0)]
      : [+(m[3] ?? 0), +(m[2] ?? 0), +(m[1] ?? 0)];
  let hour = +(m[4] ?? 0);
  const ampm = m[7]?.toLowerCase();
  if (ampm === 'pm' && hour < 12) hour += 12;
  if (ampm === 'am' && hour === 12) hour = 0;
  const utc = Date.UTC(y, mo - 1, d, hour, +(m[5] ?? 0), +(m[6] ?? 0)) - tzOffsetMinutes * 60_000;
  const check = new Date(utc + tzOffsetMinutes * 60_000);
  if (Number.isNaN(utc) || check.getUTCDate() !== d || check.getUTCMonth() !== mo - 1) return null;
  return new Date(utc).toISOString();
}

/** Splits a CSV/TSV/attlog text into rows (commas, tabs or semicolons; quotes allowed). */
export function splitRows(text: string): string[][] {
  return text
    .split(/\r?\n/)
    .filter((l) => l.trim() !== '')
    .map((l) => {
      const sep = l.includes('\t') ? '\t' : l.includes(';') && !l.includes(',') ? ';' : ',';
      return l.split(sep).map((c) => c.trim().replace(/^"(.*)"$/, '$1'));
    });
}

/**
 * Rows from the machine's export. With a header row: user number, date/time (or date + time) and
 * status columns found by name (English or Arabic). Without one: the ZKTeco `attlog.dat` order
 * (user, date-time, device, state, …). Unparseable rows are counted, never guessed.
 */
export function parsePunches(
  rows: string[][],
  tzOffsetMinutes: number,
): { punches: PunchInput[]; skipped: number } {
  const header = (rows[0] ?? []).map(norm);
  const find = (names: string[]) => header.findIndex((h) => names.includes(h));
  const hasHeader = find(H.user) >= 0 && (find(H.datetime) >= 0 || find(H.date) >= 0);
  const col = hasHeader
    ? {
        user: find(H.user),
        datetime: find(H.datetime),
        date: find(H.date),
        time: find(H.time),
        status: find(H.status),
      }
    : { user: 0, datetime: 1, date: -1, time: -1, status: 3 };
  const punches: PunchInput[] = [];
  let skipped = 0;
  for (const r of hasHeader ? rows.slice(1) : rows) {
    const userNo = Number((r[col.user] ?? '').trim());
    const when =
      col.datetime >= 0 ? (r[col.datetime] ?? '') : `${r[col.date] ?? ''} ${r[col.time] ?? ''}`;
    const at = parseMachineTime(when, tzOffsetMinutes);
    if (!Number.isInteger(userNo) || userNo < 1 || at === null) {
      skipped += 1;
      continue;
    }
    punches.push({
      userNo,
      at,
      type: col.status >= 0 ? (STATUS[norm(r[col.status])] ?? 'punch') : 'punch',
    });
  }
  return { punches, skipped };
}

export interface DaySummary {
  firstIn: string | null;
  lastOut: string | null;
  workedMinutes: number;
  breakMinutes: number;
  open: boolean;
}

/**
 * One person's punches on one day, oldest first. Work runs from "in" (or the end of a break) to
 * "out" (or the start of a break); a break from break-out to break-in. Punches without a status
 * alternate in, out, in, out. A missing clock-out leaves the last period uncounted (open).
 */
export function summarizeDay(punches: readonly { at: string; type: PunchType }[]): DaySummary {
  let start: number | null = null;
  let breakStart: number | null = null;
  let worked = 0;
  let breaks = 0;
  let firstIn: string | null = null;
  let lastOut: string | null = null;
  for (const [i, p] of punches.entries()) {
    const t = Date.parse(p.at);
    const type = p.type === 'punch' ? (i % 2 === 0 ? 'in' : 'out') : p.type;
    if (type === 'in' || type === 'break_in') {
      if (type === 'break_in' && breakStart !== null) {
        breaks += t - breakStart;
        breakStart = null;
      }
      start ??= t;
      if (type === 'in') firstIn ??= p.at;
    } else {
      if (start !== null) {
        worked += t - start;
        start = null;
      }
      if (type === 'break_out') breakStart = t;
      else lastOut = p.at;
    }
  }
  return {
    firstIn,
    lastOut,
    workedMinutes: Math.round(worked / 60_000),
    breakMinutes: Math.round(breaks / 60_000),
    open: start !== null,
  };
}
