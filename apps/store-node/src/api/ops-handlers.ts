import type { AuthService } from '../application/auth-service.ts';
import { CatalogService } from '../application/catalog-service.ts';
import { InventoryService } from '../application/inventory-service.ts';
import { PosService, localDay } from '../application/pos-service.ts';
import { CrmService } from '../application/crm-service.ts';
import { DashboardService } from '../application/dashboard-service.ts';
import { AttendanceService } from '../application/attendance-service.ts';
import { SettingsService } from '../application/settings-service.ts';
import type { StoreDb } from '../infrastructure/store-db.ts';
import type { OpHandlers } from './ops-routes.ts';

/** Every op in contracts/ops.ts mapped to its service (the type makes a missing op a compile error). */
export function opHandlers(s: StoreDb, auth: AuthService): OpHandlers {
  const settings = new SettingsService(s);
  const catalog = new CatalogService(s);
  const inventory = new InventoryService(s, catalog);
  const crm = new CrmService(s);
  const pos = new PosService(s, inventory, crm);
  const attendance = new AttendanceService(s);
  const dashboard = new DashboardService(s, inventory, crm, attendance.totals);
  return {
    'attendance.clock': (scope, r) => attendance.clock(scope, r.type),
    'attendance.import': (_scope, r) => attendance.import(r.punches),
    'attendance.links': () => attendance.linkList(),
    'attendance.link': (_scope, r) => attendance.link(r.userId, r.userNo),
    'attendance.days': (_scope, r) => attendance.days(r.from, r.to),
    'dashboard.summary': () => dashboard.summary(),
    'kpi.employees': (scope, r) => dashboard.employees(scope, r.from, r.to),
    'customers.list': () => crm.list(),
    'customers.search': (_scope, r) => crm.search(r.q),
    'customers.create': (scope, r) => crm.create(scope, r),
    'customers.update': (scope, r) => crm.update(scope, r.id, r.changes),
    'customers.detail': (_scope, r) => crm.detail(r.id),
    'customers.interaction': (scope, r) => crm.addInteraction(scope, r),
    'customers.task': (scope, r) => crm.addTask(scope, r),
    'customers.taskDone': (scope, r) => crm.completeTask(scope, r.id),
    'customers.dueTasks': () => crm.dueTasks(localDay(s.now())),
    'pos.sell': (scope, r) => pos.sell(scope, r),
    'sales.list': (scope, r) => pos.list(scope, r),
    'sales.return': (scope, r) => pos.return(scope, r),
    'stock.move': (scope, r) => inventory.move(scope, r),
    'stock.history': (_scope, r) => inventory.history(r.productId, r.limit),
    'stock.low': () => inventory.low(),
    'categories.list': () => catalog.list('categories'),
    'categories.create': (scope, r) => catalog.create(scope, 'categories', r) as never,
    'categories.update': (scope, r) =>
      catalog.update(scope, 'categories', r.id, r.changes) as never,
    'categories.delete': (scope, r) => catalog.remove(scope, 'categories', r.id),
    'units.list': () => catalog.list('units'),
    'units.create': (scope, r) => catalog.create(scope, 'units', r) as never,
    'units.update': (scope, r) => catalog.update(scope, 'units', r.id, r.changes) as never,
    'units.delete': (scope, r) => catalog.remove(scope, 'units', r.id),
    'products.list': () => catalog.list('products'),
    'products.create': (scope, r) => catalog.create(scope, 'products', r) as never,
    'products.update': (scope, r) => catalog.update(scope, 'products', r.id, r.changes) as never,
    'products.delete': (scope, r) => catalog.remove(scope, 'products', r.id),
    'settings.get': () => settings.get(),
    'settings.update': (scope, p) => settings.update(scope, p),
    ...authOpHandlers(auth),
  };
}

/** User, role and own-password ops: served by AuthService (also used by the E2E harness). */
export function authOpHandlers(
  auth: AuthService,
): Pick<
  OpHandlers,
  | 'users.list'
  | 'users.create'
  | 'users.update'
  | 'roles.list'
  | 'roles.create'
  | 'roles.update'
  | 'roles.archive'
  | 'me.changePassword'
> {
  return {
    'users.list': (scope) => auth.listUsers(scope),
    'users.create': (scope, r) => auth.createUser(scope, r),
    'users.update': (scope, r) => auth.updateUser(scope, r.userId, r.changes),
    'roles.list': (scope) => auth.listRoles(scope),
    'roles.create': (scope, r) => auth.createRole(scope, r),
    'roles.update': (scope, r) => auth.updateRole(scope, r),
    'roles.archive': (scope, r) => auth.archiveRole(scope, r.name),
    'me.changePassword': (scope, r) =>
      auth.changeOwnPassword(scope, r.currentPassword, r.newPassword),
  };
}
