import { z } from 'zod';
import type { RpcMethod } from './channels.ts';
import type { RpcResult } from './errors.ts';

export const GetAppInfoRequest = z.strictObject({});

export const AppInfo = z.strictObject({
  name: z.string().min(1),
  version: z.string().min(1),
  // Store Node health arrives in Slice 1.2; until then the shell reports a fixed placeholder.
  health: z.literal('not-connected'),
});
export type AppInfo = z.infer<typeof AppInfo>;

export const RPC_SCHEMAS = {
  getAppInfo: { request: GetAppInfoRequest, response: AppInfo },
} as const satisfies Record<RpcMethod, { request: z.ZodType; response: z.ZodType }>;

/** The only surface the preload exposes to the renderer (as `window.cafe`). */
export interface CafeBridge {
  getAppInfo(): Promise<RpcResult<AppInfo>>;
}
