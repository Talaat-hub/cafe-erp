import { describe, expect, it } from 'vitest';
import type { CafeBridge } from '@cafe-erp/contracts';
import { loadAppInfo } from '../src/renderer/app-info.ts';

const info = { name: 'Cafe ERP', version: '0.1.0' };
const unused = () => Promise.reject(new Error('not used in this test'));

describe('loadAppInfo (renderer bridge handling)', () => {
  it('returns RPC_BRIDGE_UNAVAILABLE when the preload did not expose window.cafe', async () => {
    await expect(loadAppInfo(undefined)).resolves.toMatchObject({
      kind: 'error',
      error: { code: 'RPC_BRIDGE_UNAVAILABLE' },
    });
  });

  it('returns RPC_BRIDGE_UNAVAILABLE when the bridge lacks getAppInfo', async () => {
    await expect(loadAppInfo({} as unknown as CafeBridge)).resolves.toMatchObject({
      kind: 'error',
      error: { code: 'RPC_BRIDGE_UNAVAILABLE' },
    });
  });

  it('returns ready with the AppInfo on success', async () => {
    const bridge: CafeBridge = {
      getAppInfo: () => Promise.resolve({ ok: true, data: info }),
      getStoreHealth: unused,
      getAuthState: unused,
      setupOwner: unused,
      login: unused,
      loginPin: unused,
      logout: unused,
      recoverOwner: unused,
      api: unused,
    };
    await expect(loadAppInfo(bridge)).resolves.toEqual({ kind: 'ready', info });
  });

  it('passes a typed RPC error through unchanged', async () => {
    const error = { code: 'VALIDATION_ERROR' as const, message: 'Invalid RPC payload.' };
    const bridge: CafeBridge = {
      getAppInfo: () => Promise.resolve({ ok: false, error }),
      getStoreHealth: unused,
      getAuthState: unused,
      setupOwner: unused,
      login: unused,
      loginPin: unused,
      logout: unused,
      recoverOwner: unused,
      api: unused,
    };
    await expect(loadAppInfo(bridge)).resolves.toEqual({ kind: 'error', error });
  });

  it('maps a rejected IPC call to RPC_TRANSPORT_FAILED instead of throwing', async () => {
    const bridge: CafeBridge = {
      getAppInfo: () => Promise.reject(new Error('ipc down')),
      getStoreHealth: unused,
      getAuthState: unused,
      setupOwner: unused,
      login: unused,
      loginPin: unused,
      logout: unused,
      recoverOwner: unused,
      api: unused,
    };
    await expect(loadAppInfo(bridge)).resolves.toMatchObject({
      kind: 'error',
      error: { code: 'RPC_TRANSPORT_FAILED' },
    });
  });
});
