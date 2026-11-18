import { z } from 'zod';
import {
  ChangeOwnPasswordRequest,
  CreateUserRequest,
  RoleInput,
  RoleNameSchema,
  RoleView,
  UpdateUserRequest,
  UserView,
  type Permission,
} from './auth.ts';
import { CompanyProfile } from './settings.ts';
import {
  Category,
  CategoryInput,
  IdInput,
  Product,
  ProductInput,
  Unit,
  UnitInput,
  Updated,
} from './catalog.ts';
import { StockHistoryInput, StockMoveInput, StockMovement } from './inventory.ts';
import { ReturnInput, Sale, SaleInput, SalesQuery } from './pos.ts';
import {
  Customer,
  CustomerDetail,
  CustomerInput,
  CustomerPick,
  FollowUp,
  Interaction,
  InteractionInput,
  TaskInput,
} from './crm.ts';
import { DashboardSummary, EmployeeKpi, KpiQuery } from './dashboard.ts';
import { AttendanceDay, AttendanceLink, ImportPunches, ImportResult } from './attendance.ts';

/*
 * Business operations (Phase 2+). One table drives the whole path: the renderer calls
 * `api(op, input)`, the main process checks the op name and input against this table and forwards
 * it with the user's token to `POST /api/v1/ops/<op>`, and the Store Node validates the input
 * again, checks the permission, runs the handler and validates its output. The renderer never
 * names a URL, and an op missing from this table cannot be called.
 */
export interface OpSpec {
  input: z.ZodType;
  output: z.ZodType;
  /** Required permission; null = any signed-in user. */
  permission: Permission | null;
}

const Empty = z.strictObject({});

export const OPS = {
  'settings.get': { input: Empty, output: CompanyProfile, permission: null },
  'settings.update': {
    input: CompanyProfile,
    output: CompanyProfile,
    permission: 'admin.settings',
  },
  // Phase 2.1: users, roles, own password. The Store Node applies the finer rules (hidden Admin,
  // Manager never creates or grants Manager-level rights).
  'users.list': { input: Empty, output: z.array(UserView), permission: 'users.manage' },
  'users.create': { input: CreateUserRequest, output: UserView, permission: 'users.manage' },
  'users.update': {
    input: z.strictObject({ userId: z.string().min(1).max(64), changes: UpdateUserRequest }),
    output: UserView,
    permission: 'users.manage',
  },
  'roles.list': { input: Empty, output: z.array(RoleView), permission: 'users.manage' },
  'roles.create': { input: RoleInput, output: RoleView, permission: 'roles.manage' },
  'roles.update': { input: RoleInput, output: RoleView, permission: 'roles.manage' },
  'roles.archive': {
    input: z.strictObject({ name: RoleNameSchema }),
    output: RoleView,
    permission: 'roles.manage',
  },
  'me.changePassword': { input: ChangeOwnPasswordRequest, output: Empty, permission: null },
  // Slice 2.2 catalog: everyone with catalog.view reads; menu.change (Admin, Manager) writes.
  // Delete removes an unused record; one in use is refused (CATALOG_IN_USE): deactivate it.
  'categories.list': { input: Empty, output: z.array(Category), permission: 'catalog.view' },
  'categories.create': { input: CategoryInput, output: Category, permission: 'menu.change' },
  'categories.update': {
    input: Updated(CategoryInput.extend({ active: z.boolean() }).partial()),
    output: Category,
    permission: 'menu.change',
  },
  'categories.delete': { input: IdInput, output: Empty, permission: 'menu.change' },
  'units.list': { input: Empty, output: z.array(Unit), permission: 'catalog.view' },
  'units.create': { input: UnitInput, output: Unit, permission: 'menu.change' },
  'units.update': {
    input: Updated(UnitInput.extend({ active: z.boolean() }).partial()),
    output: Unit,
    permission: 'menu.change',
  },
  'units.delete': { input: IdInput, output: Empty, permission: 'menu.change' },
  'products.list': { input: Empty, output: z.array(Product), permission: 'catalog.view' },
  'products.create': { input: ProductInput, output: Product, permission: 'menu.change' },
  'products.update': {
    input: Updated(ProductInput.extend({ active: z.boolean() }).partial()),
    output: Product,
    permission: 'menu.change',
  },
  'products.delete': { input: IdInput, output: Empty, permission: 'menu.change' },
  // Slice 2.3 inventory: movements are append-only; stock never goes below zero (D-013).
  'stock.move': {
    input: StockMoveInput,
    output: StockMovement,
    permission: 'stock.adjust',
  },
  'stock.history': {
    input: StockHistoryInput,
    output: z.array(StockMovement),
    permission: 'stock.view',
  },
  'stock.low': { input: Empty, output: z.array(Product), permission: 'stock.view' },
  // Slice 2.4 POS. Discounts also need discount.withinLimit / aboveLimit (checked in the service).
  'pos.sell': { input: SaleInput, output: Sale, permission: 'sale.sell' },
  'sales.list': { input: SalesQuery, output: z.array(Sale), permission: 'sale.sell' },
  'sales.return': { input: ReturnInput, output: Sale, permission: 'sale.refund' },
  // Slice 2.5 CRM: customers.manage (Admin, Manager); the POS picker needs only sale.sell.
  'customers.list': { input: Empty, output: z.array(Customer), permission: 'customers.manage' },
  'customers.search': {
    input: z.strictObject({ q: z.string().max(60) }),
    output: z.array(CustomerPick),
    permission: 'sale.sell',
  },
  'customers.create': { input: CustomerInput, output: Customer, permission: 'customers.manage' },
  'customers.update': {
    input: z.strictObject({
      id: z.string().min(1).max(64),
      changes: CustomerInput.extend({ active: z.boolean().optional() }),
    }),
    output: Customer,
    permission: 'customers.manage',
  },
  'customers.detail': {
    input: z.strictObject({ id: z.string().min(1).max(64) }),
    output: CustomerDetail,
    permission: 'customers.manage',
  },
  'customers.interaction': {
    input: InteractionInput,
    output: Interaction,
    permission: 'customers.manage',
  },
  'customers.task': { input: TaskInput, output: FollowUp, permission: 'customers.manage' },
  'customers.taskDone': {
    input: z.strictObject({ id: z.string().min(1).max(64) }),
    output: FollowUp,
    permission: 'customers.manage',
  },
  'customers.dueTasks': { input: Empty, output: z.array(FollowUp), permission: 'customers.manage' },
  // Slice 2.6 dashboard and employee KPIs (Admin, Manager).
  'dashboard.summary': { input: Empty, output: DashboardSummary, permission: 'dashboard.view' },
  'kpi.employees': { input: KpiQuery, output: z.array(EmployeeKpi), permission: 'dashboard.view' },
  // Slice 2.7 attendance (item E). Everyone clocks themselves; attendance.manage for the rest.
  'attendance.clock': {
    input: z.strictObject({ type: z.enum(['in', 'out', 'break_out', 'break_in']) }),
    output: z.strictObject({ at: z.string(), type: z.string() }),
    permission: null,
  },
  'attendance.import': {
    input: ImportPunches,
    output: ImportResult,
    permission: 'attendance.manage',
  },
  'attendance.links': {
    input: Empty,
    output: z.array(AttendanceLink.extend({ name: z.string() })),
    permission: 'attendance.manage',
  },
  'attendance.link': {
    input: AttendanceLink,
    output: AttendanceLink,
    permission: 'attendance.manage',
  },
  'attendance.days': {
    input: KpiQuery,
    output: z.array(AttendanceDay),
    permission: 'attendance.manage',
  },
} as const satisfies Record<string, OpSpec>;

export type OpName = keyof typeof OPS;
export type OpInput<O extends OpName> = z.input<(typeof OPS)[O]['input']>;
export type OpOutput<O extends OpName> = z.output<(typeof OPS)[O]['output']>;

export const OP_NAMES = Object.keys(OPS) as OpName[];
export const OPS_PATH_PREFIX = '/api/v1/ops/';

/** RPC envelope: the op is checked against OPS; the input is validated per op. */
export const ApiCall = z.strictObject({
  op: z.enum(OP_NAMES as [OpName, ...OpName[]]),
  input: z.unknown(),
});
export type ApiCall = z.infer<typeof ApiCall>;
