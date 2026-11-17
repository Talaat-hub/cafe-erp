// Lockout policy (USR-003). Pure: no I/O, no clock of its own.

export interface LockoutPolicy {
  /** Failed attempts that trigger a lock. */
  threshold: number;
  /** Lock duration in minutes. */
  lockMinutes: number;
}

/** Provisional default (11-SECURITY §6 "configurable"): 5 failures lock for 15 minutes. */
export const DEFAULT_LOCKOUT: LockoutPolicy = { threshold: 5, lockMinutes: 15 };

export interface LockState {
  failedAttempts: number;
  lockedUntil: string | null;
}

export function isLocked(s: LockState, now: Date): boolean {
  return s.lockedUntil !== null && Date.parse(s.lockedUntil) > now.getTime();
}

/** State after one more failure; locks (and restarts the count) when the threshold is reached. */
export function afterFailure(
  s: LockState,
  now: Date,
  p: LockoutPolicy,
): LockState & { lockedNow: boolean } {
  // An expired lock starts a fresh count.
  const base = s.lockedUntil !== null && !isLocked(s, now) ? 0 : s.failedAttempts;
  const failedAttempts = base + 1;
  if (failedAttempts >= p.threshold) {
    return {
      failedAttempts: 0,
      lockedUntil: new Date(now.getTime() + p.lockMinutes * 60_000).toISOString(),
      lockedNow: true,
    };
  }
  return { failedAttempts, lockedUntil: null, lockedNow: false };
}

export const AFTER_SUCCESS: LockState = { failedAttempts: 0, lockedUntil: null };
