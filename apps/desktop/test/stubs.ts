import type { CafeBridge } from '@cafe-erp/contracts';

const unused = () => Promise.reject(new Error('not used in this test'));

/** The auth half of the bridge, for tests that only exercise health or app info. */
export const AUTH_STUBS: Pick<
  CafeBridge,
  'getAuthState' | 'setupOwner' | 'login' | 'loginPin' | 'logout' | 'recoverOwner' | 'api'
> = {
  getAuthState: unused,
  setupOwner: unused,
  login: unused,
  loginPin: unused,
  logout: unused,
  recoverOwner: unused,
  api: unused,
};

/** A session that must not be touched by the test. */
export const SESSION_STUB = {
  state: unused,
  setupOwner: unused,
  login: unused,
  loginPin: unused,
  logout: unused,
  recoverOwner: unused,
  api: unused,
};
