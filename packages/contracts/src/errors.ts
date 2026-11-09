export const ERROR_CODES = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  RPC_CHANNEL_NOT_ALLOWED: 'RPC_CHANNEL_NOT_ALLOWED',
  RPC_SENDER_NOT_TRUSTED: 'RPC_SENDER_NOT_TRUSTED',
  RPC_TRANSPORT_FAILED: 'RPC_TRANSPORT_FAILED',
  RPC_BRIDGE_UNAVAILABLE: 'RPC_BRIDGE_UNAVAILABLE',
  RPC_INTERNAL_ERROR: 'RPC_INTERNAL_ERROR',
} as const;

export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export interface RpcError {
  code: ErrorCode;
  message: string;
  details?: { path: string; message: string }[];
}

export type RpcResult<T> = { ok: true; data: T } | { ok: false; error: RpcError };
