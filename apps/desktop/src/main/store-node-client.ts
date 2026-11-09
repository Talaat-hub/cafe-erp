import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import {
  ERROR_CODES,
  ErrorEnvelope,
  STORE_NODE_API,
  StoreHealth,
  StoreNodeClientConfig,
  type RpcResult,
} from '@cafe-erp/contracts';

export const HEALTH_TIMEOUT_MS = 3000;

/** Same location rule as the Store Node (`CAFE_ERP_DATA_DIR` or `%ProgramData%\CafeERP`). */
export function clientConfigPath(env: Record<string, string | undefined> = process.env): string {
  const override = env['CAFE_ERP_DATA_DIR'];
  const root =
    override !== undefined && override !== ''
      ? override
      : join(env['ProgramData'] ?? 'C:\\ProgramData', 'CafeERP');
  return join(root, 'config', 'client.json');
}

const unavailable = (message: string): RpcResult<never> => ({
  ok: false,
  error: { code: ERROR_CODES.STORE_NODE_UNAVAILABLE, message },
});

/**
 * Main-process side of TB-2. The token is read here and sent only to 127.0.0.1; it never reaches
 * the renderer. Every response is schema-checked before it is trusted.
 */
export async function fetchStoreHealth(
  configPath: string = clientConfigPath(),
  fetchImpl: typeof fetch = fetch,
): Promise<RpcResult<StoreHealth>> {
  let config: StoreNodeClientConfig;
  try {
    const parsed = StoreNodeClientConfig.safeParse(JSON.parse(await readFile(configPath, 'utf8')));
    if (!parsed.success) return unavailable('Store service configuration is invalid.');
    config = parsed.data;
  } catch {
    return unavailable('Store service is not set up on this computer.');
  }

  let res: Response;
  let body: unknown;
  try {
    res = await fetchImpl(`http://127.0.0.1:${String(config.port)}${STORE_NODE_API.health}`, {
      headers: { authorization: `Bearer ${config.token}` },
      signal: AbortSignal.timeout(HEALTH_TIMEOUT_MS),
      redirect: 'error',
    });
    body = await res.json();
  } catch {
    return unavailable('Store service is not responding.');
  }

  if (res.status === 200 || res.status === 503) {
    const health = StoreHealth.safeParse(body);
    if (health.success) return { ok: true, data: health.data };
  }
  const envelope = ErrorEnvelope.safeParse(body);
  if (envelope.success) {
    return {
      ok: false,
      error: { code: envelope.data.error.code, message: envelope.data.error.message },
    };
  }
  return {
    ok: false,
    error: { code: ERROR_CODES.RPC_INTERNAL_ERROR, message: 'Unexpected store service response.' },
  };
}
