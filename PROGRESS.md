# PROGRESS — working resume file

Read this first when a session resumes (Principal instruction 2026-11-17). It holds what is done, what is left, which files changed, the decisions taken and the last completed step. The formal session log stays in `docs/15-PROGRESS.md`.

**The project is not complete until every requirement below is implemented and verified.**

## Last completed step

2026-11-18:

- `main`: Gate 1, 2.0 (`c42d64e`), 2.1 (`f658013`), 2.2 (`0596c55`), 2.3 (`4ced165`).

| Slice                      | PR  | Branch                 | State                                                 |
| -------------------------- | --- | ---------------------- | ----------------------------------------------------- |
| 2.4 POS + invoice template | #17 | `slice/2.4-pos`        | Targets `main` at `323f681`; CI did not run (minutes) |
| 2.5 CRM + PII encryption   | #18 | `slice/2.5-crm`        | Base 2.4                                              |
| 2.6 dashboard + KPIs       | #19 | `slice/2.6-dashboard`  | Base 2.5                                              |
| 2.7 attendance             | #20 | `slice/2.7-attendance` | Base 2.6; local: 294 unit, 69 integration, 15 E2E     |

**Blocker: GitHub Actions minutes are exhausted.** CI jobs on the private repo do not start ("recent account payments have failed or your spending limit needs to be increased"), so merges are paused pending the Principal's choice.

Remaining:

- 2.8 licensing: needs the panel product code and public key.
- 2.9 data protection, rest: Admin-only database access, BitLocker check, admin-only import/export.
- 2.10 topology: LAN main PC, branches cluster.
- Manual test guide.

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
