// The complete RPC allowlist. Kept free of imports so the sandboxed preload bundles only strings.
export const RPC_CHANNELS = {
  getAppInfo: 'app:get-info',
  getStoreHealth: 'store:get-health',
  getAuthState: 'auth:get-state',
  setupOwner: 'auth:setup-owner',
  login: 'auth:login',
  loginPin: 'auth:login-pin',
  logout: 'auth:logout',
  recoverOwner: 'auth:recover-owner',
  /** Business operations, checked against OPS (ops.ts). */
  api: 'api:call',
} as const;

export type RpcMethod = keyof typeof RPC_CHANNELS;
export type RpcChannel = (typeof RPC_CHANNELS)[RpcMethod];
