import type { CafeBridge, StoreHealth } from '@cafe-erp/contracts';
import { ERROR_CODES, type ErrorCode } from '@cafe-erp/contracts/errors';

export const HEALTH_POLL_MS = 3000;

export type StoreHealthState =
  { kind: 'ok'; health: StoreHealth } | { kind: 'maintenance'; code: ErrorCode; message: string };

const MESSAGES: Partial<Record<ErrorCode, string>> = {
  [ERROR_CODES.HEALTH_DB_DOWN]: 'The database is not available. Sales are paused until it is back.',
  [ERROR_CODES.HEALTH_STARTING]: 'The store service is starting.',
  [ERROR_CODES.STORE_NODE_UNAVAILABLE]: 'The store service is not running.',
  [ERROR_CODES.STORE_NODE_UNAUTHORIZED]: 'The store service rejected this computer. Re-run setup.',
};

function maintenance(code: ErrorCode, fallback: string): StoreHealthState {
  return { kind: 'maintenance', code, message: MESSAGES[code] ?? fallback };
}

/**
 * FND-002: anything other than a confirmed healthy store is maintenance. Pure, never throws, so a
 * broken bridge shows the blocking screen instead of a blank window.
 */
export async function loadStoreHealth(bridge: CafeBridge | undefined): Promise<StoreHealthState> {
  if (typeof bridge?.getStoreHealth !== 'function') {
    return maintenance(ERROR_CODES.RPC_BRIDGE_UNAVAILABLE, 'Desktop bridge unavailable.');
  }
  try {
    const r = await bridge.getStoreHealth();
    if (!r.ok) return maintenance(r.error.code, r.error.message);
    if (r.data.status === 'ok') return { kind: 'ok', health: r.data };
    return maintenance(r.data.code ?? ERROR_CODES.HEALTH_DB_DOWN, 'The store is in maintenance.');
  } catch {
    return maintenance(ERROR_CODES.RPC_TRANSPORT_FAILED, 'RPC call failed.');
  }
}
