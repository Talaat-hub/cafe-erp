# 06 — Delivery Plan

**Status:** Approved; Gate 0 signed 2026-11-09; Phase 1 authorized; Slice 1.1 accepted and merged; Slice 1.2 authorized
**Owner:** Technical Director
**Last review:** 2026-11-09

---

## 1. Planning assumptions

| Assumption | Value | If false |
|---|---|---|
| Builder capacity | 1 senior full-stack AI agent + TD review | Calendar compresses/expands proportionally |
| Principal availability | Gate reviews within 2 business days | Gates slip; work continues only on independent slices |
| Reference machine | Windows 11, 4-core, 8 GB RAM, SSD | Performance targets re-baselined |
| Pilot access | 1–2 cafés available for Phase 10 | Release blocked; no real-world proof |
| Estimates | In slices (S ≤ 2 days, M ≤ 4 days, L ≤ 7 days of builder effort) | Escalate if a phase exceeds estimate by > 25% |
| External inputs | None will arrive (ADR-025). Open inputs are resolved with a documented default or best fit; the decision and residual risk are recorded once | A later input replaces a default by change request; a one-way-door change still needs a new ADR |

The calendar below is **illustrative**, anchored to the Gate 0 sign-off on 2026-11-09. It is not a commitment until the principal confirms capacity and the pilot.

---

## 2. Phase shape

| Phase | Delivers | Gate evidence |
|---|---|---|
| 0 | Charter, requirements, architecture, data model, domain rules, plan, decisions, risks, progress | Principal signs scope, non-goals, defaults; authorizes Phase 1 |
| 1 | Walking skeleton: install, launch, secure IPC, Store Node, Mongo replica set, migrations, CI, backup/restore, installer | Clean-machine install; failing-then-passing pipeline; restore drill; security checklist |
| 2 | First complete business journey | Demo, tests, migration proof, reconciliation |
| 3 | Menu, recipes, inventory deduction | Slice report, exact-commit CI, reconciliation, stock card |
| 4 | Inventory depth and purchasing | Counts, transfers, waste, GRN, valuation; reconciliation |
| 5 | Cash, voids/refunds, period close | Z-report ties, refund reversal, closed-period rejection |
| 6 | Printing, devices, hardware discovery | Golden byte fixtures, fake devices, binding persistence, fingerprint tests |
| 7 | Finance and reporting | Trial balance, tax, COGS, reports tie to ledger |
| 8 | Customers, users/roles, approvals | Role matrix, loyalty/credit ledgers, approval audit |
| 9 | Commercialization: licensing, updates, multi-terminal spike | License states, update/rollback, spike decision |
| 10 | Release readiness and pilot | Restore drill, security review, pilot log, manuals, sign-off |

Every phase ends with a **gate report** (`templates/SLICE-REPORT.md` or a phase report) and a written decision. Silence is rejection.

---

## 3. Slice backlog

Status values: `Done`, `Next`, `Planned`, `Blocked`, `Deferred`.

### Phase 0 — Direction

| Slice | Name | Requirements | Depends | Size | Status |
|---|---|---|---|---|---|
| 0.1 | Project pack and Gate 0 | all | — | L | **Done** |
| 0.2 | Universal hardware code classification | DEV-007..013 | 0.1 | S | **Done** |
| 0.3 | AI development governance | — | 0.1 | S | **Done** |

### Phase 1 — Walking skeleton

| Slice | Name | Requirements | Depends | Size | Status |
|---|---|---|---|---|---|
| 1.1 | Repo, toolchain, CI, app shell | FND-001, GLB-011 | 0.1 | M | **Done** (PR #1, `f96b174`) |
| 1.2 | Store Node + Mongo replica set + migrations + secure IPC | FND-002..005, GLB-001/003/006 | 1.1 | L | **Next** (authorized) |
| 1.3 | Backup, restore drill, installer, support bundle | FND-006, OPS-001/003/004/005/007 | 1.2 | L | Planned |
| 1.4 | Users, roles, login, session, audit chain | USR-001..003, AUD-001/002, GLB-007/009 | 1.2 | M | Planned |

### Phase 2 — First complete journey

| Slice | Name | Requirements | Depends | Size | Status |
|---|---|---|---|---|---|
| 2.1 | Catalog: categories, products, variants, modifiers, tax | MEN-001/002/008 | 1.4 | M | Planned |
| 2.2 | POS order → cash payment → sale → receipt job → daily report | POS-001/002/003/008/009/015, RPT-002 | 2.1 | L | Planned |
| 2.3 | Shift open/close minimal + Z-report | CSH-001/004 | 2.2 | M | Planned |
| 2.4 | Audit coverage and reconciliation gate | AUD-002, GLB-002/005 | 2.2 | S | Planned |

### Phase 3 — Menu, recipes, inventory deduction

| Slice | Name | Requirements | Depends | Size | Status |
|---|---|---|---|---|---|
| 3.1 | Items, units, stores, lots | INV-001/002/003 | 2.4 | M | Planned |
| 3.2 | Recipes, modifier effects, auto-deduction, moving average | MEN-003/004, INV-004/005/012 | 3.1 | L | Planned |
| 3.3 | Stock card, negative stock policy, low stock | INV-010/013/014 | 3.2 | M | Planned |

### Phase 4 — Inventory depth and purchasing

| Slice | Name | Requirements | Depends | Size | Status |
|---|---|---|---|---|---|
| 4.1 | Suppliers, purchase orders, goods receipt, payables | PUR-001/002/003/007 | 3.3 | L | Planned |
| 4.2 | Counts, transfers, waste, adjustments, approvals | INV-006/007/008/009 | 3.3 | L | Planned |
| 4.3 | Expiry alerts, valuation, consumption reports, supplier invoice match | INV-011, PUR-004/005/006, RPT-005 | 4.1, 4.2 | M | Planned |

### Phase 5 — Cash, voids/refunds, period close

| Slice | Name | Requirements | Depends | Size | Status |
|---|---|---|---|---|---|
| 5.1 | Cash movements, X/Z reports, drawer, variance | CSH-002/003/005/006 | 2.3 | M | Planned |
| 5.2 | Void and refund with approval and reversal | POS-010/011, FIN-009 | 5.1 | L | Planned |
| 5.3 | Business day, periods, close/lock, reopen | FIN-007, GLB-016 | 5.2 | M | Planned |

### Phase 6 — Printing, devices, hardware discovery

| Slice | Name | Requirements | Depends | Size | Status |
|---|---|---|---|---|---|
| 6.1 | ESC/POS encoder, receipt 58/80, Arabic, drawer | PRN-001/006, DEV-001 | 5.1 | L | Planned |
| 6.2 | Kitchen tickets, routing, A4 invoice, numbering | PRN-002/003 | 6.1 | L | Planned |
| 6.3 | Print outbox, retry, reprint, printer config/test | PRN-004/005, DEV-004 | 6.2 | M | Planned |
| 6.4 | Hardware discovery, stable keys, explicit binding, fingerprint | DEV-007..013, LIC-005 (partial) | 6.3 | L | Planned |

**Device defaults (final, ADR-025):** printer baseline is generic ESC/POS 80 mm and 58 mm with the Epson TM-T20III as reference and configurable profiles bound at setup (D-011). Weighing is disabled in v1 behind `ScalePort` (D-021); it is enabled per café only after a protocol is chosen and tested on real hardware.

### Phase 7 — Finance and reporting

| Slice | Name | Requirements | Depends | Size | Status |
|---|---|---|---|---|---|
| 7.1 | Chart of accounts, auto postings, trial balance, tax | FIN-001/002/004/006 | 5.3, 6.3 | L | Planned |
| 7.2 | P&L, receivables/payables, exports | FIN-003/005/008/010 | 7.1 | M | Planned |
| 7.3 | Dashboard, sales/product/hour reports, COGS/margin | RPT-001/003/006/009 | 7.1 | L | Planned |

### Phase 8 — Customers, users, approvals

| Slice | Name | Requirements | Depends | Size | Status |
|---|---|---|---|---|---|
| 8.1 | Customers, loyalty, credit | POS-013, INV (credit), RPT | 7.1 | M | Planned |
| 8.2 | Role matrix, supervisor approvals, session lock, time clock | USR-004..007, AUD-002 | 1.4 | M | Planned |
| 8.3 | Tips, service charge, delivery, table operations | POS-007/014/017/018 | 2.2 | M | Planned |

### Phase 9 — Commercialization

| Slice | Name | Requirements | Depends | Size | Status |
|---|---|---|---|---|---|
| 9.1 | Licensing: signed license, activation, grace, read-only, transfer | LIC-001..008 | 6.4 | L | Planned |
| 9.2 | Auto-update, code signing, rollback | OPS-002, FND-007 | 1.3 | M | Planned |
| 9.3 | Multi-terminal LAN spike (Proposed) | ADR-014 | 6.4, 9.1 | L | Planned |
| 9.4 | Cloud backup spike (Proposed) | ADR-015 | 1.3 | M | Planned |

### Phase 10 — Release readiness

| Slice | Name | Requirements | Depends | Size | Status |
|---|---|---|---|---|---|
| 10.1 | Full data export/import, retention, deletion | OPS-006, GLB-014/016 | 7.x | M | Planned |
| 10.2 | Manuals, training data, support runbook | OPS-005 | 9.x | M | Planned |
| 10.3 | Pilot at 1–2 cafés, defect triage | all M | 10.2 | L | Planned |
| 10.4 | Release gate: security, performance, restore, sign-off | all | 10.3 | L | Planned |

---

## 4. First three slices (detailed briefs)

### 4.1 Slice 1.1 — Repo, toolchain, CI, app shell

**Status:** Done — accepted at `5c6af60`, merged to `main` as `f96b174`; CI and `main-guard` green.

```markdown
Slice: 1.1 — Repo, toolchain, CI, app shell
Requirement: FND-001, GLB-011
Why now: establishes the evidence pipeline before any business code
Seam: build + process boundary
Invariants:
  - The renderer has no Node access (checked by build + security test).
  - CI is green on the exact commit (checked by the exact-commit merge procedure and `main-guard`; branch protection unavailable, C-007).
Rejection paths:
  - Missing Node/Electron version → setup check fails with a typed message.
  - Secret in source → secret scan fails the build.
Data impact: none
Out of scope: business logic, MongoDB, printing, licensing
Demo:
  1. Fresh clone → npm ci → npm run build → npm test → npm run dev.
  2. App launches to a placeholder shell showing version and health placeholder.
  3. CI runs lint, typecheck, unit tests, build on windows-latest.
Done:
  - Monorepo layout from 03-ARCHITECTURE.md §12.
  - TypeScript strict, ESLint, Prettier, Vitest.
  - Electron security baseline from 03-ARCHITECTURE.md §14.
  - Preload exposes a single typed, allowlisted RPC stub; no generic invoke.
  - CI workflow committed; main-protection controls documented and enabled (README §8; C-007).
  - README and progress record updated.
Gate: 1
```

### 4.2 Slice 1.2 — Store Node, Mongo replica set, migrations, secure IPC

**Status:** Authorized by the TD on 2026-11-09. Branch: `slice/1.2-store-node-mongo-ipc` from `main`.

```markdown
Slice: 1.2 — Store Node + Mongo replica set + migrations + secure IPC
Requirement: FND-002/003/005, GLB-001/003/006 (FND-004 moves to Slice 1.3)
Why now: proves the hard parts (transactions, process boundary, health)
Seam: persistence + boundary
Prerequisite (ADR-019):
  - Use an already-installed MongoDB Community server from MongoDB's official distribution.
  - Never vendor, download, embed or commit MongoDB server binaries.
  - The provisioning script initializes rs0 and the app user; it does not install MongoDB.
  - Cafe ERP's instance binds loopback on port 27018 (D-022). Port 27017 belongs to any customer-installed service; do not stop or adopt a foreign listener.
  - If MongoDB is absent or unreachable, fail with a typed error and a setup message.
    Slice 1.3 adds installer detection and guidance to the official installer.
Credential custody (interim):
  - `provision.json` and the migration credential file are owner-only ACL files readable by the interactive user (R-030).
  - Slice 1.3 replaces this with a dedicated service account and moves provisioning secrets to the recovery kit.
Invariants:
  - The renderer never connects to MongoDB.
  - A multi-document write is atomic (transaction smoke test).
  - Unknown IPC fields are rejected.
  - The Store Node binds loopback only and authenticates the desktop client.
Rejection paths:
  - DB down → typed HEALTH_DB_DOWN, blocking screen.
  - MongoDB not installed → typed MONGO_PREREQUISITE_MISSING with official-installer guidance; no crash loop.
  - Migration checksum mismatch → typed MIGRATION_CHECKSUM_MISMATCH, no startup.
  - Invalid IPC payload → typed VALIDATION_ERROR with field details.
Data impact:
  - Migration 0001 creates schema_migrations, settings, audit_log, sequences.
  - Tested from empty. No backup is taken in 1.2 because the database is empty; FND-004 is delivered in Slice 1.3.
Demo:
  1. On a machine with official MongoDB Community installed, the provision script creates the single-node replica set rs0 and the app user.
  2. Start Store Node → health is green.
  3. App launches → health green.
  4. Transaction smoke test: insert two docs, kill between, restart, assert none.
  5. Stop MongoDB → app shows maintenance screen; restart → recovers.
  6. Remove MongoDB from a test machine → typed MONGO_PREREQUISITE_MISSING and a clear prerequisite message (no bundled server, no silent install).
Done: DoD + security checklist + migration test + health test + prerequisite-rejection test.
Out of scope: installer packaging (Slice 1.3), business features, printing, licensing, auth, devices.
Gate: 1
```

### 4.3 Slice 1.3 — Backup, restore drill, installer, support bundle

**Status:** Planned. Authorized only after the TD accepts Slice 1.2.

```markdown
Slice: 1.3 — Backup, restore drill, installer, support bundle
Requirement: FND-004, FND-006, OPS-001/003/004/005/007
Why now: a product that cannot be restored is not a product
Seam: operations + file boundary
MongoDB prerequisite (ADR-019):
  - The installer and every artefact never contain, embed or redistribute MongoDB server binaries.
  - Setup detects an existing official MongoDB Community installation and verifies a supported version.
  - If MongoDB is missing or too old, setup stops with a typed MONGO_PREREQUISITE_MISSING,
    explains the prerequisite, and opens/prints the official MongoDB download instructions.
  - The customer installs MongoDB from MongoDB's official distribution; setup then resumes.
  - Detection and guidance must not download or install the server on the customer's behalf.
  - Cafe ERP provisions and owns its instance on loopback port 27018 (D-022); 27017 is left to any customer-installed service.
Credential custody (closes R-030):
  - Introduce a dedicated Windows service account for the Store Node.
  - Move provisioning secrets to the recovery kit; the desktop user keeps only `client.json`.
Invariants:
  - A verified backup is taken before any migration on a non-empty database (FND-004).
  - Backups are encrypted; wrong key fails.
  - Restore is performed on a different machine before being trusted.
  - Support bundle contains no secrets or raw PII.
  - No MongoDB server binary is present in the installer artefact (verified by file-list inspection).
  - The desktop user cannot read provisioning or migration credentials.
Rejection paths:
  - Destination unavailable → typed BACKUP_DESTINATION_UNAVAILABLE; sales continue.
  - Wrong encryption key → typed BACKUP_KEY_INVALID.
  - Disk below threshold → typed DISK_LOW with safe-stop.
  - MongoDB missing/too old → typed MONGO_PREREQUISITE_MISSING with official-installer guidance; no silent install.
Data impact: FND-004 — a verified backup precedes any migration on a non-empty database; otherwise operational.
Demo:
  1. Install on a clean VM that has the official MongoDB Community distribution installed.
  2. On a second clean VM without MongoDB, run setup: it detects the absence, explains the prerequisite,
     opens/prints the official download instructions, and exits without installing MongoDB.
  3. After the customer installs the official distribution, setup resumes and initializes rs0 on port 27018.
  4. Seed data, take backup, restore on a different VM, verify counts and checksums.
  5. Run a forward migration on the seeded database; verify the pre-migration backup exists and restores.
  6. Produce support bundle; inspect redaction.
  7. Uninstall; data removal is explicit.
Done: DoD + timed restore evidence + pre-migration backup evidence (FND-004) + installer test + prerequisite detection test (present/missing/too old) + no-MongoDB-binary artefact check + service-account credential test + redaction test.
Gate: 1
```

---

## 5. Gate calendar (illustrative)

| Gate | Content | Target date | Evidence |
|---|---|---|---|
| 0 | Direction sign-off | 2026-11-09 | **Approved** — 5.1=A, 5.2=A, 5.3=A, 5.4=C, 5.5=C custom |
| 1 | Walking skeleton | 2026-12-04 | Install, CI, restore, security checklist |
| 2 | First complete journey | 2026-12-25 | Demo + tests + reconciliation |
| 3 | Inventory deduction | 2027-01-22 | Stock card + FEFO + COGS |
| 4 | Inventory depth + purchasing | 2027-02-19 | Counts, transfers, GRN, valuation |
| 5 | Cash + refunds + periods | 2027-03-12 | Z-report + reversal + lock |
| 6 | Printing + devices + discovery | 2027-04-09 | Golden bytes + fingerprint tests |
| 7 | Finance + reporting | 2027-05-07 | Trial balance + tax + COGS |
| 8 | Customers + roles + approvals | 2027-05-28 | Role matrix + ledgers |
| 9 | Licensing + updates + spikes | 2027-07-02 | License states + rollback + decision |
| 10 | Release + pilot | 2027-08-13 | Pilot log + restore + security + sign-off |

If a phase exceeds its estimate by more than 25%, the TD escalates **before** more building. Sunk cost is not authority.

---

## 6. Definition of Done (project level)

A slice is done when:

- behavior matches the cited requirements, including rejections;
- unit, integration and relevant E2E tests pass;
- authorization and store scoping are enforced where data lives;
- state changes are atomic and required history is append-only;
- boundary inputs are validated and errors are typed;
- loading, empty, error and permission states exist;
- migrations are tested from empty and previous release (if data changed);
- docs, changelog and progress record are updated;
- lint, typecheck, tests and build pass for every shipped configuration;
- no new critical/high security finding;
- a reviewer can reproduce the demo from the report alone.

Full builder checklist: `09-DEVELOPER-PLAYBOOK.md` §6.

---

## 7. Change control

Any new scope, dependency, architecture change, data migration or paid service requires:

```markdown
Change: <what>
Why now: <value or risk retired>
Cost: <slices, calendar, money>
Risk: <new risks>
Displaces: <what is deferred>
If deferred: <consequence>
Recommendation: accept / defer to <date> / reject
```

The principal accepts, defers with a date, or rejects with a reason. The decision is recorded in `07-DECISIONS.md` or `15-PROGRESS.md`.

---

## 8. Release criteria (v1)

All must be true:

1. Every `M` requirement is delivered or explicitly deferred with principal sign-off.
2. The smallest sellable journey works end-to-end on a clean machine.
3. Pilot runs for 2 consecutive weeks at 1–2 cafés with no data loss.
4. Restore drill completed on a different machine, timed, with reconciliation.
5. Ledger and stock reconciliation at zero difference.
6. No open critical/high security findings.
7. Performance targets met on the reference machine.
8. Arabic and English receipts/invoices verified with real content.
9. Licensing states verified (valid, grace, expired, wrong machine, tampered).
10. Installer, upgrade and rollback verified.
11. Manuals and support runbook exist.
12. Known defects are listed with severity and plan.
13. Principal signs the release gate.

---

## 9. Out of scope (reminder)

See `01-CHARTER.md` §6. The most common scope leaks to reject:

- "Can we also do online ordering?"
- "Can we integrate the payment terminal directly?"
- "Can we add a full accounting module?"
- "Can we support multiple branches?"
- "Can we build a mobile app?"

Each is a change request with a cost and a trade. None is silently added.
