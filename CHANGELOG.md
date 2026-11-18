# Changelog

All notable changes to this repository are recorded here.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
This project uses phase/slice identifiers, not semantic versioning, until the first release.

## [Unreleased]

### Added — Slice 2.7 attendance (Principal item E)
- Fingerprint machine "hanging wire": `AttendanceDevicePort` (pull punches since a time) for a ZKTeco-type device once tested on hardware; until then the machine's export is imported: ZKTeco `attlog.dat` or an Excel/CSV export with English or Arabic headers, parsed on the PC, sent in chunks, deduplicated (re-importing never double counts), unknown machine numbers reported.
- Machine user numbers linked to app users; in-app clock in / out / break for everyone (Home page).
- Day summaries (first in, last out, worked and break minutes; an open shift is not counted), Attendance screen; the dashboard KPIs now include days present, hours, breaks and revenue per hour.
- Migration 0009 (`attendance_links`, append-only `attendance_punches`).

### Added — Slice 2.6 dashboard and employee KPIs (Principal item D)
- Dashboard (Admin, Manager): today's sales, tickets, average ticket, returns, low stock, due follow-ups; 7-day sales chart; top products (30 days).
- Employee performance for a date range: sales, revenue, average ticket, items, returns, days present, worked and break hours, revenue per hour (attendance from Slice 2.7), with charts per employee. A Manager does not see the Admin's figures.
- Charts are plain SVG (no new dependency).

### Added — Slice 2.5 CRM (Principal item C) and field encryption (item A, part 1)
- Customers (name, phone, email, address, notes, tags, customer discount), segments (new, regular, VIP, inactive), interactions log (call, visit, WhatsApp, email, note, complaint), follow-up tasks with a due list, purchase history, loyalty points (1 per whole 10.00). Customers screen; POS customer picker (fills the customer's discount; sale updates visits, spend and points in the same transaction).
- **Personal data encrypted at rest:** customer fields and interaction notes are AES-256-GCM in the database and its backups, with a key derived (HKDF) from the store's backup key, which the recovery kit already protects; exact phone lookup via a keyed blind index. Checked under Electron's crypto.
- Migration 0008 (`customers`, `customer_interactions` append-only, `customer_tasks`). Audited `customer.change` (field names only).

### Added — Slice 2.4 POS and invoice template (Principal item F)
- POS: product search/grid, cart, discount, cash (with change) or card, receipt number `RCP-{terminal}-{YYYYMMDD}-{seq:04}` (D-019). Prices come from the catalog on the server. Pricing per `05-DOMAIN-RULES` §2/§4: VAT 14% inclusive per line (D-003), order discount allocated by largest remainder, integer half-up (worked example §23.1 is a test).
- The sale, its number and every stock deduction are one transaction; a sale beyond stock is refused whole (D-013).
- Discounts need `discount.withinLimit`; above 10% `discount.aboveLimit` (audited `discount.override`).
- Returns: partial or full, refunded in exact proportion, restocked, never more than sold; append-only `sale_returns`, audited `sale.refund`.
- Invoice template with variables (`{{company.name}}`, `{{invoice.number}}`, `{{#lines}}…{{/lines}}`, totals, payment), edited in Settings, values HTML-escaped; printed through the Windows printer driver (80/58 mm thermal printers work through their driver). ESC/POS direct printing remains Phase 6.
- Migration 0007 (`sales`, `sale_returns`, insert-only for the app).

### Fixed
- Sign-in rate-limit test no longer depends on the wall-clock minute (fixed-clock limiter injected).

### Added — Slice 2.3 inventory
- Stock movements (receive, adjust up/down, waste; sale and return reserved for the POS): append-only, each with the product's stock in one transaction. Stock never goes below zero, even under parallel withdrawals (`STOCK_NEGATIVE`, D-013).
- Moving weighted average cost on receipts (D-014), integer and exact (BigInt).
- Low-stock list, recent movements, Inventory screen. Storekeeper can now see the catalog and stock.
- Migration 0006 (`stock_movements`, insert-only for the app). `stock.adjust` audited. A product with stock history can no longer be deleted.

### Added — Slice 2.2 catalog (Principal 2026-11-17, item G)
- Categories, units and products: create, edit, activate/deactivate, delete. Delete marks an unused record deleted (kept for history, hidden, name/SKU free again); a record in use is refused with `CATALOG_IN_USE` and should be deactivated. Duplicate names/SKUs: `CATALOG_DUPLICATE`.
- Money in integer minor units and quantities in thousandths (ADR-005); `parseMinor`/`formatMinor` parse "12.50" without floating point.
- Catalog screen (Products / Categories / Units); read-only for Seller and Delivery (`catalog.view`), editable with `menu.change` (Admin, Manager).
- Migration 0005 (`categories`, `units`, `products`, uniqueness among records not deleted). Audited `catalog.change`.

### Added — Slice 2.1 roles (Principal 2026-11-17)
- Admin / Manager / Seller / Delivery, plus custom roles created by the Admin or a Manager (`03` §9.1). A Manager never sees the Admin, never creates or grants Manager-level rights, and has no import/export (`data.transfer`) or database access.
- Users, Roles and "My password" screens; every user may change their own password (a wrong current password counts toward lockout; all sessions end).
- Migration 0004 (`roles` validator for custom roles, `archived`). New codes `ROLE_NAME_TAKEN`, `ROLE_IN_USE`, `ROLE_SYSTEM`; audited `role.create`, `role.update`, `role.archive`, `user.password.self`.

### Added — Slice 2.0 platform (Principal 2026-11-17)
- One generic, allowlisted business-operation channel: the renderer calls `api(op, input)`; the main process checks the op and input against `contracts/ops.ts` and forwards it with the user's token to `POST /api/v1/ops/<op>`; the Store Node checks the permission and validates input and output.
- Signed-in app shell with a menu filtered by permission; the owner role is shown as "Admin".
- Company profile settings (name, phone, address, tax number, currency, language, invoice footer), Admin only, audited (`settings.update`).

### Changed — final TD rulings on Slice 1.4 (2026-11-17)
- The owner recovery code is **single-use**: each use asks for the recovery passphrase, replaces the code and seals the new one into a new kit (a fresh kit if the old one was already moved off the machine). The new code is shown once. `POST /api/v1/owner/recovery` now returns `{ recoveryCode }`.
- A wrong password during ownership transfer counts toward the sign-in lockout.
- The recovery-code screen tells the owner to copy the kit to a USB drive and delete the local copy.
- ADR-027 confirmed by the TD.

### Changed — Slice 1.4 amended per CR-004 (TD Gate 1 confirmations, 2026-11-10)
- **Owner-only peer resets:** only the owner resets the password or PIN of another user who holds `users.manage`. R-032 closed by the restriction (not accepted).
- **Exactly one active owner per store:** granting the owner role by create or update is `USER_SINGLE_OWNER`; the owner cannot be demoted or deactivated (`USER_LAST_OWNER`). `POST /api/v1/owner/transfer` (owner, password session, password re-entered) moves ownership; the old owner becomes a manager; `owner.transfer` audited.
- **Break-glass owner recovery code:** generated at owner setup and shown once in the desktop. Setup asks for the recovery passphrase and seals the code into the recovery kit under it; a passphrase that does not open this machine's kit is refused before anything is written. Only an Argon2id hash is stored (`owner_recovery`, migration 0003). `POST /api/v1/owner/recovery` resets the owner password or transfers ownership, with no session; failures, resets and transfers are audited. The sign-in screen has an owner reset form. `npm run recovery-kit` shows the code from a kit, given the passphrase.
- New codes `USER_SINGLE_OWNER`; new audited actions `owner.transfer`, `owner.recovery.reset`, `owner.recovery.transfer`, `owner.recovery.failed`. Logs redact `newPassword`, `recoveryCode` and `recoveryPassphrase`.
- Setup now tells the installer to leave the kit on the machine until the owner account exists.
- R-033 (installer failure on `3c50574`) recorded as monitored. Coverage below 70% accepted for Gate 1. Licensing clarified, not built.
### Fixed — Argon2id on the installed app (ADR-027, 2026-11-10)
- The recovery-kit KDF now uses `@noble/hashes` 2.4.0 (pure JS, MIT, no dependencies). Electron's Node has no Argon2 in `node:crypto`, so first-install provisioning failed on the installed app (`ERR_CRYPTO_ARGON2_NOT_SUPPORTED`). Same parameters and output; a unit test checks the bytes against OpenSSL.
- Slice 1.4: password, PIN and owner recovery code hashing also use `@noble/hashes` (`argon2idAsync`). Before this, sign-in could not work on the installed app. Existing PHC strings are unchanged; unit tests check both directions against OpenSSL. The CI installer job now creates the owner, signs in, rejects a wrong password and reads the code back from the kit on the installed Store Node.

### Changed — Slice 1.3 amended per CR-004 (TD Gate 1 confirmations, 2026-11-10)
- **Passphrase-encrypted recovery kit** (CR-002 item 3 as amended): Argon2id (64 MiB, 3 passes, random salt) derives the key; AES-256-GCM encrypts the backup key; the raw key is never written to the kit (format version 2). The passphrase is chosen at first install (installer page; `CAFE_ERP_RECOVERY_PASSPHRASE` for silent installs and CI; a hidden prompt for the CLIs), is never stored, and is required by `restore` and `backup --recovery-kit`. A wrong passphrase fails with `RECOVERY_PASSPHRASE_WRONG` before anything is read or written. New codes `RECOVERY_PASSPHRASE_REQUIRED`, `RECOVERY_PASSPHRASE_TOO_SHORT`, `RECOVERY_PASSPHRASE_WRONG`.
- R-031 closed by this mitigation (not accepted). CR-002 accepted by the TD (items 1–14, item 3 amended); the Store Node moves off SYSTEM before the first pilot install.
- CI drill: machine B refuses to restore with no passphrase and with a wrong one (exit 78), then restores with the right one into the still-empty store.

### Added — Slice 1.4 (users, roles, sign-in, sessions, audit chain) [USR-001..003, AUD-001/002, GLB-007/009]
- **Started before TD acceptance of Slices 1.2 and 1.3 on the Principal's direction (2026-11-10).** Branch `slice/1.4-users-roles-audit` is stacked on the 1.3 branch. There is no detailed brief in `06`; the scope and 16 decisions are in CR-003, awaiting the TD.
- Executable role matrix of `03` §9 (7 roles, approval cells, password-only permissions) in `packages/contracts`, tested cell by cell and through `authorize()` for every role.
- Migration 0002: `users`, `roles`, `auth_sessions`; `audit_log` gains a required `seq` and a unique per-store order. The app user may find, insert and update, never delete.
- Store Node:
  - first-run owner setup, safe against parallel attempts;
  - password and POS-PIN sign-in, with Argon2id from Node's built-in crypto;
  - lockout after 5 failures for 15 minutes, with one answer for every failure (including locked accounts) and no user enumeration;
  - a sign-in rate limit;
  - 15-minute access tokens; refresh tokens rotate within a 12-hour absolute lifetime, and reuse revokes all sessions;
  - logout; user create, update and deactivate;
  - credential changes and deactivation end that user's sessions;
  - the last active owner is protected, and nobody can grant more than they hold.
- Authorization recomputed per request from current roles (GLB-007). A cashier calling a manager-only API directly gets 403.
- Audit hash chain (AUD-001): SHA-256 over canonical JSON with a per-store counter inside the transaction. Verification detects edits, deletions, reordering and truncation. It runs at startup (`health.audit`) and through the API. A broken chain shows a warning and does not stop sales.
- AUD-002: `AUDITED_ACTIONS` registry. Every implemented sensitive action has a test trigger; audit calls are typed against the registry.
- Desktop: owner setup, sign-in (password or PIN), sign-out. Tokens stay in main-process memory and never reach the renderer, the page or web storage.
- Dev dependency `jose` 6.2.13 (MIT, zero dependencies; approved stack). TypeScript `erasableSyntaxOnly` enabled.

### Added — Slice 1.3 (backup, restore drill, installer, support bundle) [FND-004, FND-006, OPS-001, OPS-003, OPS-004, OPS-005, OPS-007]
- **Started before TD acceptance of Slice 1.2 on the Principal's direction (2026-11-09).** Branch `slice/1.3-backup-installer-support` is stacked on the 1.2 branch. Design decisions are in CR-002, awaiting the TD.
- Encrypted, verified backups through the official driver: one snapshot, canonical EJSON, gzip, AES-256-GCM, key check, SHA-256 manifest. The Store Node backs up at start and whenever the last backup is over 24 hours old, as a read-only `cafe_backup` user. Retention keeps 30 daily and 12 monthly backups. Failures show as a warning on every screen and never stop sales.
- FND-004: a verified backup is taken before any migration on a database that already holds data. If the backup is impossible, the migration is skipped and startup stops.
- Restore verifies the checksum, key, tag and counts before writing. It refuses a store that holds data (`RESTORE_TARGET_NOT_EMPTY`) and a running Store Node (`STORE_NODE_RUNNING`), then recreates validators and indexes. `backup`, `restore` and `support-bundle` CLIs added.
- Health adds disk status (`DISK_LOW` safe-stop under 1 GB free) and backup status.
- Windows installer (`npm run dist`, electron-builder NSIS, per-machine):
  - checks for MongoDB 7.0+ before copying anything (`MONGO_PREREQUISITE_MISSING`, exit 78, official download page);
  - registers the MongoDB Windows service and the Store Node SYSTEM task;
  - restricts the data root ACL;
  - writes the backup key and the recovery kit;
  - can be re-run safely;
  - on uninstall, keeps data unless deletion is chosen explicitly.

  The package contains no MongoDB binaries and no `node_modules`.
- Rotating, redacted daily logs (90 days). Support bundle with redaction of tokens, passwords, keys, MongoDB URIs, emails, Egyptian phone numbers and MACs, and a hashed host name.
- CI:
  - **installer** job: artefact check, SHA-256, missing-MongoDB refusal, silent install, health, re-run, support bundle without secrets, uninstall keeping data;
  - **restore drill**: back up on machine A, restore on machine B, content digest, Store Node healthy on the restored data.
- Fixes found by the new tests and the CI installer and drill jobs:
  - restore could garble multi-byte (Arabic) text split across stream chunks;
  - two backups in the same second overwrote each other;
  - the bundled Store Node crashed at start because Vite resolved pino's browser build; dependencies now resolve for Node, and a `--self-test` runs on every build and on the packaged app;
  - re-running setup or uninstalling could not close the SYSTEM Store Node; setup now stops it first, and upgrades stop it without touching the MongoDB service;
  - provisioning now writes `logs/provision.log`, since setup runs silently.
- Advisory QA and security reviews applied:
  - installed mode refuses a data root not owned by SYSTEM or Administrators, then resets ownership and ACLs;
  - setup ignores the user's `CAFE_ERP_*`, `NODE_OPTIONS` and `NODE_PATH`;
  - restore runs from a private copy and drops a half-restored database;
  - manifests are HMAC-signed, and future-dated or unsigned ones are ignored;
  - no host name appears in logs.
- Dev dependency: `electron-builder` 26.18.0 (MIT; approved stack, `03` §13).

### Added — Slice 1.2 (Store Node, MongoDB replica set, migrations, secure IPC) [FND-002, FND-003, FND-005, GLB-001, GLB-003, GLB-006]
- `apps/store-node`: headless Fastify service bound to `127.0.0.1`. It checks a Host allowlist, rejects any browser `Origin`, requires a per-install bearer token (the server stores only its SHA-256), validates with strict Zod and returns the typed error envelope with a correlation ID and no stack traces.
- `GET /api/v1/health`: `ok`, or `maintenance` with `HEALTH_DB_DOWN` / `HEALTH_STARTING`. The node stays up and retries while MongoDB is down; it never crash-loops.
- `npm run provision`: idempotent setup on an **already-installed official MongoDB** (ADR-019). It restricts the data-root ACL, writes a keyfile, starts `mongod` on loopback with auth, initializes `rs0` and creates `cafe_admin`, the least-privilege `cafe_app` (insert-only `audit_log`) and `cafe_migrator`. Missing or too-old MongoDB gives `MONGO_PREREQUISITE_MISSING`, exit 78 and the official download link.
- Forward-only migration runner with checksums. A changed or unknown applied migration blocks startup with `MIGRATION_CHECKSUM_MISMATCH`.
- Migration `202611091200_init` (0001): `schema_migrations`, `settings`, `audit_log` and `sequences`, with strict `$jsonSchema` validators (integers only) and indexes.
- Desktop: `store:get-health` RPC through main (the token never reaches the renderer), a blocking maintenance screen with a support code, and a single-instance lock.
- Tests: unit (server boundary, migration plan, prerequisite detection, config, RPC), integration against a real replica set (provisioning, idempotency, ACL, least privilege, migration from empty, checksum mismatch, transaction kill test, DB down/recovery), E2E (health, maintenance, recovery, token isolation, second instance).
- CI: integration tests on the runner's preinstalled MongoDB 7.0, a provision-twice demo from the build, a check that no MongoDB binaries are tracked, and a secret scan of the Store Node bundle.
- Dependencies (ADR-002 approved stack): `fastify` 5.12.7 (MIT), `mongodb` 7.7.0 (Apache-2.0).

### Changed — CR-001 applying ADR-026 (TD 2026-11-09)
- C-008 resolved: `13-TEST-STRATEGY` §2.3, ADR-004 and ADR-020 now name a replica set started from the installed official MongoDB instead of `mongodb-memory-server`.
- FND-004 (verified backup before migration) moved from Slice 1.2 to Slice 1.3.
- Default MongoDB port is now **27018** (`03-ARCHITECTURE` §11), so Cafe ERP's instance runs beside the official installer's Windows service on 27017.
- Risk R-030 (time-boxed, ADR-026): until Slice 1.3, the logged-in user can read the service credentials in the restricted data root.

### Changed — Principal direction 2026-11-09 (default-driven delivery) [ADR-025]
- Slice 1.1 accepted at `5c6af60` and merged to `main` as `f96b174`; CI and `main-guard` green on the merge commit.
- **Slice 1.2 authorized** (`slice/1.2-store-node-mongo-ipc`); Slice 1.3 not started.
- No further external inputs will arrive. Open inputs are resolved with documented defaults or best fits, recorded once with their residual risk (ADR-025).
- **D-011 final:** generic ESC/POS 80 mm and 58 mm; Epson TM-T20III reference; configurable printer profiles.
- **D-021:** weighing disabled in v1 behind `ScalePort`; per-café enablement only after a tested protocol.
- **D-008 / ADR-023 final:** no tax-authority submission; legal fields reserved; A4 invoice; café-facing disclosure; no accountant Gate 9 condition.
- **ADR-019 option (a) final:** never bundle the MongoDB server; MongoDB Community from the official distribution is a documented prerequisite; no legal-review gate; residual SSPL risk accepted.
- **Slice 1.3 installer:** detect MongoDB and guide the user to the official installer; never redistribute the server.
- Risk register: R-002, R-010, R-018 and R-029 residual risks accepted by the Principal.
- Updated `07-DECISIONS`, `08-RISK-REGISTER`, `15-PROGRESS`, `06-DELIVERY-PLAN`, `16-GATE-0-REPORT`, `10-INTEGRATIONS-AND-DEVICES`, `11-SECURITY-AND-OPERATIONS`, `02-REQUIREMENTS`, `01-CHARTER`, `00-INDEX`, `14-GLOSSARY`, `README`, `CLAUDE.md`, the developer handoff, the playbook and the packaging skill.

### Added — Slice 1.1 (repo, toolchain, CI, app shell) [FND-001, GLB-011]
- npm-workspaces monorepo per `03-ARCHITECTURE` §12 (`apps/desktop`, `packages/contracts`; placeholders for the rest).
- TypeScript 6.0 `strict`, ESLint 10 + typescript-eslint strict type-checked, Prettier, Vitest 5 with v8 coverage, Playwright Electron smoke.
- Hardened Electron 45 shell: context isolation, sandbox, no Node integration, `app://` custom protocol with path-traversal guard, CSP (`connect-src 'none'`), navigation/window-open/webview/permission denial, DevTools off when packaged.
- One typed, allowlisted RPC (`app:get-info`) with strict Zod validation, sender check and typed error envelope.
- `scripts/check-env.mjs` (typed `SETUP_*` codes) and `scripts/scan-secrets.mjs` (zero-dependency secret scan).
- CI on `windows-latest`: format, lint, typecheck, unit + coverage, build, secret scan, `npm audit --audit-level=high`, E2E smoke. Actions pinned by SHA.
- `main-guard` workflow (requires a PR merge commit whose second parent had green CI), an exact-commit merge procedure and a `.githooks/pre-push` hook (enabled by `npm ci`), replacing GitHub branch protection, which is not available on the repository's plan (C-007, accepted by the TD 2026-11-09).

### Added
- `docs/17-AI-DEVELOPMENT-GOVERNANCE.md` — authority hierarchy, agent roster, skill roster, activation policy, TD↔Developer protocol, conflict resolutions.
- `CLAUDE.md` — Lead Developer operating contract.
- `.claude/agents/` — six advisory subagents: UI/UX, Backend, MongoDB, QA, Desktop Platform, Security Reviewer.
- `.claude/skills/` — ten project skills: electron, react-typescript, mongodb-driver, backend-api, pos-system, desktop-ui-ux, automated-testing, secure-application, desktop-packaging, git-workflow.
- ADR-024 — AI development governance and agent hierarchy.
- R-028 — 30-day lease renewal lockout risk.

### Changed
- `mongodb-mongoose-development` rejected in favor of `mongodb-driver-development` (official driver only, per ADR-002).
- Security Reviewer is advisory; gate review remains a fresh session or human.
- Progressive agent activation: no standing multi-agent system before application functionality exists.
- **Gate 0 approved 2026-11-09:** 5.1=A (EGP, 14% VAT inclusive), 5.2=A (single terminal), 5.3=A (manual card), 5.4=C (e-invoicing deferred; later finalized by ADR-023), 5.5=C custom (30-day renewable lease).
- ADR-012 replaced the provisional perpetual license with the Principal's 30-day renewable lease, principal-issued signed unlock, and hashed hardware binding. Expiry is read-only, never a data lock.
- `01-CHARTER`, `06-DELIVERY-PLAN`, `07-DECISIONS`, `08-RISK-REGISTER`, `11-SECURITY`, `15-PROGRESS`, `16-GATE-0-REPORT`, `README` and the developer handoff updated for the Gate 0 decisions.
- Phase 1 authorized; Slice 1.1 accepted and merged, **Slice 1.2 authorized**. No business features until Gate 1.

Application code begins with Slice 1.1.

## [0.1.0] — 2026-11-09 — Phase 0: Direction

### Added
- `README.md` — repository overview, document map, authority order, ground rules.
- `docs/00-INDEX.md` — reading order, document map, authority order, conflict process, lifecycle.
- `docs/01-CHARTER.md` — purpose, users, smallest sellable journey, success metrics, non-goals, profiles, assumptions.
- `docs/02-REQUIREMENTS.md` — ~110 requirements with IDs, acceptance and rejection paths, priorities, phase map.
- `docs/03-ARCHITECTURE.md` — Store Node + desktop client split, trust boundaries, API surface, sale transaction, print routing, deployment, invariants.
- `docs/04-DATA-MODEL.md` — collection catalog, conventions, invariants, transaction boundaries, projections, migrations, retention, fingerprint storage.
- `docs/05-DOMAIN-RULES.md` — money/tax/discount/payment formulas, recipes, FEFO, costing, movements, counts, transfers, waste, purchasing, ledger postings, shifts, worked examples.
- `docs/06-DELIVERY-PLAN.md` — phases, slice backlog, first three slice briefs, gate calendar, release criteria.
- `docs/07-DECISIONS.md` — 23 ADRs and 20 provisional defaults.
- `docs/08-RISK-REGISTER.md` — 27 risks with triggers, owners and resolve-by dates.
- `docs/09-DEVELOPER-PLAYBOOK.md` — builder workflow, non-negotiables, DoD, git/code/data/security/device rules, evidence format, stop rules.
- `docs/10-INTEGRATIONS-AND-DEVICES.md` — device ports, ESC/POS, receipt/kitchen/invoice printing, drawer, scanner, scale, payments, hardware discovery, fingerprint; classification of the supplied `UniversalHardware.js`.
- `docs/11-SECURITY-AND-OPERATIONS.md` — threat model, Electron hardening, DB roles, auth, audit immutability, licensing, privacy, backup/restore, install/upgrade, logging, incident response.
- `docs/12-UI-UX-GUIDELINES.md` — POS layout, keyboard map, states, money display, RTL, accessibility, screen inventory.
- `docs/13-TEST-STRATEGY.md` — test pyramid, invariants, integration/E2E/device/migration/performance/security tests, CI pipeline, evidence format.
- `docs/14-GLOSSARY.md` — shared vocabulary.
- `docs/15-PROGRESS.md` — current state, next actions, open defaults, constraints.
- `docs/16-GATE-0-REPORT.md` — Phase 0 deliverables, deferred scope, five principal decisions, sign-off checklist.
- `docs/templates/` — slice brief, slice report, ADR, blocker, change request, provisional default, handoff.
- `handoff/DEVELOPER-START-MESSAGE.md` — exact message to forward to the builder agent.
- `.github/pull_request_template.md` — PR evidence and checklist.
- `LICENSE`, `.gitignore`, `.gitattributes`.

### Decisions
- Store Node owns domain, writes and MongoDB; the Electron renderer never touches data or devices.
- MongoDB single-node replica set to enable multi-document transactions.
- Integer money/quantity/rates/costs; no floating point.
- Append-only financial and stock history; corrections are reversals; audit hash chain.
- Print jobs via outbox addressed to terminals.
- The supplied `UniversalHardware.js` is classified and **not adopted**; behavior is reimplemented narrowly (ADR-021).

### Open
- Gate 0 awaiting principal sign-off on five decisions (currency/tax, terminals, card payments, e-invoicing, licensing).
- Legal review was required for MongoDB SSPL redistribution before the first paid sale (ADR-019, R-018). **Superseded 2026-11-09** by ADR-019 option (a): never bundle the server; official distribution is a prerequisite; residual risk accepted.
- Printer, scale, card provider, e-invoicing, pilot and code-signing inputs pending.
