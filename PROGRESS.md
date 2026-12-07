# PROGRESS — working resume file

Read this first when a session resumes (Principal instruction 2026-11-17). It holds what is done, what is left, which files changed, the decisions taken and the last completed step. The formal session log stays in `docs/15-PROGRESS.md`.

**The project is not complete until every requirement below is implemented and verified.**

## Last completed step

2026-12-07 (state audit; see `handoff/STATE-AUDIT-2026-12-07.md`):

- `origin/main` is `f88210558edf7700b634ff804cba1b4679541ba6` — "Merge PR #18: Slice 2.5 CRM and
  personal-data encryption". `main` now holds Slices 1.1–2.5.
- Slice 2.6 (#19, `slice/2.6-dashboard`, head `36bd876`) and Slice 2.7 (#20,
  `slice/2.7-attendance`, head `1e8a2e8`) are open. #20 is stacked on #19 and shows `CONFLICTING`
  because #19 merged `main` after #20 branched.
- GitHub Actions is available again: a dispatch of `ci.yml` on `main` (`f882105`) started run
  [47917812359](https://github.com/Talaat-hub/cafe-erp/actions/runs/47917812359). That proves CI can
  run; no green run exists yet on the exact 2.6 / 2.7 heads.
- Repository visibility is **PUBLIC** on GitHub; README/ADR-028 still say private. Visibility was
  not changed. Actions permissions are enabled.
- Local environment verified: Node 24.19.0, npm 11.17.0, MongoDB Community 9.0.8 at
  `C:\Program Files\MongoDB\Server\9.0\bin`. `npm test` on the 2.6 head: 22 files, 291 tests passed.

| Slice                 | PR  | Branch                  | State                                                                              |
| --------------------- | --- | ----------------------- | ---------------------------------------------------------------------------------- |
| 2.5 CRM               | #18 | `slice/2.5-crm`         | Merged `main` (`f882105`)                                                          |
| 2.6 dashboard + KPIs  | #19 | `slice/2.6-dashboard`   | Open, base `main`, head `36bd876`, MERGEABLE; audit findings open                  |
| 2.7 attendance        | #20 | `slice/2.7-attendance`  | Open, base `slice/2.6-dashboard`, head `1e8a2e8`, CONFLICTING; audit findings open |
| chore ponytail plugin | #2  | `chore/ponytail-plugin` | Open; Principal's separate tooling decision                                        |

Merge rule: when a PR is green on its exact head, merge it, merge `main` into the next branch, retarget that PR to `main`, push, wait for CI, repeat. Resolve #20's conflict by a normal merge of
`main` into the branch, never a rebase or force-push.

Next: reconcile the documentation (this change), then stabilize PR #19, integrate it, reconcile
PR #20, integrate it. Do not start Slice 2.8 or any new business slice before that.

## Authority now

- TD's last message (2026-11-17): Gate 1 approved; the builder merges its own PRs once CI is green on the exact head; no further approval gates.
- From 2026-11-17 the **Principal is the only source of direction**. Proceed on defaults and best fit; ask only when a decision is genuinely the Principal's.
- Still in force (2026-12-07): do not merge a PR without explicit owner authorization in the current task. The stacked order #19 → #20 is preserved; no force-push or rebase of shared branches.
- Standing rules kept: no MongoDB binaries bundled or downloaded; official driver only; no raw-MAC-only binding; no `--no-verify`; no skipped or weakened tests; no force-push.

## Completed

| Item                                                                                                                | Where                        |
| ------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| Slice 1.1 repo, toolchain, CI, shell                                                                                | `main` (PR #1)               |
| Slice 1.2 Store Node, Mongo replica set, migrations, IPC                                                            | PR #8 (`a938794`, CI green)  |
| Slice 1.3 backup, restore drill, installer, support bundle, passphrase kit, ADR-027                                 | PR #10 (`be3718a`, CI green) |
| Slice 1.4 users, roles, sessions, audit chain, single owner, recovery code                                          | PR #11                       |
| Slice 2.0 generic ops channel, app shell, company settings                                                          | `main` (`c42d64e`)           |
| Slice 2.1 roles and custom roles                                                                                    | `main` (`f658013`)           |
| Slice 2.2 catalog                                                                                                   | `main` (`0596c55`, PR #15)   |
| Slice 2.3 inventory                                                                                                 | `main` (`4ced165`, PR #16)   |
| Slice 2.4 POS, returns, invoice template                                                                            | `main` (PR #17)              |
| Slice 2.5 CRM and customer PII encryption                                                                           | `main` (`f882105`, PR #18)   |
| TD final rulings (single-use code, transfer lockout, kit prompt, ADR-027 confirmed)                                 | 1.4 branch, this step        |
| Reference review: licence panel contract (ANB2/Ed25519, `.anbc`, 32-hex device code, fpv 1) and pharmacy app source | scratchpad, summarised below |

## Remaining (in order)

1. Reconcile the stale state documents (`PROGRESS.md`, `docs/15-PROGRESS.md`, `README.md`,
   `CLAUDE.md`, the handoff warning, ADR-028 note, R-035, changelog) — docs only.
2. Stabilize Slice 2.6 (PR #19): fix the audit findings, add the missing tests, settle the return
   attribution and Manager/Admin attendance questions, then run the gate or CI on the exact head.
3. Integrate PR #19 with owner authorization (merge commit). Then merge the new `main` into
   `slice/2.7-attendance` (normal merge), retarget #20 to `main`.
4. Stabilize Slice 2.7 (PR #20): fix the audit findings, add parser/clock tests, run the gate or CI
   on the exact head, integrate with owner authorization.
5. Short manual test guide for the Principal (install, owner setup, sign-in, wrong password,
   backup/restore, recovery code, transfer).
6. Phase 2+ per the Principal's 2026-11-17 list, in slice order; licensing 2.8 stays blocked until
   the Anubis product code and Ed25519 public key are provided.
7. Verify each with tests and CI; final installer test on several devices.

## Phase 2 build plan (Principal 2026-11-17)

One branch and one PR per slice, merged when CI is green on the exact head. Each slice updates this file.

| Slice               | Content                                                                                                                                                                                                                                                                                                                                                                                                                                 | Covers       |
| ------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------ |
| 2.0 Platform        | One generic RPC channel: renderer `api(op, input)` → main checks the op against a contracts table (method, path, zod request/response) → Store Node with the user token. App shell with permission-filtered navigation, English/Arabic. Company settings (name, phone, address, tax number, currency, logo text)                                                                                                                        | base for all |
| 2.1 Roles           | Admin (the single owner, shown as "Admin"), Manager, Seller, Delivery, plus custom roles. Admin and Manager create roles; a role may hold only permissions its creator holds, and a Manager can never create or grant Manager-level rights (`users.manage`, `roles.manage`). Managers never see Admin users. `data.transfer` (import/export) and `database.manage` are Admin only. Seller/Delivery: POS + inventory view + own password | B, G         |
| 2.2 Catalog         | Categories, units, products (SKU, barcode, price and cost in minor units, min stock, active); create, edit, delete (refused while in use → archive instead)                                                                                                                                                                                                                                                                             | G            |
| 2.3 Inventory       | Stock movements (receive, adjust, sale, return) in transactions; stock levels; low stock                                                                                                                                                                                                                                                                                                                                                | G            |
| 2.4 POS             | Cart, discount, cash and manual card payment, sale numbering, stock deduction in one transaction, customer pick, returns. Invoice/receipt template with variables (`{{company.name}}`, `{{invoice.number}}`, lines, totals) printed via Electron `webContents.print`; printer port for ESC/POS later                                                                                                                                    | F            |
| 2.5 CRM             | Customers (PII encrypted), tags/segments, interactions log, follow-up tasks, purchase history, customer discount, simple loyalty points                                                                                                                                                                                                                                                                                                 | C            |
| 2.6 Dashboard       | Sales today/7 days/30 days, top products, low stock, open tasks; employee KPIs (sales count and amount, items, returns, days present, worked and break minutes) with SVG charts, manager and admin only                                                                                                                                                                                                                                 | D            |
| 2.7 Attendance      | `AttendanceDevicePort` (wire for a ZKTeco-type machine), file import (CSV with header or ZKTeco `attlog.dat`), in-app clock in/out/break, day summaries; user number = machine user number                                                                                                                                                                                                                                              | E            |
| 2.8 Licensing       | Device code fpv 1 (pharmacy-compatible: SHA-256 of board UUID + BIOS serial, disk then hashed MAC as fallbacks, 32 hex), ANB2 Ed25519 verifier with `kid` key set, `.anbc` or raw token, subscription and perpetual, lock screen, sequence high-water mark, clock-rollback check; Store Node refuses business writes when unlicensed                                                                                                    | I            |
| 2.9 Data protection | AES-256-GCM field encryption for PII (customers, employee personal data) with a data key in the protected config and in the recovery kit; MongoDB auth + ACL (done); Admin-only "Database access" (read-only Compass connection string after password re-entry, audited); BitLocker status warning in health                                                                                                                            | A            |
| 2.10 Topology       | Mode 1 local (default). Mode 2 main PC: Store Node also listens on the LAN with TLS (self-signed cert, pinned by a short security code) and a join code; other PCs install in terminal mode and connect by IP. Mode 3 branches: provisioning accepts an existing MongoDB replica-set/cluster URI instead of the local instance                                                                                                          | H            |

Design notes:

- The app talks to MongoDB only through the Store Node (unlike the pharmacy app, which exposes MongoDB on the LAN); terminals use the Store Node API over TLS. Fewer exposed credentials, same result.
- MongoDB Community has no encryption at rest (Enterprise only), so "encrypted from the local device" is met by field-level encryption of sensitive data, access control, folder ACLs and a BitLocker check, the same layers the Factory licence spec asks for.
- Services in new slices use the Mongo repository directly and are tested against a real replica set (integration); pure rules (money, KPIs, attendance, templates, licence) get unit tests.

## Open questions for the Principal

- Panel product code and Ed25519 public key for this app (Pharmacy is `PHM`, Factory is `FAC`). Until given, do not generate or ship a production test key; build the verifier only against the accepted ANB2/Ed25519 contract.
- Repository visibility: GitHub reports **PUBLIC**, while README/ADR-028 describe a private repository. Confirm the intended setting. Visibility was not changed.
- Slice 2.6: confirm the return-attribution policy for employee KPIs (the user who processed the return, the seller who made the sale, or both), and confirm that a Manager must not see the Admin's attendance/KPI figures.
- Slice 2.7: confirm whether re-linking a machine number should move historical punches or only future ones; confirm whether out-of-order/invalid clocks are rejected or stored as anomalous open records.

## Decisions (this phase)

| Date       | Decision                                                                                                         | Why                                 |
| ---------- | ---------------------------------------------------------------------------------------------------------------- | ----------------------------------- |
| 2026-11-17 | Recovery code single-use; a new kit is sealed on each use (fresh kit when the old one is off the machine)        | TD ruling                           |
| 2026-11-17 | Re-entered passwords count toward sign-in lockout                                                                | TD ruling                           |
| 2026-11-17 | Root `PROGRESS.md` is the resume file                                                                            | Principal instruction               |
| 2026-12-07 | `PROGRESS.md` is the session-resume source; `docs/15-PROGRESS.md` is the formal log, not a competing resume file | Principal instruction; audit        |
| 2026-12-07 | Record the public-visibility and Actions discrepancies; do not change either setting                             | Audit; owner authorization required |

## Modified files (this step — docs reconciliation, 2026-12-07)

- `handoff/STATE-AUDIT-2026-12-07.md` — new verified state audit
- `PROGRESS.md`, `docs/15-PROGRESS.md`, `README.md`, `CLAUDE.md` — current state and next action
- `handoff/DEVELOPER-START-MESSAGE.md` — historical-only warning
- `docs/07-DECISIONS.md` — dated ADR-028 update note (decision unchanged)
- `docs/08-RISK-REGISTER.md` — R-035 status after the CI dispatch
- `CHANGELOG.md` — docs entry
- `AGENTS.md` — repository-level operating contract (new, tracked)

### Historical: modified files in the 2026-11-17 Slice 1.4 step

- `packages/contracts/src/auth.ts`, `rpc.ts` — recovery request takes the passphrase; result returns the new code
- `apps/store-node/src/application/auth-service.ts`, `ports.ts` — single-use rotation, serialized kit writes, counted password re-entry
- `apps/store-node/src/infrastructure/mongo-auth-repo.ts`, `backup/recovery-kit.ts` — compare-and-set rotation; fresh kit when missing
- `apps/store-node/src/api/auth-routes.ts`, `apps/desktop/src/main/session.ts`, `apps/desktop/src/renderer/Auth.tsx` — API and UI
- Tests: `auth-service.test.ts`, `auth-api.test.ts`, `support/memory-auth-repo.ts`, `desktop/e2e/store-node.e2e.ts`
- Docs: `07-DECISIONS.md` (ADR-027 confirmed), `11-SECURITY-AND-OPERATIONS.md` §6, CR-003, `CHANGELOG.md`
