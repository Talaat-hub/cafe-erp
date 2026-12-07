# Cafe ERP — Technical Direction & Delivery Repository

**Status:** Gate 0 approved 2026-11-09; Gate 1 approved 2026-11-17; Slices 1.1–2.5 merged on `main`; **Slice 2.6 (PR #19) and Slice 2.7 (PR #20) open and stacked**
**Product owner / principal:** Mahmoud Talaat ([@Talaat-hub](https://github.com/Talaat-hub))
**Technical Director:** AI TD session (author of this repository)
**Builder:** AI developer agent (separate session)
**Repository:** GitHub reports **PUBLIC** (observed 2026-12-07); the earlier private-repo statements in this file and ADR-028 are superseded. Visibility was not changed.

> This repository is the single source of truth for **what** we build, **why**, in what **order**, and **how it will be proven**.
> Gate 0 and Gate 1 are signed. **The current work is stabilizing Slice 2.6 (PR #19) and then Slice 2.7 (PR #20).** Do not restart at Slice 1.2. External inputs are resolved by documented defaults and best fits (ADR-025); licensing 2.8 is blocked on the Anubis product code and Ed25519 public key.

---

## 1. What this product is

**Cafe ERP** is an offline-first desktop system for cafés, coffee shops, bakeries and small restaurants.

It covers:

- point of sale (dine-in, takeaway, delivery, tables, modifiers, split payments);
- menu, variants, modifiers and recipes;
- inventory across multiple stores (dry, chiller, freezer, bar, front), with lots, expiry and FEFO;
- purchasing, goods receipt, supplier invoices and payables;
- cash shifts, drawer counts and Z-reports;
- double-entry finance postings, tax and period close;
- reporting, exports and audit;
- ESC/POS receipt and kitchen printing, A4 invoice printing, cash drawer, scanner and scale.

**Stack:** Electron + TypeScript + React (desktop), Node/Fastify (store service), MongoDB (single-node replica set), Windows 10/11 x64.
**Commercial model (provisional):** sold per store as a licensed desktop product.

---

## 2. Current state

| Item | State |
|---|---|
| Phase 0 documents | Complete in this commit |
| Application code | Slices 1.1–2.5 merged on `main` (`f882105`, PRs #1, #8, #10, #11, #13–#18). Slice 2.6 dashboard/KPIs on `slice/2.6-dashboard` (PR #19, head `36bd876`); Slice 2.7 attendance on `slice/2.7-attendance` (PR #20, head `1e8a2e8`, stacked on #19). Both PRs are open; #20 shows `CONFLICTING` until #19 merges and `main` is merged into it |
| Current work | Stabilize PR #19, then PR #20, per `PROGRESS.md` and `handoff/STATE-AUDIT-2026-12-07.md`. Do not merge either PR without owner authorization |
| AI development governance | `CLAUDE.md`, `AGENTS.md`, `.claude/agents/`, `.claude/skills/`, `docs/17` — configuration and procedure, no application code |
| CI | `.github/workflows/ci.yml` on `windows-latest`: format, lint, typecheck, unit + coverage, build, secret scan, no-MongoDB-binaries check, integration tests on the runner's preinstalled MongoDB, provision-and-serve demo, dependency audit, E2E. **Actions is available again** (dispatch run [47917812359](https://github.com/Talaat-hub/cafe-erp/actions/runs/47917812359) on `main` started). The 2026-11-18 failures were a billing block, not test failures |
| Gate 0 | **Approved 2026-11-09** - see `docs/16-GATE-0-REPORT.md`; Principal direction addendum 2026-11-09 |
| Gate 1 | **Approved 2026-11-17** |
| External inputs | **None blocking current work.** Licensing 2.8 needs the Anubis product code and Ed25519 public key; do not invent or ship a test key. Printers (D-011 final), scale (disabled in v1, D-021), e-invoicing (ADR-023) and MongoDB (ADR-019) are resolved by documented defaults (ADR-025) |

---

## 3. Document map

| # | Document | Purpose | Read at |
|---|---|---|---|
| 00 | [docs/00-INDEX.md](docs/00-INDEX.md) | Reading order, authority, conflict rule, document lifecycle | Always |
| 01 | [docs/01-CHARTER.md](docs/01-CHARTER.md) | Why, for whom, success, non-goals, profile | Gate 0 |
| 02 | [docs/02-REQUIREMENTS.md](docs/02-REQUIREMENTS.md) | Contracted behavior with IDs and acceptance | Every slice |
| 03 | [docs/03-ARCHITECTURE.md](docs/03-ARCHITECTURE.md) | Processes, boundaries, module map, deployment, failure modes | Phase 1, architecture changes |
| 04 | [docs/04-DATA-MODEL.md](docs/04-DATA-MODEL.md) | Collections, keys, invariants, indexes, migrations, retention | Every data slice |
| 05 | [docs/05-DOMAIN-RULES.md](docs/05-DOMAIN-RULES.md) | Money, tax, inventory math, numbering, reversals, periods | Every money/inventory slice |
| 06 | [docs/06-DELIVERY-PLAN.md](docs/06-DELIVERY-PLAN.md) | Phases, gates, slice backlog, estimates, evidence | Every gate |
| 07 | [docs/07-DECISIONS.md](docs/07-DECISIONS.md) | ADR log: decisions, alternatives, reversal cost | Every gate |
| 08 | [docs/08-RISK-REGISTER.md](docs/08-RISK-REGISTER.md) | Risks with triggers, owners and resolve-by dates | Every gate |
| 09 | [docs/09-DEVELOPER-PLAYBOOK.md](docs/09-DEVELOPER-PLAYBOOK.md) | **How the builder must work**: workflow, DoD, stop rules, evidence | Before any code |
| 10 | [docs/10-INTEGRATIONS-AND-DEVICES.md](docs/10-INTEGRATIONS-AND-DEVICES.md) | Printer, invoice, drawer, scanner, scale, payment, universal code | Phase 6 |
| 11 | [docs/11-SECURITY-AND-OPERATIONS.md](docs/11-SECURITY-AND-OPERATIONS.md) | Threat model, hardening, backup/restore, install/upgrade, licensing | Phase 1 and every gate |
| 12 | [docs/12-UI-UX-GUIDELINES.md](docs/12-UI-UX-GUIDELINES.md) | POS speed, states, RTL/Arabic, accessibility, screen inventory | Every UI slice |
| 13 | [docs/13-TEST-STRATEGY.md](docs/13-TEST-STRATEGY.md) | Test pyramid, invariants, fakes, CI, performance | Every slice |
| 14 | [docs/14-GLOSSARY.md](docs/14-GLOSSARY.md) | Shared vocabulary | Always |
| 15 | [docs/15-PROGRESS.md](docs/15-PROGRESS.md) | Where work stands, exact commit, next actions | Every session start |
| 16 | [docs/16-GATE-0-REPORT.md](docs/16-GATE-0-REPORT.md) | Phase 0 gate report and sign-off checklist | Gate 0 |
| 17 | [docs/17-AI-DEVELOPMENT-GOVERNANCE.md](docs/17-AI-DEVELOPMENT-GOVERNANCE.md) | Authority hierarchy, agents, skills, TD↔Developer protocol | Gate 0, every session |
| — | [handoff/DEVELOPER-START-MESSAGE.md](handoff/DEVELOPER-START-MESSAGE.md) | Exact message to forward to the builder agent | Handoff |
| — | [docs/templates/](docs/templates/) | Slice brief, report, ADR, blocker, handoff, change request | Every slice |

---

## 4. Authority order

When documents disagree, the higher item governs **until the conflict is formally resolved**:

1. `01-CHARTER.md`
2. `02-REQUIREMENTS.md`
3. Accepted ADRs in `07-DECISIONS.md`
4. `03-ARCHITECTURE.md`
5. `04-DATA-MODEL.md`
6. `05-DOMAIN-RULES.md`
7. `06-DELIVERY-PLAN.md`
8. Everything else

**Do not resolve a conflict by reading order.** Stop, raise a numbered conflict (`C-###`), name the governing reference, set a deadline. See `docs/00-INDEX.md` §5.

---

## 5. Start here

| You are | Do this |
|---|---|
| **Principal** | Read root `PROGRESS.md` for the current state; authorize merges when the exact head is green. Gate 0 and Gate 1 are already signed. |
| **Builder agent** | Read root `PROGRESS.md` first, then `AGENTS.md` (OpenCode) or `CLAUDE.md` (Claude Code), `docs/09-DEVELOPER-PLAYBOOK.md`, `handoff/STATE-AUDIT-2026-12-07.md`, and `docs/17-AI-DEVELOPMENT-GOVERNANCE.md`. Continue with Slice 2.6 (PR #19) and Slice 2.7 (PR #20). Do not restart at Slice 1.2. |
| **Reviewer** | Read `docs/00-INDEX.md`, `docs/09-DEVELOPER-PLAYBOOK.md`, `docs/13-TEST-STRATEGY.md`, then the slice report and diff. |
| **Future TD session** | Read root `PROGRESS.md` first, verify the tree against it, then continue. `docs/15-PROGRESS.md` is the formal log. |

---

## 6. Conventions

| Kind | Format | Example |
|---|---|---|
| Requirement | `AREA-NNN` | `POS-008` |
| Decision | `ADR-NNN` | `ADR-004` |
| Risk | `R-NNN` | `R-001` |
| Conflict | `C-NNN` | `C-001` |
| Slice | `<phase>.<n>` | `2.3` |
| Money | integer minor units, suffix `Minor` | `grandTotalMinor` |
| Quantity | integer thousandths, suffix `Milli` | `qtyMilli` |
| Rate | integer basis points, suffix `Bp` | `taxRateBp` = 1400 for 14% |
| Unit cost | integer micro-minor per base unit, suffix `Micro` | `avgCostMicro` |
| IDs | ULID strings | `01J...` |
| Dates | ISO-8601; timestamps stored UTC | `2026-11-09T14:03:00.000Z` |
| Business date | `YYYY-MM-DD` in store timezone | `2026-11-09` |

---

## 7. Ground rules (short version)

1. One slice at a time, one gate at a time, written acceptance.
2. No scope change without a written change request.
3. No new dependency, database, framework, auth, crypto, paid service or hosting model without an ADR.
4. "Done" means a repeatable command or a green CI run on the **exact commit** being accepted.
5. Money never uses floating point. History is append-only. Corrections are reversals.
6. The renderer never touches MongoDB or the filesystem directly.
7. Device and file input is untrusted; validate it, adapt it, fake it in tests.
8. Cut scope, not quality.
9. When in doubt: stop, cite the document, state options, ask.

Full rules: `docs/09-DEVELOPER-PLAYBOOK.md`.

---

## 8. Development

**Prerequisites:** Windows 10/11 x64, Node **24.x** (see `.nvmrc`), Git. Electron is installed by `npm ci`. Slice 1.2 and later also require **MongoDB Community installed from MongoDB's official distribution**; the server is never bundled or redistributed (ADR-019).

```bash
npm ci                 # install from the lockfile (preinstall rejects a non-24 Node with SETUP_NODE_VERSION_UNSUPPORTED)
npm run build          # setup check, then build the Store Node and the desktop app
npm test               # unit tests (Vitest, no database needed)
npm run dev            # build and launch the desktop app
```

| Command | What it proves |
|---|---|
| `npm run check:env` | Node 24.x and the pinned Electron are present; typed `SETUP_*` codes otherwise |
| `npm run format:check` | Prettier formatting |
| `npm run lint` | ESLint (typescript-eslint strict, type-checked), zero warnings; renderer may not import Node/Electron |
| `npm run typecheck` | `tsc` strict for Node-side code and, separately, for the renderer with no Node types |
| `npm run test:coverage` | Unit tests with a v8 coverage report in `coverage/` |
| `npm run test:integration` | Store Node against a real replica set started from the **installed** MongoDB: provisioning, migration 0001, transaction kill test, DB down/recovery, least-privilege users, backup/restore, backup before migration. Fails with `MONGO_PREREQUISITE_MISSING` if MongoDB is not installed (never skipped) |
| `npm run test:e2e` | Playwright launches the built Electron app: security boundary, health, maintenance screen, single instance |
| `npm run scan:secrets -- apps/desktop/dist apps/store-node/dist` | Secret scan of tracked files and the built bundles |
| `npm run dist` | Builds the Windows installer `apps/desktop/release/CafeERP-Setup-<version>.exe` (Slice 1.3) |
| `npm run backup` / `npm run backup -- --verify <file>.manifest.json` | Takes a verified, encrypted backup now / checks an existing backup without a database |
| `npm run restore -- --manifest <file>.manifest.json --recovery-kit <kit>.json` | Restores a backup into an empty store (Store Node stopped) |
| `npm run recovery-kit -- --recovery-kit <kit>.json` | Shows the owner recovery code sealed in a kit (asks for the recovery passphrase) |
| `npm run support-bundle -- --out <folder>` | Writes a redacted support bundle (no secrets, no PII, no database) |
| `npm audit --audit-level=high` | No high/critical advisories |

### Layout

`docs/03-ARCHITECTURE.md` §12. Slice 1.1 delivered `apps/desktop` and `packages/contracts`; Slice 1.2 adds `apps/store-node`. The remaining folders (`packages/{ui,format,testing}`, `resources/*`) are placeholders for later slices.

| Path | Role |
|---|---|
| `apps/desktop/src/main` | Electron main: window, `app://` protocol, CSP, navigation/permission guards, single-instance lock, RPC dispatch, Store Node client (holds the service token) |
| `apps/desktop/src/preload` | Exposes `window.cafe.getAppInfo()` and `window.cafe.getStoreHealth()` only. No `ipcRenderer`, no generic invoke |
| `apps/desktop/src/renderer` | React shell: version, Store Node health, blocking maintenance screen with support code |
| `apps/store-node/src` | Store Node: `api/` (Fastify, auth, error envelope), `application/` (typed errors), `infrastructure/` (config, MongoDB detection, provisioning, migrations), `runtime.ts`, CLIs `store-node.ts` and `provision.ts` |
| `packages/contracts` | RPC allowlist, Store Node HTTP contract, Zod schemas, typed error codes |
| `scripts/` | `check-env.mjs`, `scan-secrets.mjs` |

### Running the Store Node locally (Slice 1.2)

1. Install **MongoDB Community Server 7.0 or later** from MongoDB's official page, <https://www.mongodb.com/try/download/community>. Cafe ERP never downloads, bundles or installs it (ADR-019). Without it, both commands below stop once with `MONGO_PREREQUISITE_MISSING` (exit code 78) and that link.
2. `npm run build`
3. `npm run provision` sets up `%ProgramData%\CafeERP` (or `CAFE_ERP_DATA_DIR`). It restricts the folder to you, SYSTEM and Administrators; starts the installed `mongod` on `127.0.0.1:27018` with its own data folder, keyfile and auth; initializes replica set `rs0`; creates `cafe_admin`, the least-privilege `cafe_app` and `cafe_migrator`; creates the backup key and its passphrase-encrypted recovery kit (it asks for the recovery passphrase without echo, or reads `CAFE_ERP_RECOVERY_PASSPHRASE`); and writes `config/store-node.json` (database credentials, token hash) and `config/client.json` (service token for the desktop). Re-running is safe. Port 27018 keeps Cafe ERP's instance apart from the MongoDB Windows service that the official installer runs on 27017; that service is left untouched (CR-001). Use `--mongo-port` / `--store-node-port` if a default port is taken.
4. `npm run store-node` runs migrations, then serves `GET http://127.0.0.1:4780/api/v1/health` (bearer token required).
5. `npm run dev` shows **Store service: OK**. Stop `mongod` (`Stop-Process -Name mongod`) and the app shows the blocking maintenance screen with `HEALTH_DB_DOWN`. Run `npm run provision` again to restart it; the app recovers without a restart.

### Installing on a café computer (Slice 1.3)

1. Install **MongoDB Community Server 7.0+** from <https://www.mongodb.com/try/download/community>. Setup checks for it first. If it is missing or too old, setup stops with `MONGO_PREREQUISITE_MISSING`, offers to open that page, and installs nothing (silent mode: exit code 78). Cafe ERP never downloads, bundles or installs MongoDB (ADR-019).
2. Run `CafeERP-Setup-<version>.exe` as an administrator. Check it against the published `.sha256` first: there is no code-signing certificate yet (R-008). On a first install, setup asks for a **recovery passphrase** (at least 12 characters). It encrypts the recovery kit and is not stored on the computer: write it down and keep it apart from the kit. Silent install: set `CAFE_ERP_RECOVERY_PASSPHRASE`, then run `CafeERP-Setup-<version>.exe /S`; setup clears the variable from its own environment after use.
3. Setup provisions `%ProgramData%\CafeERP`, accessible only to SYSTEM and Administrators except `config\client.json`, which desktop users may read. It also registers:
   - the **Cafe ERP MongoDB** Windows service, on loopback port 27018 with auth and replica set `rs0`;
   - the **`\CafeERP\StoreNode`** task, run as SYSTEM at boot, serving `127.0.0.1:4780`.

   It then creates the backup key and a **recovery kit**: `config\RECOVERY-KIT-store-this-off-the-machine.json`. The kit holds the backup key only encrypted under the recovery passphrase (Argon2id + AES-256-GCM). **Copy the kit to a USB drive, keep it away from the computer, then delete it there.** Without the kit **and** the passphrase, backups cannot be restored on another computer.
4. Backups: the Store Node takes an encrypted, verified backup at start and whenever the last one is over 24 hours old, into `%ProgramData%\CafeERP\backups` (configurable in `store-node.json`). It keeps 30 daily and 12 monthly backups. If a backup fails, a warning appears on every screen while sales continue. If the data drive has less than 1 GB free, the app stops with `DISK_LOW` to protect data.
5. Restore on another computer: install as above, copy in the backup (`.cebak` + `.manifest.json`) and the recovery kit, then stop the task with `schtasks /End /TN \CafeERP\StoreNode`. Next, as an administrator, run `set ELECTRON_RUN_AS_NODE=1` and `"C:\Program Files\Cafe ERP\Cafe ERP.exe" "C:\Program Files\Cafe ERP\resources\store-node\restore.cjs" --manifest <file> --recovery-kit <kit>`. It asks for the recovery passphrase; a wrong one stops with `RECOVERY_PASSPHRASE_WRONG` and changes nothing. Then `schtasks /Run /TN \CafeERP\StoreNode`.
6. Uninstall from *Apps & features*. Services and the task are removed. **Data is kept** unless you answer *Yes* to deleting it (silent: add `/PURGE`).

**Signing in (Slice 1.4).** On first start the app asks for the **owner account** (username, name, password) and the **recovery passphrase** chosen during installation. It then shows the **owner recovery code** once: write it down. The code is also sealed, under that passphrase, in the recovery kit, which must still be on the computer at this step; copy the kit off the computer afterwards. A store has exactly one owner. Ownership moves only by transfer (`POST /api/v1/owner/transfer`). If the owner password is lost, use **Owner lost the password?** on the sign-in screen with the recovery code. If the written code is lost too, `npm run recovery-kit` reads it from the kit, given the passphrase. Only the owner can reset another manager's password or PIN (CR-004). The owner, or a manager, adds staff through the Store Node API; the user-management screens arrive in Phase 8. Staff sign in with a password, or with a PIN if they can sell. After 5 wrong attempts an account is locked for 15 minutes. While locked, the app gives the same "wrong username or password, or the account is locked" answer, so the lock cannot be used to test guesses. Closing the app signs the user out. Roles and permissions follow the matrix in `docs/03-ARCHITECTURE.md` §9; decisions are in `docs/change-requests/CR-003-slice-1.4-auth-decisions.md`.

Re-running setup is safe: it keeps data, users, passwords, the service token and the backup key. Design decisions and their reasons are in `docs/change-requests/CR-002-slice-1.3-operations-decisions.md`.

### Protecting `main` without GitHub branch protection

GitHub enforces no branch protection or rulesets on this repository today (the 2026-11-09 record assumed a private repo on a free personal account returning HTTP 403; the repository is now observed PUBLIC, but no protection is configured). This remains the working posture: local pre-push hook + exact-commit merge procedure + `main-guard`. The TD accepted it on 2026-11-09 in place of the Slice 1.1 brief's "checked by branch protection" (conflict C-007, `docs/00-INDEX.md` §5). Re-verify if protection becomes available.

**Rules (everyone, including the owner):**

1. `main` changes only by merging a pull request. Nobody pushes to `main` directly.
2. A PR merges only when **`verify (windows-latest)`** is green on its exact head commit, and that commit is the one named in the slice report.
3. `main` changes only by **merge commit** (no squash or rebase merges), so the commit CI verified is in `main`'s history.
4. No force-push and no deletion of `main`. No force-push on any shared branch (`09-DEVELOPER-PLAYBOOK` §7).
5. `git push --no-verify` is **forbidden** (TD, 2026-11-09).

**How they are enforced:**

| Control | Type | What it does |
|---|---|---|
| `.githooks/pre-push` (enabled automatically by `npm ci` through the `prepare` script, which sets `core.hooksPath`) | Prevent (local) | Refuses any push to `main` (`PUSH_TO_MAIN_BLOCKED`), deleting `main`, and any force-push that would drop commits (`FORCE_PUSH_BLOCKED`) |
| Merge procedure (below) | Prevent | `--match-head-commit` makes GitHub refuse the merge if the PR head is not the exact commit CI verified |
| `.github/workflows/main-guard.yml` | Detect | On every push to `main` (and on manual dispatch): fails on a force-push (`MAIN_FORCE_PUSHED`), on a commit that is not a two-parent merge commit (`MAIN_NOT_MERGE_COMMIT`), on a merge commit not created by merging a PR (`MAIN_DIRECT_PUSH`), or when the merge commit's second parent, the exact merged head, has no green `verify (windows-latest)` (`MAIN_MERGED_WITHOUT_GREEN_CI`). A failure turns `main` red and emails the owner |
| `.github/workflows/ci.yml` | Detect | Re-runs the full gate on every push, including the merge commit on `main` |
| Review of each slice by the TD / a fresh session | Prevent | No merge without written acceptance (`09-DEVELOPER-PLAYBOOK` §5) |

**Merge procedure** (`<N>` = PR number, `<SHA>` = full head SHA from the slice report):

```bash
# If CI is unavailable under ADR-028, first run the documented local gate on the exact commit:
npm run gate
gh pr checks <N> --watch --fail-fast
gh pr merge <N> --merge --match-head-commit <SHA>
```

If Actions is available, prefer a green `verify (windows-latest)` run on the exact head. If ADR-028's
local gate is used because CI is down, post the commit SHA and the full gate result on the PR first.

Always `--merge` (never `--squash` or `--rebase`): `main-guard` checks the merge commit's second parent, so other merge styles fail it.

**If `main-guard` fails:** stop all merges, tell the TD, and fix forward with a revert PR. Never force-push `main` to undo it.

**Limits (accepted, not hidden):** the pre-push hook only protects clones where `npm ci` has run, and `git push --no-verify` skips it (forbidden; `main-guard` still catches the result after the fact). Nothing on GitHub's side *prevents* a direct or force push to `main`. Someone with write access can also disable or delete the guard workflow, which would show up in `main`'s history. GitHub Actions minutes are capped on this plan (2,000/month; Windows minutes count double).

## 9. License

Proprietary and confidential. All rights reserved. See [LICENSE](LICENSE).
