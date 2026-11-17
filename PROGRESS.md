# PROGRESS — working resume file

Read this first when a session resumes (Principal instruction 2026-11-17). It holds what is done, what is left, which files changed, the decisions taken and the last completed step. The formal session log stays in `docs/15-PROGRESS.md`.

**The project is not complete until every requirement below is implemented and verified.**

## Last completed step

2026-11-17 — Final TD rulings on Slice 1.4 implemented on `slice/1.4-users-roles-audit` (single-use recovery code, transfer lockout, kit-move prompt, new owner can change the old owner's role). Local checks green: 260 unit, 54 integration (MongoDB 9.0.8 on the Principal's PC), 13 E2E, lint, typecheck, format, secret scan.

## Authority now

- TD's last message (2026-11-17): Gate 1 approved; the builder merges its own PRs once CI is green on the exact head; no further approval gates.
- From 2026-11-17 the **Principal is the only source of direction**. Proceed on defaults and best fit; ask only when a decision is genuinely the Principal's.
- Standing rules kept: no MongoDB binaries bundled or downloaded; official driver only; no raw-MAC-only binding; no `--no-verify`; no skipped or weakened tests; no force-push.

## Completed

| Item                                                                                                                | Where                        |
| ------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| Slice 1.1 repo, toolchain, CI, shell                                                                                | `main` (PR #1)               |
| Slice 1.2 Store Node, Mongo replica set, migrations, IPC                                                            | PR #8 (`a938794`, CI green)  |
| Slice 1.3 backup, restore drill, installer, support bundle, passphrase kit, ADR-027                                 | PR #10 (`be3718a`, CI green) |
| Slice 1.4 users, roles, sessions, audit chain, single owner, recovery code                                          | PR #11                       |
| TD final rulings (single-use code, transfer lockout, kit prompt, ADR-027 confirmed)                                 | 1.4 branch, this step        |
| Reference review: licence panel contract (ANB2/Ed25519, `.anbc`, 32-hex device code, fpv 1) and pharmacy app source | scratchpad, summarised below |

## Remaining (in order)

1. Merge PR #8 → `main`; retarget #10, CI, merge; retarget #11, CI, merge. Record merge SHAs here and in `docs/15-PROGRESS.md`.
2. Short manual test guide for the Principal (install, owner setup, sign-in, wrong password, backup/restore, recovery code, transfer).
3. Phase 2+ per the Principal's 2026-11-17 list:
   - A. Database encrypted from all roles and from the local device; only the Admin role gets database access.
   - B. Roles: Admin (everything), Manager (cannot see Admin in the user list, never imports or exports data), lower roles.
   - C. CRM (optional, as complete as reasonable).
   - D. Dashboard and employee KPI charts for managers.
   - E. Fingerprint attendance machine integration point (clock in/out, breaks).
   - F. Invoice printer integration with a variable template (company name header and so on).
   - G. Categories, units, products create/delete; role creation by Admin and Manager (Manager only below Manager; Seller/Delivery see POS and inventory only, may change their own password).
   - H. Database topology: one local PC, a main PC shared over the LAN by IP, or several branches in a MongoDB cluster.
   - I. Licence activation against the Anubis panel (device code → ANB2 lease; subscription or perpetual).
4. Verify each with tests and CI; final installer test on several devices.

## Open questions for the Principal

- Panel product code and Ed25519 public key for this app (Pharmacy is `PHM`, Factory is `FAC`). Until given, the verifier is built with a test key and the code is configurable.

## Decisions (this phase)

| Date       | Decision                                                                                                  | Why                   |
| ---------- | --------------------------------------------------------------------------------------------------------- | --------------------- |
| 2026-11-17 | Recovery code single-use; a new kit is sealed on each use (fresh kit when the old one is off the machine) | TD ruling             |
| 2026-11-17 | Re-entered passwords count toward sign-in lockout                                                         | TD ruling             |
| 2026-11-17 | Root `PROGRESS.md` is the resume file                                                                     | Principal instruction |

## Modified files (this step)

- `packages/contracts/src/auth.ts`, `rpc.ts` — recovery request takes the passphrase; result returns the new code
- `apps/store-node/src/application/auth-service.ts`, `ports.ts` — single-use rotation, serialized kit writes, counted password re-entry
- `apps/store-node/src/infrastructure/mongo-auth-repo.ts`, `backup/recovery-kit.ts` — compare-and-set rotation; fresh kit when missing
- `apps/store-node/src/api/auth-routes.ts`, `apps/desktop/src/main/session.ts`, `apps/desktop/src/renderer/Auth.tsx` — API and UI
- Tests: `auth-service.test.ts`, `auth-api.test.ts`, `support/memory-auth-repo.ts`, `desktop/e2e/store-node.e2e.ts`
- Docs: `07-DECISIONS.md` (ADR-027 confirmed), `11-SECURITY-AND-OPERATIONS.md` §6, CR-003, `CHANGELOG.md`
