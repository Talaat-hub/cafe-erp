import { SettingsService } from '../application/settings-service.ts';
import type { StoreDb } from '../infrastructure/store-db.ts';
import type { OpHandlers } from './ops-routes.ts';

/** Every op in contracts/ops.ts mapped to its service (the type makes a missing op a compile error). */
export function opHandlers(s: StoreDb): OpHandlers {
  const settings = new SettingsService(s);
  return {
    'settings.get': () => settings.get(),
    'settings.update': (scope, p) => settings.update(scope, p),
  };
}
