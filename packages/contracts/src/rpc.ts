import { z } from 'zod';
import type { RpcMethod } from './channels.ts';
import type { RpcResult } from './errors.ts';
import { LoginRequest, PinLoginRequest, SessionUser, SetupOwnerRequest } from './auth.ts';
import { StoreHealth } from './store-node.ts';

export const GetAppInfoRequest = z.strictObject({});

export const AppInfo = z.strictObject({
  name: z.string().min(1),
  version: z.string().min(1),
});
export type AppInfo = z.infer<typeof AppInfo>;

export const GetStoreHealthRequest = z.strictObject({});

/** What the renderer knows about the signed-in user. Tokens stay in the main process. */
export const AuthState = z.strictObject({
  state: z.enum(['setup-required', 'signed-out', 'signed-in']),
  user: SessionUser.nullable(),
});
export type AuthState = z.infer<typeof AuthState>;

const Empty = z.strictObject({});

export const RPC_SCHEMAS = {
  getAppInfo: { request: GetAppInfoRequest, response: AppInfo },
  getStoreHealth: { request: GetStoreHealthRequest, response: StoreHealth },
  getAuthState: { request: Empty, response: AuthState },
  setupOwner: { request: SetupOwnerRequest, response: AuthState },
  login: { request: LoginRequest, response: AuthState },
  loginPin: { request: PinLoginRequest, response: AuthState },
  logout: { request: Empty, response: AuthState },
} as const satisfies Record<RpcMethod, { request: z.ZodType; response: z.ZodType }>;

export type RpcRequest<M extends RpcMethod> = z.input<(typeof RPC_SCHEMAS)[M]['request']>;

/** The only surface the preload exposes to the renderer (as `window.cafe`). */
export interface CafeBridge {
  getAppInfo(): Promise<RpcResult<AppInfo>>;
  getStoreHealth(): Promise<RpcResult<StoreHealth>>;
  getAuthState(): Promise<RpcResult<AuthState>>;
  setupOwner(r: RpcRequest<'setupOwner'>): Promise<RpcResult<AuthState>>;
  login(r: RpcRequest<'login'>): Promise<RpcResult<AuthState>>;
  loginPin(r: RpcRequest<'loginPin'>): Promise<RpcResult<AuthState>>;
  logout(): Promise<RpcResult<AuthState>>;
}
