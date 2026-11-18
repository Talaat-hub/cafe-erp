import { randomUUID } from 'node:crypto';
import type { ClientSession, Document } from 'mongodb';
import {
  loyaltyEarned,
  type Customer,
  type CustomerDetail,
  type CustomerInput,
  type CustomerPick,
  type FollowUp,
  type Interaction,
} from '@cafe-erp/contracts/crm';
import { ERROR_CODES } from '@cafe-erp/contracts/errors';
import type { StoreDb } from '../infrastructure/store-db.ts';
import type { Scope } from './auth-service.ts';
import { AppError } from './errors.ts';

const PII = ['name', 'phone', 'email', 'address', 'notes'] as const;

interface CustomerDoc extends Document {
  _id: string;
  storeId: string;
  name: string;
  phone: string;
  email: string;
  address: string;
  notes: string;
  nameIndex: string;
  phoneIndex: string;
  tags: string[];
  discountBp: number;
  active: boolean;
  visits: number;
  totalSpentMinor: number;
  loyaltyPoints: number;
  lastPurchaseAt: string | null;
  createdAt: string;
  createdBy: string;
  updatedAt: string;
  updatedBy: string;
  version: number;
}
interface TaskDoc extends Document {
  _id: string;
  storeId: string;
  customerId: string;
  title: string;
  dueDay: string;
  done: boolean;
  createdAt: string;
  createdBy: string;
}
interface InteractionDoc extends Document {
  _id: string;
  storeId: string;
  customerId: string;
  kind: Interaction['kind'];
  text: string;
  at: string;
  by: string;
}

/**
 * CRM (Slice 2.5). Personal fields and interaction notes are encrypted at rest; the database and
 * its backups never hold them in clear (item A). Search decrypts in memory; exact phone lookup
 * uses the blind index.
 */
export class CrmService {
  private readonly s: StoreDb;
  constructor(s: StoreDb) {
    this.s = s;
  }

  private customers() {
    return this.s.col<CustomerDoc>('customers');
  }

  private seal(c: CustomerInput) {
    const out: Record<string, unknown> = { tags: c.tags, discountBp: c.discountBp };
    for (const k of PII) out[k] = this.s.cipher.encrypt(c[k]);
    out['nameIndex'] = this.s.cipher.index(c.name);
    out['phoneIndex'] = this.s.cipher.index(c.phone);
    return out;
  }

  private open(d: CustomerDoc): Customer {
    const c = this.s.cipher;
    return {
      id: d._id,
      name: c.decrypt(d.name),
      phone: c.decrypt(d.phone),
      email: c.decrypt(d.email),
      address: c.decrypt(d.address),
      notes: c.decrypt(d.notes),
      tags: d.tags,
      discountBp: d.discountBp,
      active: d.active,
      createdAt: d.createdAt,
      visits: d.visits,
      totalSpentMinor: d.totalSpentMinor,
      loyaltyPoints: d.loyaltyPoints,
      lastPurchaseAt: d.lastPurchaseAt,
    };
  }

  async list(): Promise<Customer[]> {
    const docs = await this.customers().find({ storeId: this.s.storeId }).toArray();
    return docs.map((d) => this.open(d)).sort((a, b) => a.name.localeCompare(b.name));
  }

  /** POS picker: active customers matching name or phone; minimal fields only. */
  async search(q: string): Promise<CustomerPick[]> {
    const needle = q.trim().toLowerCase();
    const byPhone = this.s.cipher.index(q);
    const all = await this.customers().find({ storeId: this.s.storeId, active: true }).toArray();
    return all
      .map((d) => ({ d, c: this.open(d) }))
      .filter(
        ({ d, c }) =>
          needle === '' ||
          (byPhone !== '' && d.phoneIndex === byPhone) ||
          c.name.toLowerCase().includes(needle) ||
          c.phone.replace(/\D/g, '').includes(needle.replace(/\D/g, '') || '\u0000'),
      )
      .slice(0, 20)
      .map(({ c }) => ({
        id: c.id,
        name: c.name,
        phone: c.phone,
        discountBp: c.discountBp,
        loyaltyPoints: c.loyaltyPoints,
      }));
  }

  async create(scope: Scope, r: CustomerInput): Promise<Customer> {
    const at = this.s.now().toISOString();
    const doc = {
      _id: randomUUID(),
      storeId: this.s.storeId,
      ...this.seal(r),
      active: true,
      visits: 0,
      totalSpentMinor: 0,
      loyaltyPoints: 0,
      lastPurchaseAt: null,
      createdAt: at,
      createdBy: scope.userId,
      updatedAt: at,
      updatedBy: scope.userId,
      version: 1,
    } as CustomerDoc;
    await this.s.tx(async (session) => {
      await this.customers().insertOne(doc, { session });
      await this.s.audit(session, scope.userId, 'customer.change', 'customer', doc._id, {
        op: 'create',
      });
    });
    return this.open(doc);
  }

  async update(
    scope: Scope,
    id: string,
    changes: CustomerInput & { active?: boolean | undefined },
  ): Promise<Customer> {
    const { active, ...input } = changes;
    const at = this.s.now().toISOString();
    const after = await this.s.tx(async (session) => {
      const r = await this.customers().findOneAndUpdate(
        { _id: id, storeId: this.s.storeId },
        {
          $set: {
            ...this.seal(input),
            ...(active === undefined ? {} : { active }),
            updatedAt: at,
            updatedBy: scope.userId,
          },
          $inc: { version: 1 },
        },
        { session, returnDocument: 'after' },
      );
      if (r === null) throw new AppError(ERROR_CODES.NOT_FOUND, 'Customer not found.');
      // Field names only: the values are personal data.
      await this.s.audit(session, scope.userId, 'customer.change', 'customer', id, {
        op: 'update',
        fields: Object.keys(changes),
      });
      return r;
    });
    return this.open(after);
  }

  async detail(id: string): Promise<CustomerDetail> {
    const d = await this.customers().findOne({ _id: id, storeId: this.s.storeId });
    if (d === null) throw new AppError(ERROR_CODES.NOT_FOUND, 'Customer not found.');
    const customer = this.open(d);
    const [interactions, tasks, purchases] = await Promise.all([
      this.s
        .col<InteractionDoc>('customer_interactions')
        .find({ storeId: this.s.storeId, customerId: id })
        .sort({ at: -1 })
        .limit(100)
        .toArray(),
      this.s
        .col<TaskDoc>('customer_tasks')
        .find({ storeId: this.s.storeId, customerId: id })
        .sort({ dueDay: 1 })
        .toArray(),
      this.s
        .col<{ _id: string; number: string; at: string; totalMinor: number }>('sales')
        .find({ storeId: this.s.storeId, customerId: id })
        .sort({ at: -1 })
        .limit(50)
        .toArray(),
    ]);
    return {
      customer,
      interactions: interactions.map((i) => ({
        id: i._id,
        customerId: i.customerId,
        kind: i.kind,
        text: this.s.cipher.decrypt(i.text),
        at: i.at,
        by: i.by,
      })),
      tasks: tasks.map((t) => this.task(t, customer.name)),
      purchases: purchases.map((p) => ({
        id: p._id,
        number: p.number,
        at: p.at,
        totalMinor: p.totalMinor,
      })),
    };
  }

  async addInteraction(
    scope: Scope,
    r: { customerId: string; kind: Interaction['kind']; text: string },
  ): Promise<Interaction> {
    await this.mustExist(r.customerId);
    const doc: InteractionDoc = {
      _id: randomUUID(),
      storeId: this.s.storeId,
      customerId: r.customerId,
      kind: r.kind,
      text: this.s.cipher.encrypt(r.text),
      at: this.s.now().toISOString(),
      by: scope.userId,
    };
    await this.s.col<InteractionDoc>('customer_interactions').insertOne(doc);
    return { ...r, id: doc._id, at: doc.at, by: doc.by };
  }

  async addTask(
    scope: Scope,
    r: { customerId: string; title: string; dueDay: string },
  ): Promise<FollowUp> {
    const c = await this.mustExist(r.customerId);
    const doc: TaskDoc = {
      _id: randomUUID(),
      storeId: this.s.storeId,
      ...r,
      done: false,
      createdAt: this.s.now().toISOString(),
      createdBy: scope.userId,
    };
    await this.s.col<TaskDoc>('customer_tasks').insertOne(doc);
    return this.task(doc, c.name);
  }

  async completeTask(scope: Scope, id: string): Promise<FollowUp> {
    const r = await this.s
      .col<TaskDoc>('customer_tasks')
      .findOneAndUpdate(
        { _id: id, storeId: this.s.storeId },
        { $set: { done: true, updatedAt: this.s.now().toISOString(), updatedBy: scope.userId } },
        { returnDocument: 'after' },
      );
    if (r === null) throw new AppError(ERROR_CODES.NOT_FOUND, 'Task not found.');
    return this.task(r, (await this.mustExist(r.customerId)).name);
  }

  /** Open follow-ups due on or before `day` (dashboard). */
  async dueTasks(day: string): Promise<FollowUp[]> {
    const tasks = await this.s
      .col<TaskDoc>('customer_tasks')
      .find({ storeId: this.s.storeId, done: false, dueDay: { $lte: day } })
      .sort({ dueDay: 1 })
      .limit(100)
      .toArray();
    const names = new Map(
      (
        await this.customers()
          .find({ _id: { $in: tasks.map((t) => t.customerId) }, storeId: this.s.storeId })
          .toArray()
      ).map((d) => [d._id, this.s.cipher.decrypt(d.name)]),
    );
    return tasks.map((t) => this.task(t, names.get(t.customerId) ?? ''));
  }

  /** Inside the sale's transaction: visit, spend and loyalty points. */
  async recordPurchase(session: ClientSession, customerId: string, totalMinor: number, at: string) {
    const r = await this.customers().updateOne(
      { _id: customerId, storeId: this.s.storeId, active: true },
      {
        $inc: { visits: 1, totalSpentMinor: totalMinor, loyaltyPoints: loyaltyEarned(totalMinor) },
        $set: { lastPurchaseAt: at },
      },
      { session },
    );
    if (r.matchedCount === 0) throw new AppError(ERROR_CODES.NOT_FOUND, 'Customer not found.');
  }

  private async mustExist(id: string): Promise<Customer> {
    const d = await this.customers().findOne({ _id: id, storeId: this.s.storeId });
    if (d === null) throw new AppError(ERROR_CODES.NOT_FOUND, 'Customer not found.');
    return this.open(d);
  }

  private task(t: TaskDoc, customerName: string): FollowUp {
    return {
      id: t._id,
      customerId: t.customerId,
      title: t.title,
      dueDay: t.dueDay,
      done: t.done,
      customerName,
      createdBy: t.createdBy,
    };
  }
}
