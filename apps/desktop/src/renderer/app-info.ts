import type { AppInfo, CafeBridge } from '@cafe-erp/contracts';
import { ERROR_CODES, type RpcError } from '@cafe-erp/contracts/errors';

export type AppInfoState = { kind: 'ready'; info: AppInfo } | { kind: 'error'; error: RpcError };

/** Pure so it is testable without a DOM; never throws. */
export async function loadAppInfo(bridge: CafeBridge | undefined): Promise<AppInfoState> {
  if (typeof bridge?.getAppInfo !== 'function') {
    return {
      kind: 'error',
      error: {
        code: ERROR_CODES.RPC_BRIDGE_UNAVAILABLE,
        message: 'Desktop bridge unavailable: the preload script did not load.',
      },
    };
  }
  try {
    const r = await bridge.getAppInfo();
    return r.ok ? { kind: 'ready', info: r.data } : { kind: 'error', error: r.error };
  } catch {
    return {
      kind: 'error',
      error: { code: ERROR_CODES.RPC_TRANSPORT_FAILED, message: 'RPC call failed.' },
    };
  }
}
