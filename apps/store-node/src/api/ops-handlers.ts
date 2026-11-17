import type { AuthService } from '../application/auth-service.ts';
import { SettingsService } from '../application/settings-service.ts';
import type { StoreDb } from '../infrastructure/store-db.ts';
import type { OpHandlers } from './ops-routes.ts';

/** Every op in contracts/ops.ts mapped to its service (the type makes a missing op a compile error). */
export function opHandlers(s: StoreDb, auth: AuthService): OpHandlers {
  const settings = new SettingsService(s);
  return {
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
