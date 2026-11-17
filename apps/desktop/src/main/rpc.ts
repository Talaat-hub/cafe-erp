import {
  ERROR_CODES,
  RPC_CHANNELS,
  RPC_SCHEMAS,
  type ApiCall,
  type RpcMethod,
  type RpcResult,
  type StoreHealth,
} from '@cafe-erp/contracts';
import type { DesktopSession } from './session.ts';

export interface RpcContext {
  appName: string;
  appVersion: string;
  getStoreHealth: () => Promise<RpcResult<StoreHealth>>;
  session: Pick<
    DesktopSession,
    'state' | 'setupOwner' | 'login' | 'loginPin' | 'logout' | 'recoverOwner' | 'api'
  >;
}

const HANDLERS: {
  [M in RpcMethod]: (ctx: RpcContext, req: unknown) => Promise<RpcResult<unknown>>;
} = {
  getAppInfo: (ctx) =>
    Promise.resolve({ ok: true, data: { name: ctx.appName, version: ctx.appVersion } }),
  getStoreHealth: (ctx) => ctx.getStoreHealth(),
  getAuthState: (ctx) => ctx.session.state(),
  setupOwner: (ctx, req) => ctx.session.setupOwner(req),
  login: (ctx, req) => ctx.session.login(req),
  loginPin: (ctx, req) => ctx.session.loginPin(req),
  logout: (ctx) => ctx.session.logout(),
  recoverOwner: (ctx, req) => ctx.session.recoverOwner(req),
  api: (ctx, req) => ctx.session.api(req as ApiCall),
};

const METHOD_BY_CHANNEL = new Map<string, RpcMethod>(
  Object.entries(RPC_CHANNELS).map(([method, channel]) => [channel, method as RpcMethod]),
);

const INTERNAL: RpcResult<never> = {
  ok: false,
  error: { code: ERROR_CODES.RPC_INTERNAL_ERROR, message: 'Internal error.' },
};

export async function handleRpc(
  channel: string,
  payload: unknown,
  ctx: RpcContext,
): Promise<RpcResult<unknown>> {
  const method = METHOD_BY_CHANNEL.get(channel);
  if (method === undefined) {
    return {
      ok: false,
      error: { code: ERROR_CODES.RPC_CHANNEL_NOT_ALLOWED, message: 'Unknown RPC channel.' },
    };
  }
  const { request, response } = RPC_SCHEMAS[method];
  const parsed = request.safeParse(payload);
  if (!parsed.success) {
    return {
      ok: false,
      error: {
        code: ERROR_CODES.VALIDATION_ERROR,
        message: 'Invalid RPC payload.',
        details: parsed.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
      },
    };
  }
  let result: RpcResult<unknown>;
  try {
    result = await HANDLERS[method](ctx, parsed.data);
  } catch {
    return INTERNAL; // no details: the renderer must not see internal state
  }
  if (!result.ok)
    return { ok: false, error: { code: result.error.code, message: result.error.message } };
  // Validate our own output too, so a handler bug cannot leak extra fields to the renderer.
  const data = response.safeParse(result.data);
  return data.success ? { ok: true, data: data.data } : INTERNAL;
}
