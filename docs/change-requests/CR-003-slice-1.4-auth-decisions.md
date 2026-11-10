# Change Request — CR-003 Slice 1.4 decisions (users, roles, sessions, audit chain)

**Requested by:** Lead Developer (Slice 1.4)
**Date:** 2026-11-10
**Type:** architecture (session custody), security defaults, scope (derived brief)
**Status:** **Open: TD decision requested.** The Principal directed on 2026-11-10 that Slice 1.4 start before the TD accepted 1.2 and 1.3 ("Start 1.4 now"). `06-DELIVERY-PLAN` has no detailed brief for 1.4 (only §4.1–§4.3 are detailed), so the scope was derived from the cited requirements (USR-001..003, AUD-001/002, GLB-007/009), ADR-007, ADR-010 and `11-SECURITY` §6–§8. Everything below is on the unmerged branch `slice/1.4-users-roles-audit`.

> A change to an approved document requires this request unless it is a typo, a non-behavioral clarification, or a progress update (`00-INDEX.md` §6).

---

## 1. Derived brief (what 1.4 delivers)

- Contracts: permission catalogue and the executable role matrix of `03` §9 (USR-002), strict request schemas, typed auth errors, and a registry of sensitive actions (AUD-002).
- Migration 0002: `users`, `roles`, `auth_sessions`; `audit_log` gains a required `seq` and a unique per-store order.
- Store Node: first-run owner setup, password and POS-PIN sign-in, lockout, refresh rotation, logout, user create/update/deactivate. Authorization is recomputed per request. Audit hash chain with verification on demand and at startup.
- Desktop: owner setup, sign-in (password or PIN), sign-out. Tokens stay in the main process.

## 2. Decisions that depart from or fill in document wording

| # | Document and current text | What Slice 1.4 does | Why (best fit) |
|---|---|---|---|
| 1 | ADR-010 "refresh token held by Electron main in the OS keychain"; `11` §6 "stored in OS keychain by main"; `03` §9 (`safeStorage`) | Access and refresh tokens are held in **main-process memory only**. Closing the app signs the user out | On a shared POS PC a keychain entry is readable by any process of the same Windows user, so the exposure equals memory, and memory leaves no token at rest. The security review agrees it is acceptable and arguably better |
| 2 | `11` §6 "Lockout: configurable threshold and duration" | Default **5 failures → 15 minutes**, set in code (`DEFAULT_LOCKOUT`), not yet in settings | No value was specified. Settings screens are Phase 8 |
| 3 | `11` §6 "Failed login audited; no user enumeration" | **One message for every failure**, including a locked account ("wrong username or password, or the account is locked for a while"). A locked account does not reveal whether the guess was right | Security review 1.4 #1: telling the right secret apart during a lock was a brute-force oracle. Cost: a locked user is not told explicitly |
| 4 | `11` §4 "Rate limit on auth endpoints" | 10 sign-in attempts per minute per username, 60 overall, in memory | Single Store Node in v1 |
| 5 | `11` §6 "Access token short-lived JWT (e.g. 15 min)" | HS256, 15 minutes, issuer and audience checked; the 32-byte secret is generated at install in the ACL-protected `store-node.json`. Refresh tokens are random, stored hashed, rotated, with a **12-hour absolute** lifetime. Reusing a rotated token revokes all of that user's sessions | Loopback single machine: no asymmetric keys needed |
| 6 | `11` §6 "Argon2id, tuned parameters" | Argon2id from **Node's built-in crypto** (no native addon), m = 19 MiB, t = 2, p = 1 (OWASP minimum), PHC string | No new dependency; same binary in development and in the packaged Electron-as-Node |
| 7 | `03` §9 "POS PIN unlocks the current session for a user with POS permission" | PIN **sign-in** for users who may sell (`sale.sell`). Password-only permissions (users, license, backup, settings, journals) refuse PIN sessions | There is no "current session" to unlock until the POS screen exists. The PIN path is otherwise as specified |
| 8 | `11` §6 "Session lock: idle lock" | **Not built**: there is no order screen to protect yet | Phase 2, with the POS screen |
| 9 | `03` §9 "Supervisor approval is a second authenticated actor" | The matrix encodes the "approval" cells (cashier: void after send, refund). The approval flow itself is Phase 5 | No voids or refunds exist yet |
| 10 | (new) Grant rule | A user may grant only roles whose permissions they hold, and may not edit users holding more. **A manager may reset a peer manager's password** (equal rights, audited) | Residual risk **R-032** |
| 11 | (new) `reports.all` | Implies `reports.ownShift`, `reports.stock`, `reports.finance` and `reports.readOnly` for authorization and granting | Otherwise an owner could not create a cashier (found by the tests) |
| 12 | ADR-007 "hash-chained … verified at startup" | A broken chain sets `health.audit = broken`, logs the first bad sequence number, and shows a non-blocking warning. **Sales are not stopped** | `11` §8: tamper evidence, not immutability. Stopping sales on a broken chain would give an attacker a cheap denial of service |
| 13 | `04` §3.1 `auth_sessions` "TTL" | No TTL index (timestamps are ISO strings, TTL needs BSON dates). Expired and revoked sessions are kept | Append-only + revoke as specified. Pruning can come with retention (Gate 8) |
| 14 | `11` §6 PIN "unique per active POS user where policy requires" | Not enforced | No policy requires it yet |
| 15 | (new) User-management UI | **API and tests only**; the desktop has setup, sign-in and sign-out | `06` Phase 8 owns user management screens |
| 16 | (new) System roles | Re-synced from the contract matrix at every Store Node start | Permissions are data in the database; custom roles can follow |

## 3. Cost

| Dimension | Estimate |
|---|---|
| Slices | 1.4 (done on the branch) |
| Calendar | none beyond 1.4 |
| Money | none |
| Ongoing support | Support guide: unlocking means waiting 15 minutes or an owner/manager resetting the password |

## 4. Risk

| New risk | Impact | Likelihood | Mitigation |
|---|---|---|---|
| R-032: a manager can reset a peer manager's password and act as them | M | L | Audited (`user.update` with fields); owners can see the trail; tighten to "owners only reset managers" if the Principal prefers |
| A locked user is not told they are locked | L | M | The message names the possibility; the lock ends in 15 minutes; managers can reset |
| Tokens in memory: every app restart signs the user out | L | H | Intended on a shared POS; PIN sign-in is quick |

## 5. Recommendation

Accept items 1–16. Amend ADR-010 and `11` §6 (session custody), `03` §9 (PIN sign-in wording) and `04` §3.1 (session TTL), and record R-032.

## 6. Decision

**Decided by:** (TD)
**Date:**
**Outcome:**
**Recorded in:**
