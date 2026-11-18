import { MongoServerError, type Document } from 'mongodb';
import {
  summarizeDay,
  type AttendanceDay,
  type PunchInput,
  type PunchType,
} from '@cafe-erp/contracts/attendance';
import { ERROR_CODES } from '@cafe-erp/contracts/errors';
import type { StoreDb } from '../infrastructure/store-db.ts';
import type { Scope } from './auth-service.ts';
import { AppError } from './errors.ts';
import { localDay } from './pos-service.ts';

/**
 * The fingerprint machine wire (item E). A device adapter (e.g. ZKTeco over TCP 4370, or the
 * vendor SDK) implements this and the Store Node pulls punches on a schedule. Shortcut: none ships
 * yet; punches arrive by file import or in-app clocking until a device is tested on real hardware.
 */
export interface AttendanceDevicePort {
  readonly name: string;
  /** Punches recorded since `since` (ISO), oldest first. */
  pull(since: string): Promise<PunchInput[]>;
}

interface PunchDoc extends Document {
  _id: string;
  storeId: string;
  key: string;
  userNo: number | null;
  userId: string | null;
  at: string;
  type: PunchType;
  source: 'machine' | 'app';
}
interface LinkDoc extends Document {
  _id: string;
  storeId: string;
  userNo: number;
}
const DUPLICATE_KEY = 11000;

/** Attendance (Slice 2.7): links, imports, in-app clocking, day summaries and KPI totals. */
export class AttendanceService {
  private readonly s: StoreDb;
  constructor(s: StoreDb) {
    this.s = s;
  }

  private punches() {
    return this.s.col<PunchDoc>('attendance_punches');
  }
  private links() {
    return this.s.col<LinkDoc>('attendance_links');
  }

  async linkList(): Promise<{ userId: string; name: string; userNo: number | null }[]> {
    const [users, links] = await Promise.all([
      this.s.col<Document>('users').find({ storeId: this.s.storeId, active: true }).toArray(),
      this.links().find({ storeId: this.s.storeId }).toArray(),
    ]);
    const no = new Map(links.map((l) => [l._id.split(':')[1] ?? '', l.userNo]));
    return users.map((u) => ({
      userId: String(u['_id']),
      name: String(u['displayName']),
      userNo: no.get(String(u['_id'])) ?? null,
    }));
  }

  /** Sets (or clears, with null) the machine user number of an app user. */
  async link(userId: string, userNo: number | null) {
    const _id = `${this.s.storeId}:${userId}`;
    if (userNo === null) {
      await this.links().updateOne({ _id }, { $set: { userNo: 0 } });
      return { userId, userNo };
    }
    try {
      await this.links().updateOne(
        { _id },
        { $set: { storeId: this.s.storeId, userNo } },
        { upsert: true },
      );
    } catch (e) {
      if (e instanceof MongoServerError && e.code === DUPLICATE_KEY) {
        throw new AppError(ERROR_CODES.CATALOG_DUPLICATE, 'That machine number is already used.');
      }
      throw e;
    }
    return { userId, userNo };
  }

  private async userIdByNo(): Promise<Map<number, string>> {
    const links = await this.links()
      .find({ storeId: this.s.storeId, userNo: { $gt: 0 } })
      .toArray();
    return new Map(links.map((l) => [l.userNo, l._id.split(':')[1] ?? '']));
  }

  /** Machine punches: the same punch imported twice is stored once. */
  async import(punches: PunchInput[]) {
    const byNo = await this.userIdByNo();
    let added = 0;
    let duplicates = 0;
    for (const p of punches) {
      const doc: PunchDoc = {
        _id: `${this.s.storeId}:m:${String(p.userNo)}:${p.at}`,
        storeId: this.s.storeId,
        key: `m:${String(p.userNo)}:${p.at}`,
        userNo: p.userNo,
        userId: null,
        at: p.at,
        type: p.type,
        source: 'machine',
      };
      try {
        await this.punches().insertOne(doc);
        added += 1;
      } catch (e) {
        if (!(e instanceof MongoServerError && e.code === DUPLICATE_KEY)) throw e;
        duplicates += 1;
      }
    }
    const unknownUserNos = [...new Set(punches.map((p) => p.userNo))]
      .filter((n) => !byNo.has(n))
      .sort((a, b) => a - b);
    return { added, duplicates, unknownUserNos };
  }

  /** In-app clock in / out / break for the signed-in user. */
  async clock(scope: Scope, type: Exclude<PunchType, 'punch'>) {
    const at = this.s.now().toISOString();
    await this.punches().insertOne({
      _id: `${this.s.storeId}:a:${scope.userId}:${at}`,
      storeId: this.s.storeId,
      key: `a:${scope.userId}:${at}`,
      userNo: null,
      userId: scope.userId,
      at,
      type,
      source: 'app',
    });
    return { at, type };
  }

  async days(from: string, to: string): Promise<AttendanceDay[]> {
    // Local days are at most ±1 day from UTC: widen the query, then filter by local day.
    const start = new Date(Date.parse(`${from}T00:00:00Z`) - 86_400_000).toISOString();
    const end = new Date(Date.parse(`${to}T23:59:59Z`) + 86_400_000).toISOString();
    const [punches, byNo, names] = await Promise.all([
      this.punches()
        .find({ storeId: this.s.storeId, at: { $gte: start, $lte: end } })
        .sort({ at: 1 })
        .toArray(),
      this.userIdByNo(),
      this.s.col<Document>('users').find({ storeId: this.s.storeId }).toArray(),
    ]);
    const nameOf = new Map(names.map((u) => [String(u['_id']), String(u['displayName'])]));
    const groups = new Map<
      string,
      { userId: string; day: string; list: { at: string; type: PunchType }[] }
    >();
    for (const p of punches) {
      const userId = p.userId ?? (p.userNo === null ? undefined : byNo.get(p.userNo));
      if (userId === undefined) continue; // an unlinked machine number
      const day = localDay(new Date(p.at));
      if (day < from || day > to) continue;
      const k = `${userId}|${day}`;
      const g = groups.get(k) ?? { userId, day, list: [] };
      g.list.push({ at: p.at, type: p.type });
      groups.set(k, g);
    }
    return [...groups.values()]
      .map((g) => ({
        userId: g.userId,
        name: nameOf.get(g.userId) ?? g.userId,
        day: g.day,
        ...summarizeDay(g.list),
      }))
      .sort((a, b) =>
        a.day === b.day ? a.name.localeCompare(b.name) : a.day.localeCompare(b.day),
      );
  }

  /** Per-user totals for the KPI dashboard (Slice 2.6 hook). */
  totals = async (from: string, to: string) => {
    const out = new Map<
      string,
      { daysPresent: number; workedMinutes: number; breakMinutes: number }
    >();
    for (const d of await this.days(from, to)) {
      const t = out.get(d.userId) ?? { daysPresent: 0, workedMinutes: 0, breakMinutes: 0 };
      t.daysPresent += 1;
      t.workedMinutes += d.workedMinutes;
      t.breakMinutes += d.breakMinutes;
      out.set(d.userId, t);
    }
    return out;
  };
}
