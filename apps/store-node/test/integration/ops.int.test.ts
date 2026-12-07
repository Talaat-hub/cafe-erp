import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { SetupOwnerResult, SessionTokens, addDays, localDay } from '@cafe-erp/contracts';
import { AUTH_API, USER_TOKEN_HEADER } from '../../src/api/auth-routes.ts';
import { startStoreNode, type StoreNode } from '../../src/runtime.ts';
import { TEST_PASSPHRASE, provisionTestStore, type TestStore } from './harness.ts';

const PASSWORD = 'correct horse 1';
let store: TestStore;
let node: StoreNode;
let owner = '';

beforeAll(async () => {
  store = await provisionTestStore();
  node = await startStoreNode(store.config, {
    ...store.nodeOptions(),
    logStream: process.env['DEBUG_LOG'] === '1' ? process.stderr : undefined,
  } as never);
  await node.ready;
  const setup = await call('POST', AUTH_API.setupOwner, {
    username: 'mona',
    displayName: 'Mona',
    password: PASSWORD,
    recoveryPassphrase: TEST_PASSPHRASE,
  });
  owner = SetupOwnerResult.parse(setup.json()).accessToken;
});
afterAll(async () => {
  await node.close();
  await store.cleanup();
});

function call(method: 'GET' | 'POST', url: string, body?: unknown, userToken?: string) {
  return node.server.inject({
    method,
    url,
    headers: {
      host: `127.0.0.1:${String(store.config.port)}`,
      authorization: `Bearer ${store.token()}`,
      ...(userToken === undefined ? {} : { [USER_TOKEN_HEADER]: userToken }),
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(body === undefined ? {} : { payload: JSON.stringify(body) }),
  });
}
const op = (name: string, input: unknown, token?: string) =>
  call('POST', `/api/v1/ops/${name}`, input, token);
const db = async () => (await store.adminClient()).db(store.config.mongo.dbName);

describe('Phase 2.0 ops channel on a real replica set', () => {
  it('refuses an unknown op (404) and an anonymous call (401)', async () => {
    expect((await op('nope.nothing', {}, owner)).statusCode).toBe(404);
    expect((await op('settings.get', {})).statusCode).toBe(401);
  });

  it('settings: defaults, validated update, persisted, audited in the chain', async () => {
    const before = await op('settings.get', {}, owner);
    expect(before.statusCode).toBe(200);
    expect(before.json()).toMatchObject({ companyName: 'Cafe ERP', currency: 'EGP' });
    const bad = await op('settings.update', { companyName: '' }, owner);
    expect(bad.statusCode).toBe(400);
    const extra = await op('settings.update', { companyName: 'X', secret: 1 }, owner);
    expect(extra.statusCode).toBe(400);
    const ok = await op(
      'settings.update',
      { companyName: 'مقهى النيل', phone: '0100', currency: 'EGP', locale: 'ar-EG' },
      owner,
    );
    expect(ok.statusCode).toBe(200);
    expect((await op('settings.get', {}, owner)).json()).toMatchObject({
      companyName: 'مقهى النيل',
      phone: '0100',
    });
    const audit = await (
      await db()
    )
      .collection('audit_log')
      .find({ action: 'settings.update' })
      .toArray();
    expect(audit).toHaveLength(1);
    const verify = await call('GET', AUTH_API.auditVerify, undefined, owner);
    expect(verify.json()).toMatchObject({ ok: true });
  });

  it('a cashier may read the profile but not change it (403)', async () => {
    await call(
      'POST',
      AUTH_API.users,
      { username: 'ali', displayName: 'Ali', password: PASSWORD, roles: ['cashier'] },
      owner,
    );
    const login = await call('POST', AUTH_API.login, { username: 'ali', password: PASSWORD });
    const cashier = SessionTokens.parse(login.json()).accessToken;
    expect((await op('settings.get', {}, cashier)).statusCode).toBe(200);
    const denied = await op('settings.update', { companyName: 'Hijack' }, cashier);
    expect(denied.statusCode).toBe(403);
  });
});

describe('Phase 2.1 roles on a real replica set (migration 0004)', () => {
  it('a custom role is stored, granted, archived; a Manager cannot see the Admin or make a Manager', async () => {
    const created = await op(
      'roles.create',
      { name: 'waiter', label: 'Waiter', permissions: ['sale.sell', 'catalog.view'] },
      owner,
    );
    expect(created.statusCode).toBe(200);
    expect(
      (
        await op(
          'users.create',
          { username: 'wael', displayName: 'Wael', password: PASSWORD, roles: ['waiter'] },
          owner,
        )
      ).statusCode,
    ).toBe(200);
    await op(
      'users.create',
      { username: 'hany', displayName: 'Hany', password: PASSWORD, roles: ['manager'] },
      owner,
    );
    const m = SessionTokens.parse(
      (await call('POST', AUTH_API.login, { username: 'hany', password: PASSWORD })).json(),
    ).accessToken;
    const seen = (await op('users.list', {}, m)).json<{ username: string }[]>();
    expect(seen.map((u) => u.username)).not.toContain('mona');
    const asManager = await op(
      'users.create',
      { username: 'kim', displayName: 'Kim', password: PASSWORD, roles: ['manager'] },
      m,
    );
    expect(asManager.statusCode).toBe(403);
    const managerRole = await op(
      'roles.create',
      { name: 'boss', label: 'Boss', permissions: ['users.manage'] },
      m,
    );
    expect(managerRole.statusCode).toBe(403);
    const doc = await (await db()).collection('roles').findOne({ _id: 'role:waiter' as never });
    expect(doc).toMatchObject({ name: 'waiter', system: false, archived: false });
  });
});

describe('Slice 2.2 catalog on a real replica set (migration 0005)', () => {
  it('creates, refuses duplicates and in-use deletes, deactivates, deletes unused, audits', async () => {
    const cat = (await op('categories.create', { name: 'Hot drinks' }, owner)).json<{
      id: string;
    }>();
    const unit = (await op('units.create', { name: 'Cup', abbreviation: 'cup' }, owner)).json<{
      id: string;
    }>();
    const product = await op(
      'products.create',
      { name: 'Latte', sku: 'LAT', categoryId: cat.id, unitId: unit.id, priceMinor: 4500 },
      owner,
    );
    expect(product.statusCode).toBe(200);
    expect(product.json()).toMatchObject({
      sku: 'LAT',
      priceMinor: 4500,
      stockMilli: 0,
      active: true,
    });
    const dup = await op('products.create', { name: 'Other', sku: 'LAT', priceMinor: 1 }, owner);
    expect(dup.statusCode).toBe(409);
    const float = await op('products.create', { name: 'X', sku: 'X', priceMinor: 1.5 }, owner);
    expect(float.statusCode).toBe(400);
    const badRef = await op(
      'products.create',
      { name: 'Y', sku: 'Y', priceMinor: 1, categoryId: 'nope' },
      owner,
    );
    expect(badRef.statusCode).toBe(400);
    const inUse = await op('categories.delete', { id: cat.id }, owner);
    expect(inUse.statusCode).toBe(409);
    expect(
      (await op('categories.update', { id: cat.id, changes: { active: false } }, owner)).json(),
    ).toMatchObject({
      active: false,
    });
    const pid = product.json<{ id: string }>().id;
    expect((await op('products.delete', { id: pid }, owner)).statusCode).toBe(200);
    expect((await op('categories.delete', { id: cat.id }, owner)).statusCode).toBe(200);
    const audit = await (
      await db()
    )
      .collection('audit_log')
      .countDocuments({ action: 'catalog.change' });
    expect(audit).toBeGreaterThanOrEqual(6);
  });

  it('a Seller reads the catalog but cannot change it (403)', async () => {
    await op(
      'users.create',
      { username: 'sami', displayName: 'Sami', password: PASSWORD, roles: ['seller'] },
      owner,
    );
    const s = SessionTokens.parse(
      (await call('POST', AUTH_API.login, { username: 'sami', password: PASSWORD })).json(),
    ).accessToken;
    expect((await op('products.list', {}, s)).statusCode).toBe(200);
    expect((await op('categories.create', { name: 'Hack' }, s)).statusCode).toBe(403);
  });
});

describe('Slice 2.3 inventory on a real replica set (migration 0006)', () => {
  it('receives with moving average cost, refuses negative stock, keeps history, audits', async () => {
    const p = (
      await op(
        'products.create',
        { name: 'Milk', sku: 'MILK', priceMinor: 3000, minStockMilli: 5_000 },
        owner,
      )
    ).json<{ id: string }>();
    const move = (kind: string, quantityMilli: number, unitCostMinor: number | null = null) =>
      op('stock.move', { productId: p.id, kind, quantityMilli, unitCostMinor }, owner);
    expect((await move('receive', 10_000, 1500)).json()).toMatchObject({
      deltaMilli: 10_000,
      balanceAfterMilli: 10_000,
    });
    expect((await move('receive', 5_000, 1800)).json()).toMatchObject({
      balanceAfterMilli: 15_000,
    });
    const prod = (await op('products.list', {}, owner))
      .json<{ sku: string; costMinor: number; stockMilli: number }[]>()
      .find((x) => x.sku === 'MILK');
    expect(prod).toMatchObject({ costMinor: 1600, stockMilli: 15_000 });
    expect((await move('waste', 11_000)).json()).toMatchObject({
      deltaMilli: -11_000,
      balanceAfterMilli: 4_000,
    });
    const tooMuch = await move('adjust-out', 4_001);
    expect(tooMuch.statusCode).toBe(409);
    expect(
      (await op('stock.low', {}, owner)).json<{ sku: string }[]>().map((x) => x.sku),
    ).toContain('MILK');
    const costOnWaste = await move('waste', 1, 5);
    expect(costOnWaste.statusCode).toBe(400);
    const hist = (await op('stock.history', { productId: p.id }, owner)).json<unknown[]>();
    expect(hist).toHaveLength(3);
    expect((await op('products.delete', { id: p.id }, owner)).statusCode).toBe(409);
    const audits = await (
      await db()
    )
      .collection('audit_log')
      .countDocuments({ action: 'stock.adjust' });
    expect(audits).toBe(3);
  });

  it('parallel withdrawals never take stock below zero', async () => {
    const p = (
      await op('products.create', { name: 'Beans', sku: 'BEAN', priceMinor: 1 }, owner)
    ).json<{ id: string }>();
    await op('stock.move', { productId: p.id, kind: 'receive', quantityMilli: 5_000 }, owner);
    const results = await Promise.all(
      Array.from({ length: 8 }, () =>
        op('stock.move', { productId: p.id, kind: 'adjust-out', quantityMilli: 1_000 }, owner),
      ),
    );
    expect(results.filter((r) => r.statusCode === 200)).toHaveLength(5);
    const after = (await op('products.list', {}, owner))
      .json<{ sku: string; stockMilli: number }[]>()
      .find((x) => x.sku === 'BEAN');
    expect(after?.stockMilli).toBe(0);
  });
});

describe('Slice 2.4 POS on a real replica set (migration 0007)', () => {
  async function stocked(sku: string, priceMinor: number, qtyMilli: number) {
    const p = (await op('products.create', { name: sku, sku, priceMinor }, owner)).json<{
      id: string;
    }>();
    await op('stock.move', { productId: p.id, kind: 'receive', quantityMilli: qtyMilli }, owner);
    return p.id;
  }

  it('sells: server prices, VAT-inclusive totals, numbering, stock deducted, change', async () => {
    const latte = await stocked('LATTE', 7000, 10_000);
    const r = await op(
      'pos.sell',
      {
        lines: [{ productId: latte, quantityMilli: 2000 }],
        discountMinor: 1400,
        payment: { method: 'cash', tenderedMinor: 15000 },
      },
      owner,
    );
    expect(r.statusCode).toBe(200);
    const sale = r.json<{
      number: string;
      totalMinor: number;
      taxMinor: number;
      payment: { changeMinor: number };
    }>();
    // 05-DOMAIN-RULES §23.1 worked example
    expect(sale).toMatchObject({
      totalMinor: 12600,
      taxMinor: 1547,
      payment: { changeMinor: 2400 },
    });
    expect(sale.number).toMatch(/^RCP-.+-\d{8}-0001$/);
    const second = await op(
      'pos.sell',
      { lines: [{ productId: latte, quantityMilli: 1000 }], payment: { method: 'card' } },
      owner,
    );
    expect(second.json<{ number: string }>().number).toMatch(/-0002$/);
    const stock = (await op('products.list', {}, owner))
      .json<{ id: string; stockMilli: number }[]>()
      .find((x) => x.id === latte);
    expect(stock?.stockMilli).toBe(7000);
  });

  it('refuses a sale beyond stock as a whole (nothing deducted, no number used)', async () => {
    const a = await stocked('CAKE', 3000, 1000);
    const b = await stocked('TEA', 1000, 5000);
    const r = await op(
      'pos.sell',
      {
        lines: [
          { productId: b, quantityMilli: 1000 },
          { productId: a, quantityMilli: 2000 },
        ],
        payment: { method: 'card' },
      },
      owner,
    );
    expect(r.statusCode).toBe(409);
    const list = (await op('products.list', {}, owner)).json<
      { sku: string; stockMilli: number }[]
    >();
    expect(list.find((x) => x.sku === 'TEA')?.stockMilli).toBe(5000);
  });

  it('discount limits: Seller may not discount; above 10% needs a manager and is audited', async () => {
    const p = await stocked('MOCHA', 5000, 10_000);
    const s = SessionTokens.parse(
      (await call('POST', AUTH_API.login, { username: 'sami', password: PASSWORD })).json(),
    ).accessToken;
    const body = (discountMinor: number) => ({
      lines: [{ productId: p, quantityMilli: 1000 }],
      discountMinor,
      payment: { method: 'card' },
    });
    expect((await op('pos.sell', body(400), s)).statusCode).toBe(200); // seller: within 10%
    expect((await op('pos.sell', body(2000), s)).statusCode).toBe(403);
    expect((await op('pos.sell', body(2000), owner)).statusCode).toBe(200);
    const audits = await (
      await db()
    )
      .collection('audit_log')
      .countDocuments({ action: 'discount.override' });
    expect(audits).toBe(1);
    const seller = (await op('sales.list', {}, s)).json<{ byName: string }[]>();
    expect(seller.every((x) => x.byName === 'Sami')).toBe(true);
  });

  it('returns refund exactly, restock, never exceed what was sold, and are audited', async () => {
    const p = await stocked('JUICE', 1999, 10_000);
    const sale = (
      await op(
        'pos.sell',
        {
          lines: [{ productId: p, quantityMilli: 3000 }],
          discountMinor: 100,
          payment: { method: 'card' },
        },
        owner,
      )
    ).json<{ id: string; totalMinor: number }>();
    const back = (q: number) =>
      op(
        'sales.return',
        { saleId: sale.id, lines: [{ productId: p, quantityMilli: q }], reason: 'spilt' },
        owner,
      );
    expect((await back(1000)).statusCode).toBe(200);
    const all = (await back(2000)).json<{ refundedMinor: number; totalMinor: number }>();
    expect(all.refundedMinor).toBe(all.totalMinor);
    expect((await back(1)).statusCode).toBe(400);
    const stock = (await op('products.list', {}, owner))
      .json<{ id: string; stockMilli: number }[]>()
      .find((x) => x.id === p);
    expect(stock?.stockMilli).toBe(10_000);
    const audits = await (
      await db()
    )
      .collection('audit_log')
      .countDocuments({ action: 'sale.refund' });
    expect(audits).toBe(2);
  });
});

describe('Slice 2.5 CRM on a real replica set (migration 0008, item A encryption)', () => {
  it('stores personal data encrypted, finds by phone, links sales, tasks and interactions', async () => {
    const created = await op(
      'customers.create',
      {
        name: 'منى سالم',
        phone: '+20 100 555 1234',
        email: 'mona@example.com',
        tags: ['regular'],
        discountBp: 500,
      },
      owner,
    );
    expect(created.statusCode).toBe(200);
    const c = created.json<{ id: string }>();
    const raw = await (await db()).collection('customers').findOne({ _id: c.id as never });
    // Personal fields are ciphertext. Assert the stored field, never the whole document: a keyed
    // blind index is hex and can incidentally contain a plaintext substring such as "555".
    const field = (name: string) => String(raw?.[name] ?? '');
    expect(field('name')).toMatch(/^enc:v1:/);
    expect(field('phone')).toMatch(/^enc:v1:/);
    expect(field('email')).toMatch(/^enc:v1:/);
    expect(field('name')).not.toBe('منى سالم');
    expect(field('phone')).not.toBe('+20 100 555 1234');
    expect(field('email')).not.toBe('mona@example.com');
    expect(field('phoneIndex')).toMatch(/^[0-9a-f]{32}$/);

    const s = SessionTokens.parse(
      (await call('POST', AUTH_API.login, { username: 'sami', password: PASSWORD })).json(),
    ).accessToken;
    const found = (await op('customers.search', { q: '201005551234' }, s)).json<
      { id: string; name: string }[]
    >();
    expect(found).toEqual([expect.objectContaining({ id: c.id, name: 'منى سالم' })]);
    expect((await op('customers.list', {}, s)).statusCode).toBe(403);

    const p = (
      await op('products.create', { name: 'Flat white', sku: 'FW', priceMinor: 6000 }, owner)
    ).json<{ id: string }>();
    await op('stock.move', { productId: p.id, kind: 'receive', quantityMilli: 10_000 }, owner);
    const sale = await op(
      'pos.sell',
      {
        lines: [{ productId: p.id, quantityMilli: 2000 }],
        customerId: c.id,
        payment: { method: 'card' },
      },
      s,
    );
    expect(sale.statusCode).toBe(200);
    await op(
      'customers.interaction',
      { customerId: c.id, kind: 'call', text: 'Asked about oat milk' },
      owner,
    );
    const task = (
      await op(
        'customers.task',
        { customerId: c.id, title: 'Call back', dueDay: '2026-01-01' },
        owner,
      )
    ).json<{
      id: string;
    }>();
    expect(
      (await op('customers.dueTasks', {}, owner)).json<{ id: string }[]>().map((t) => t.id),
    ).toContain(task.id);
    const detail = (await op('customers.detail', { id: c.id }, owner)).json<{
      customer: { visits: number; totalSpentMinor: number; loyaltyPoints: number };
      interactions: { text: string }[];
      purchases: unknown[];
    }>();
    expect(detail.customer).toMatchObject({ visits: 1, totalSpentMinor: 12000, loyaltyPoints: 12 });
    expect(detail.interactions[0]?.text).toBe('Asked about oat milk');
    expect(detail.purchases).toHaveLength(1);
    const note = await (await db()).collection('customer_interactions').findOne({});
    expect(JSON.stringify(note)).not.toContain('oat milk');
    await op('customers.taskDone', { id: task.id }, owner);
    expect((await op('customers.dueTasks', {}, owner)).json<unknown[]>()).toHaveLength(0);
  });
});

describe('Slice 2.6 dashboard and employee KPIs', () => {
  it('summarises today, ranks employees, hides the Admin from a Manager, refuses a Seller', async () => {
    const s = SessionTokens.parse(
      (await call('POST', AUTH_API.login, { username: 'sami', password: PASSWORD })).json(),
    ).accessToken;
    const m = SessionTokens.parse(
      (await call('POST', AUTH_API.login, { username: 'hany', password: PASSWORD })).json(),
    ).accessToken;
    const before = (await op('dashboard.summary', {}, owner)).json<{
      today: { revenueMinor: number; salesCount: number };
    }>();
    const p = (
      await op('products.create', { name: 'Espresso', sku: 'ESP', priceMinor: 2500 }, owner)
    ).json<{ id: string }>();
    await op('stock.move', { productId: p.id, kind: 'receive', quantityMilli: 100_000 }, owner);
    const sell = (token: string, qty: number) =>
      op(
        'pos.sell',
        { lines: [{ productId: p.id, quantityMilli: qty }], payment: { method: 'card' } },
        token,
      );
    await sell(s, 2000);
    await sell(s, 1000);
    await sell(owner, 4000);
    const after = (await op('dashboard.summary', {}, owner)).json<{
      today: { revenueMinor: number; salesCount: number };
      days: unknown[];
      topProducts: { name: string }[];
    }>();
    expect(after.today.salesCount - before.today.salesCount).toBe(3);
    expect(after.today.revenueMinor - before.today.revenueMinor).toBe(17_500);
    expect(after.days).toHaveLength(7);
    expect(after.topProducts.map((t) => t.name)).toContain('Espresso');
    const today = localDay(new Date());
    const range = { from: addDays(today, -29), to: today };
    const asAdmin = (await op('kpi.employees', range, owner)).json<
      { name: string; salesCount: number }[]
    >();
    expect(asAdmin.find((k) => k.name === 'Sami')?.salesCount).toBeGreaterThanOrEqual(2);
    expect(asAdmin.map((k) => k.name)).toContain('Mona');
    const asManager = (await op('kpi.employees', range, m)).json<{ name: string }[]>();
    expect(asManager.map((k) => k.name)).not.toContain('Mona');
    expect((await op('dashboard.summary', {}, s)).statusCode).toBe(403);
  });

  it('rejects impossible, reversed and over-long KPI ranges as 400', async () => {
    const ranges = [
      { from: '2026-02-31', to: '2026-03-01' }, // not a calendar day
      { from: '2025-02-29', to: '2025-03-01' }, // not a leap year
      { from: '2026-12-08', to: '2026-12-07' }, // reversed
      { from: '2024-01-01', to: '2025-01-01' }, // 367 days, above the 366-day maximum
    ];
    for (const range of ranges) {
      expect((await op('kpi.employees', range, owner)).statusCode).toBe(400);
    }
  });

  it('returns zeros, not an error, for a range with no sales and no attendance', async () => {
    const rows = (await op('kpi.employees', { from: '2020-01-01', to: '2020-01-02' }, owner)).json<
      {
        salesCount: number;
        revenueMinor: number;
        avgTicketMinor: number;
        itemsMilli: number;
        refundsCount: number;
        refundsMinor: number;
        daysPresent: number;
        workedMinutes: number;
        breakMinutes: number;
        revenuePerHourMinor: number;
        daily: unknown[];
      }[]
    >();
    expect(rows.length).toBeGreaterThan(0);
    for (const k of rows) {
      expect(k).toMatchObject({
        salesCount: 0,
        revenueMinor: 0,
        avgTicketMinor: 0,
        itemsMilli: 0,
        refundsCount: 0,
        refundsMinor: 0,
        daysPresent: 0,
        workedMinutes: 0,
        breakMinutes: 0,
        revenuePerHourMinor: 0,
      });
      expect(k.daily).toEqual([]);
    }
  });

  it('attributes a refund to the user who processed it, not to the original seller', async () => {
    const seller = SessionTokens.parse(
      (await call('POST', AUTH_API.login, { username: 'sami', password: PASSWORD })).json(),
    ).accessToken;
    const today = localDay(new Date());
    const range = { from: today, to: today };
    type Row = { name: string; refundsCount: number; refundsMinor: number };
    const before = (await op('kpi.employees', range, owner)).json<Row[]>();
    const ownerBefore = before.find((k) => k.name === 'Mona');
    const sellerBefore = before.find((k) => k.name === 'Sami');
    expect(ownerBefore).toBeDefined();
    expect(sellerBefore).toBeDefined();

    const p = (
      await op('products.create', { name: 'Refund coffee', sku: 'RFT', priceMinor: 4000 }, owner)
    ).json<{ id: string }>();
    await op('stock.move', { productId: p.id, kind: 'receive', quantityMilli: 10_000 }, owner);
    const sale = (
      await op(
        'pos.sell',
        { lines: [{ productId: p.id, quantityMilli: 2000 }], payment: { method: 'card' } },
        seller,
      )
    ).json<{ id: string }>();
    const back = await op(
      'sales.return',
      { saleId: sale.id, lines: [{ productId: p.id, quantityMilli: 2000 }], reason: 'wrong order' },
      owner,
    );
    expect(back.statusCode).toBe(200);

    const after = (await op('kpi.employees', range, owner)).json<Row[]>();
    const ownerAfter = after.find((k) => k.name === 'Mona');
    const sellerAfter = after.find((k) => k.name === 'Sami');
    expect(ownerAfter).toBeDefined();
    expect(sellerAfter).toBeDefined();
    if (
      ownerBefore === undefined ||
      sellerBefore === undefined ||
      ownerAfter === undefined ||
      sellerAfter === undefined
    ) {
      throw new Error('KPI rows missing.');
    }
    expect(ownerAfter.refundsMinor - ownerBefore.refundsMinor).toBe(8000);
    expect(ownerAfter.refundsCount - ownerBefore.refundsCount).toBe(1);
    expect(sellerAfter.refundsMinor).toBe(sellerBefore.refundsMinor);
    expect(sellerAfter.refundsCount).toBe(sellerBefore.refundsCount);
  });
});
