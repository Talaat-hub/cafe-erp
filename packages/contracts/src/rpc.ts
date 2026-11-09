import { z } from 'zod';
import type { RpcMethod } from './channels.ts';
import type { RpcResult } from './errors.ts';
import { StoreHealth } from './store-node.ts';

export const GetAppInfoRequest = z.strictObject({});

export const AppInfo = z.strictObject({
  name: z.string().min(1),
  version: z.string().min(1),
});
export type AppInfo = z.infer<typeof AppInfo>;

export const GetStoreHealthRequest = z.strictObject({});

export const RPC_SCHEMAS = {
  getAppInfo: { request: GetAppInfoRequest, response: AppInfo },
  getStoreHealth: { request: GetStoreHealthRequest, response: StoreHealth },
} as const satisfies Record<RpcMethod, { request: z.ZodType; response: z.ZodType }>;

/** The only surface the preload exposes to the renderer (as `window.cafe`). */
export interface CafeBridge {
  getAppInfo(): Promise<RpcResult<AppInfo>>;
  getStoreHealth(): Promise<RpcResult<StoreHealth>>;
}
