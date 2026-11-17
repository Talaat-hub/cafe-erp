import {
  ERROR_CODES,
  SessionTokens,
  SessionUser,
  OwnerRecoveryResult,
  SetupOwnerResult,
  SetupStatus,
  OPS,
  OPS_PATH_PREFIX,
  type ApiCall,
  type AuthState,
  type SetupOwnerState,
  type RpcResult,
} from '@cafe-erp/contracts';
import type { z } from 'zod';
import type { StoreCall } from './store-node-client.ts';

const API = {
  setup: '/api/v1/setup',
  setupOwner: '/api/v1/setup/owner',
  login: '/api/v1/auth/login',
  pin: '/api/v1/auth/pin',
  refresh: '/api/v1/auth/refresh',
  logout: '/api/v1/auth/logout',
  me: '/api/v1/auth/me',
  ownerRecovery: '/api/v1/owner/recovery',
} as const;

/** Refresh this long before the access token expires. */
const REFRESH_EARLY_MS = 60_000;

/** Only these mean the session itself is gone; maintenance answers (503s) keep the user signed in. */
const SESSION_GONE: readonly string[] = [
  ERROR_CODES.AUTH_SESSION_EXPIRED,
  ERROR_CODES.AUTH_REQUIRED,
];

/**
 * The signed-in session, held by the main process only (11-SECURITY §6: the renderer never
 * receives an access or refresh token). In memory: closing the app signs the user out, so no token
 * is ever at rest on a shared POS machine (CR-003).
 */
export class DesktopSession {
  private tokens: SessionTokens | null = null;
  private readonly call: StoreCall;
  private readonly now: () => number;

  constructor(call: StoreCall, now: () => number = () => Date.now()) {
    this.call = call;
    this.now = now;
  }

  private signedIn(user: SessionUser): RpcResult<AuthState> {
    return { ok: true, data: { state: 'signed-in', user } };
  }

  private async signedOutOrSetup(): Promise<RpcResult<AuthState>> {
    const r = await this.call(SetupStatus, 'GET', API.setup);
    if (!r.ok) return r;
    const setupRequired = r.data?.setupRequired === true;
    return {
      ok: true,
      data: { state: setupRequired ? 'setup-required' : 'signed-out', user: null },
    };
  }

  /** A new sign-in replaces the current one: revoke it first so it does not stay live. */
  private async endCurrent(): Promise<void> {
    const token = this.tokens?.accessToken;
    this.tokens = null;
    if (token !== undefined) await this.call(null, 'POST', API.logout, { userToken: token });
  }

  private async adopt(r: RpcResult<SessionTokens | null>): Promise<RpcResult<AuthState>> {
    if (!r.ok) return r;
    if (r.data === null) return this.signedOutOrSetup();
    this.tokens = r.data;
    return this.signedIn(r.data.user);
  }

  /** A valid access token, refreshing (and rotating) when close to expiry; null when signed out. */
  async accessToken(): Promise<string | null> {
    if (this.tokens === null) return null;
    if (Date.parse(this.tokens.accessExpiresAt) - this.now() > REFRESH_EARLY_MS) {
      return this.tokens.accessToken;
    }
    const r = await this.call(SessionTokens, 'POST', API.refresh, {
      body: { refreshToken: this.tokens.refreshToken },
    });
    if (!r.ok || r.data === null) {
      if (!r.ok && !SESSION_GONE.includes(r.error.code)) return this.tokens.accessToken;
      this.tokens = null;
      return null;
    }
    this.tokens = r.data;
    return r.data.accessToken;
  }

  /** Confirms the session with the Store Node, so a deactivation or revocation shows at once. */
  async state(): Promise<RpcResult<AuthState>> {
    const token = await this.accessToken();
    if (token === null) return this.signedOutOrSetup();
    const me = await this.call(SessionUser, 'GET', API.me, { userToken: token });
    if (me.ok && me.data !== null) return this.signedIn(me.data);
    if (!me.ok && !SESSION_GONE.includes(me.error.code)) return me;
    this.tokens = null;
    return this.signedOutOrSetup();
  }

  /** The recovery code passes through to be shown once; it is not kept here (CR-004). */
  async setupOwner(body: unknown): Promise<RpcResult<SetupOwnerState>> {
    await this.endCurrent();
    const r = await this.call(SetupOwnerResult, 'POST', API.setupOwner, { body });
    if (!r.ok) return r;
    if (r.data === null) {
      return { ok: false, error: { code: ERROR_CODES.RPC_INTERNAL_ERROR, message: 'No answer.' } };
    }
    const { recoveryCode, ...tokens } = r.data;
    this.tokens = tokens;
    return { ok: true, data: { state: 'signed-in', user: tokens.user, recoveryCode } };
  }

  /** Break-glass owner reset; signs nobody in. The new single-use code passes through once. */
  async recoverOwner(body: unknown): Promise<RpcResult<SetupOwnerState>> {
    await this.endCurrent();
    const r = await this.call(OwnerRecoveryResult, 'POST', API.ownerRecovery, { body });
    if (!r.ok) return r;
    if (r.data === null) {
      return { ok: false, error: { code: ERROR_CODES.RPC_INTERNAL_ERROR, message: 'No answer.' } };
    }
    const next = await this.signedOutOrSetup();
    if (!next.ok) return next;
    return { ok: true, data: { ...next.data, recoveryCode: r.data.recoveryCode } };
  }

  async login(body: unknown): Promise<RpcResult<AuthState>> {
    await this.endCurrent();
    return this.adopt(await this.call(SessionTokens, 'POST', API.login, { body }));
  }

  async loginPin(body: unknown): Promise<RpcResult<AuthState>> {
    await this.endCurrent();
    return this.adopt(await this.call(SessionTokens, 'POST', API.pin, { body }));
  }

  /**
   * A business operation (Phase 2+): the input is checked against OPS before it leaves the main
   * process, sent with the user's token, and the answer is checked against the op's output schema.
   */
  async api(call: ApiCall): Promise<RpcResult<unknown>> {
    const spec: { input: z.ZodType; output: z.ZodType } = OPS[call.op];
    const input = spec.input.safeParse(call.input ?? {});
    if (!input.success) {
      return {
        ok: false,
        error: {
          code: ERROR_CODES.VALIDATION_ERROR,
          message: 'Invalid input.',
          details: input.error.issues.map((i) => ({ path: i.path.join('.'), message: i.message })),
        },
      };
    }
    const token = await this.accessToken();
    if (token === null) {
      return { ok: false, error: { code: ERROR_CODES.AUTH_REQUIRED, message: 'Sign in first.' } };
    }
    return this.call(spec.output, 'POST', `${OPS_PATH_PREFIX}${call.op}`, {
      body: input.data,
      userToken: token,
    });
  }

  /** Revokes the session on the Store Node and forgets every token here, even if that call fails. */
  async logout(): Promise<RpcResult<AuthState>> {
    await this.endCurrent();
    return this.signedOutOrSetup();
  }
}
