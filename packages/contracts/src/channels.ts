// The complete RPC allowlist. Kept free of imports so the sandboxed preload bundles only strings.
export const RPC_CHANNELS = {
  getAppInfo: 'app:get-info',
  getStoreHealth: 'store:get-health',
} as const;

export type RpcMethod = keyof typeof RPC_CHANNELS;
export type RpcChannel = (typeof RPC_CHANNELS)[RpcMethod];
