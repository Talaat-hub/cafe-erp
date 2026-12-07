# 07 — Decision Log (ADRs) and Provisional Defaults

**Status:** Approved; Gate 0 signed 2026-11-09; Principal direction 2026-11-09 applied (ADR-019 and ADR-023 accepted; D-008 and D-011 final; weighing disabled in v1; ADR-025); ADR-026 records the Slice 1.2 delivery decisions
**Owner:** Technical Director; principal approves scope, money, compliance and one-way doors
**Last review:** 2026-11-09

A **Proposed** ADR authorizes investigation, not production code. Adoption requires evidence that the hard parts work. An ADR is one page: context, decision, alternatives, consequences, evidence, reversal cost.

---

## 1. Decision summary

| ID | Decision | Status | Reversal cost |
|---|---|---|---|
| ADR-001 | Profiles: offline desktop + financial/records + licensed commercial | Accepted | High |
| ADR-002 | Stack: Electron + TypeScript + React; Node/Fastify; MongoDB | Accepted | High |
| ADR-003 | Store Node owns domain and data; desktop is a client | Accepted | High |
| ADR-004 | MongoDB single-node replica set for transactions | Accepted | High |
| ADR-005 | Integer minor units, milli-quantities, basis points, micro-costs | Accepted | High |
| ADR-006 | ULID application-generated IDs | Accepted | Medium |
| ADR-007 | Append-only ledgers; corrections by reversal; audit hash chain | Accepted | High |
| ADR-008 | Moving weighted average valuation; FEFO lots | Accepted | Medium |
| ADR-009 | Print jobs via outbox, rendered by the terminal | Accepted | Medium |
| ADR-010 | Local users, Argon2id, JWT held by main, RBAC in application layer | Accepted | Medium |
| ADR-011 | Defaults: EGP, VAT 14% inclusive, Africa/Cairo, ar-EG | Accepted (Gate 0) | Low |
| ADR-012 | Licensing: 30-day renewable lease, principal-issued signed unlock, hardware-bound | Accepted (Gate 0) | Medium |
| ADR-013 | Windows-only for v1; macOS/Linux deferred | Accepted | Medium |
| ADR-014 | Multi-terminal LAN deferred; boundary reserved | **Proposed** | High |
| ADR-015 | Cloud sync/backup deferred; local encrypted backup only | **Proposed** | Medium |
| ADR-016 | Signed auto-update with staged rollout and rollback | **Proposed** | Medium |
| ADR-017 | Payment terminal: manual adapter in v1 | **Proposed** | Medium |
| ADR-018 | Reporting projections rebuildable and reconciled | Accepted | Low |
| ADR-019 | MongoDB SSPL: never bundle the server; official distribution is a documented prerequisite (option a) | **Accepted (Principal 2026-11-09)** | High |
| ADR-020 | Testing stack: Vitest, fast-check, Playwright, fake devices | Accepted | Low |
| ADR-021 | Hardware discovery and fingerprint: reimplement narrowly, do not adopt supplied code | Accepted | Medium |
| ADR-022 | ESC/POS transport: network first, spooler second, spike required | **Proposed** | Medium |
| ADR-023 | E-invoicing: no submission in v1; legal fields reserved; A4 invoice; disclosure | **Accepted (Principal 2026-11-09)** | Medium |
| ADR-024 | AI development governance: Principal → TD → Lead Developer → advisory subagents → skills | Accepted | Low |
| ADR-025 | Default-driven delivery: no external inputs will arrive; documented defaults and best fits | **Accepted (Principal 2026-11-09)** | Low |
| ADR-026 | Slice 1.2 delivery decisions: installed MongoDB for tests, FND-004 in 1.3, port 27018, interim credential custody | Accepted (TD 2026-11-09) | Low |
| ADR-027 | Argon2id from `@noble/hashes` (pure JS), because Electron's Node has no Argon2 | Accepted (Principal 2026-11-10; TD confirmed 2026-11-17) | Low |
| ADR-028 | Local merge gate while GitHub Actions minutes are exhausted | Accepted (Principal 2026-11-18) | Low |

---

## ADR-001: Profiles and v1 scope

**Status:** Accepted
**Date / approver:** 2026-11-09 / TD; principal at Gate 0

**Context:** The product is sold to cafés and restaurants, runs on a local Windows machine, handles money, stock and tax, and is licensed commercially. It is not a multi-tenant SaaS in v1.

**Decision:** Apply three profiles: offline desktop tool, financial/records system, licensed commercial app. Apply risk packs: money, identity, offline, devices/files, licensing. Scope is defined in `01-CHARTER.md` §6.

**Alternatives:** Treat as internal LOB tool (rejected: it is sold); treat as multi-tenant SaaS (rejected: no cloud in v1, offline requirement); treat as pure POS (rejected: inventory, purchasing and ledger are required).

**Consequences:** Higher bar for atomicity, audit, backup/restore, licensing and support. More Phase 0 work. Clear evidence expectations at every gate.

**Evidence:** This document set; Gate 0 sign-off.

**Reversal cost:** High (changes the quality bar and the plan).

---

## ADR-002: Stack

**Status:** Accepted
**Date / approver:** 2026-11-09 / principal (mandated Electron + MongoDB)

**Context:** The principal mandates desktop Electron and MongoDB. The team is small. The product must be maintainable and testable.

**Decision:** TypeScript everywhere. Electron + React + Vite for the desktop. Node + Fastify for the Store Node. MongoDB 7.x official driver. Baseline libraries listed in `03-ARCHITECTURE.md` §13.

**Alternatives:** Electron + SQLite (rejected: violates mandate, though simpler); Tauri (rejected: violates mandate); .NET/WPF (rejected: stack); a single Electron process with direct DB access (rejected: boundaries and future multi-terminal).

**Consequences:** Need a provisioning story for MongoDB replica set. Need Electron hardening discipline. Need a monorepo and shared contracts.

**Evidence:** Architecture review; Phase 1 walking skeleton.

**Reversal cost:** High.

---

## ADR-003: Store Node owns domain and data; desktop is a client

**Status:** Accepted
**Date / approver:** 2026-11-09 / TD

**Context:** The renderer must not touch MongoDB. Multi-terminal may be required later. Devices attach to terminals, not the server.

**Decision:** A headless Store Node owns all rules, writes and MongoDB. The Electron renderer talks to it through a typed RPC bridge in main. Device I/O stays in main. Print jobs are addressed to terminals.

**Alternatives:** Domain logic in the Electron main process (rejected: harder to test, harder to move to LAN); domain logic in the renderer (rejected: insecure, untestable); direct Mongo from main (rejected: bypasses use cases).

**Consequences:** One extra process in v1. A transport abstraction is required. Slightly more setup, much better boundaries.

**Evidence:** Phase 1 transaction and IPC tests; Phase 6 print routing.

**Reversal cost:** High.

---

## ADR-004: MongoDB single-node replica set for transactions

**Status:** Accepted
**Date / approver:** 2026-11-09 / TD

**Context:** A sale touches sale, lines, payments, stock, balance, journal, print jobs, audit and sequence. These must be atomic. Standalone MongoDB does not support multi-document transactions.

**Decision:** Provision a single-node replica set (`rs0`) on the store machine. The installer initializes it idempotently. All multi-part writes use transactions with bounded retries.

**Alternatives:** Standalone MongoDB with embedded documents (rejected: cannot atomically span collections; reporting and ledger suffer); application-level compensation (rejected: fragile, hard to prove); PostgreSQL (rejected: violates mandate).

**Consequences:** Installer complexity; replica set must be healthy; backups use `mongodump`; tests use a replica set started from the installed official MongoDB Community server. No test tool downloads MongoDB binaries (C-008 resolved 2026-11-09, option A).

**Evidence:** Transaction smoke test in Slice 1.2; fault-injection tests.

**Reversal cost:** High.

---

## ADR-005: Integer money and quantity

**Status:** Accepted
**Date / approver:** 2026-11-09 / TD

**Context:** Floating point money causes rounding drift and reconciliation failures. Quantities have decimals but must be exact.

**Decision:** Money in integer minor units. Quantities in integer thousandths. Rates in basis points. Unit costs in micro-minor per base unit. One rounding function (`roundHalfAwayFromZero`) at defined points only.

**Alternatives:** Decimal128 (rejected: heavier, driver/JS friction, still needs rounding rules); floats (rejected: unsafe); string decimals (rejected: slow, error-prone).

**Consequences:** Conversion helpers and formatting are required. Property tests are mandatory. Developers must not introduce floats.

**Evidence:** Domain property tests; static check for float use.

**Reversal cost:** High.

---

## ADR-006: ULID IDs

**Status:** Accepted
**Date / approver:** 2026-11-09 / TD

**Context:** IDs must be generated by the application (client or server), sortable, and safe in JSON.

**Decision:** ULID strings for all business documents. Store `_id` as a string.

**Alternatives:** ObjectId (rejected: server-generated, not sortable by time in a friendly way, less client-friendly); UUIDv4 (rejected: not sortable); UUIDv7 (acceptable alternative, but ULID is chosen for tooling).

**Consequences:** Slightly larger keys. Need a monotonic ULID generator under concurrency.

**Evidence:** ID tests; index size review.

**Reversal cost:** Medium.

---

## ADR-007: Append-only history and audit hash chain

**Status:** Accepted
**Date / approver:** 2026-11-09 / TD

**Context:** Financial and stock history must be trustworthy. Auditors and owners must be able to detect tampering.

**Decision:** Sales, movements, journals, audit events, loyalty/credit ledgers and sent messages are append-only. Corrections are reversals. The audit log is hash-chained per store and verified on demand and at startup.

**Alternatives:** Mutable documents with change history (rejected: easy to lose truth); database triggers only (rejected: not enough); no hash chain (rejected: tamper evidence is required).

**Consequences:** More documents (reversals). DB roles must deny updates/deletes on immutable collections. Verification cost is small.

**Evidence:** Tamper fixtures; attempted-update tests.

**Reversal cost:** High.

---

## ADR-008: Moving weighted average and FEFO

**Status:** Accepted
**Date / approver:** 2026-11-09 / TD

**Context:** Cafés need a defensible stock value and expiry control without a full cost-accounting module.

**Decision:** Moving weighted average per item/store, stored in micro-minor. FEFO consumption within a store. Lot and expiry tracking for perishables.

**Alternatives:** FIFO (more precise but heavier); standard cost (requires maintenance); last purchase price (misleading); no lots (rejected: expiry is a food-safety issue).

**Consequences:** Receipts update averages; issues use current average; lot mismatch must block. Counts and waste must be disciplined.

**Evidence:** Worked examples in `05-DOMAIN-RULES.md` §23; reconciliation tests.

**Reversal cost:** Medium.

---

## ADR-009: Print jobs via outbox

**Status:** Accepted
**Date / approver:** 2026-11-09 / TD

**Context:** A printer failure must never fail a sale. In a future multi-terminal setup, the printer is on the terminal, not the server.

**Decision:** The Store Node creates versioned print jobs in the sale transaction, addressed to a terminal. The terminal renders and prints them, then acknowledges. Retries, failures and reprints are tracked.

**Alternatives:** Print synchronously in the sale path (rejected: fragile); print from the server (rejected: device location); render raw bytes in the domain (rejected: couples domain to devices).

**Consequences:** A print runner in Electron main. A render model and templates. Reprint auditing.

**Evidence:** Fake printer tests; offline printer test.

**Reversal cost:** Medium.

---

## ADR-010: Authentication and authorization

**Status:** Accepted
**Date / approver:** 2026-11-09 / TD

**Context:** Shared POS machines, multiple roles, sensitive actions, offline operation.

**Decision:** Local users with Argon2id password/PIN hashes. Short-lived JWT access token; refresh token held by Electron main in the OS keychain. RBAC computed once in the application layer and enforced in use cases. Supervisor approval records a second actor.

**Alternatives:** OS accounts only (rejected: no granular roles); cloud identity (rejected: offline); UI-only permissions (rejected: insecure).

**Consequences:** Session lock, PIN unlock, lockout policy, audit of failures. No SSO in v1.

**Evidence:** Role matrix tests; privilege-escalation tests.

**Reversal cost:** Medium.

---

## ADR-011: Locale, currency, tax and time defaults

**Status:** Accepted (Gate 0 principal confirmation)
**Date / approver:** 2026-11-09 / principal at Gate 0

**Context:** The principal is in Egypt; the pilot market is likely Egyptian cafés. The exact tax and currency policy is a business decision.

**Decision (provisional):** EGP, 2 decimals; VAT 14% inclusive by default; timezone `Africa/Cairo`; default locale `ar-EG` with English available; business day boundary 04:00; service charge taxed at the default rate.

**Alternatives:** USD/EUR; tax-exclusive pricing; UTC-only; English-first; different boundary.

**Consequences:** If wrong, configuration changes; currency and tax mode cannot change after the first sale, so the decision must be confirmed before Phase 2.

**Evidence:** Principal confirmation; pilot receipts.

**Reversal cost:** Low before first sale, high after.

---

## ADR-012: Licensing model

**Status:** Accepted (Gate 0 principal decision)
**Date / approver:** 2026-11-09 / Principal; recorded by TD

**Context:** The product is sold per store. Customers may be offline. Piracy must be discouraged without punishing honest users or locking their data. At Gate 0 the Principal chose a 30-day renewable lease rather than the provisional perpetual license: the application opens and renews manually, locks if payment is not received, and the Principal unlocks it from the vendor side. The device is bound using its MAC address to prevent copying and fraud.

**Decision:**

1. **Lease term:** 30 days from activation or renewal. The expiry date is carried in an Ed25519-signed license file and verified offline with an embedded public key.
2. **Renewal:** on payment, the Principal generates a new signed license for the store and device fingerprint. The customer applies it offline. No mandatory internet connection and no telemetry in v1.
3. **Expiry:** the application blocks **new transactions** and enters read-only mode. Data remains readable, exportable and backup-able. Data is never held hostage.
4. **Device binding:** a salted hash of hardware components **including the MAC** is used. The raw MAC is never stored, logged, or transmitted. Because MAC alone is spoofable and unstable (USB adapters, VMs, Windows randomization), the match policy in D-016 applies and the Principal can reissue manually.
5. **Clock tamper:** a monotonic `lastSeenAt` and backward-jump tolerance are enforced; rollback beyond tolerance is treated as expiry.
6. **Vendor tooling:** the license generator and private key live outside this repository, under the Principal's custody. The app ships the public key only.
7. **Deferred:** online activation, a remote kill switch, and automatic payment detection. They conflict with offline-first v1 and require a separate ADR.

**Alternatives:** Perpetual license + 12 months (the prior provisional default; superseded by this decision); online activation only (rejected: offline); dongle (rejected: cost/support); raw MAC lock (rejected: privacy, spoofability, false lockouts); no licensing (rejected: commercial).

**Consequences:** A vendor-side license generator and key custody are required. A renewal support workflow and a visible countdown are required. False lockouts are a real support risk (R-028). The lease must be tested across expiry, renewal, clock rollback and device change.

**Evidence:** License state tests; renewal and expiry tests; clock-tamper tests; bundle scan confirming no private key or generator code; R-028 recorded.

**Reversal cost:** Medium.

---

## ADR-013: Windows-only for v1

**Status:** Accepted
**Date / approver:** 2026-11-09 / TD (principal may override)

**Context:** Device drivers, installers, PowerShell discovery and café hardware are Windows-centric.

**Decision:** Ship Windows 10/11 x64 only. Keep platform-specific code behind adapters. macOS/Linux require a new ADR and a device strategy.

**Alternatives:** Cross-platform from day one (rejected: triples device/installer work); Linux only (rejected: customer hardware).

**Consequences:** Smaller test matrix. Some libraries are Windows-specific. Future port is possible but not free.

**Evidence:** Installer on clean Windows VM.

**Reversal cost:** Medium.

---

## ADR-014: Multi-terminal LAN deferred

**Status:** **Proposed** (deferred)
**Date / approver:** 2026-11-09 / decision at Gate 9

**Context:** Real cafés often have more than one terminal. Retrofitting a central service later is expensive if the boundary is wrong.

**Decision:** v1 is single-terminal. The Store Node/client split and print-job routing reserve the boundary. A time-boxed spike at Phase 9 proves LAN auth, TLS, device enrollment, concurrency and failure behavior before any commitment.

**Alternatives:** Build LAN now (rejected: delays first sellable journey, unproven demand); per-terminal local DB + sync (rejected: conflict complexity); no boundary (rejected: retrofit risk).

**Consequences:** Pilot must accept one terminal. If demand appears earlier, escalate and re-plan.

**Evidence:** Phase 9 spike report.

**Reversal cost:** High.

---

## ADR-015: Cloud backup/sync deferred

**Status:** **Proposed** (deferred)
**Date / approver:** 2026-11-09 / decision at Gate 9

**Context:** Offline-first is mandatory. Cloud adds cost, privacy and failure modes.

**Decision:** v1 uses local encrypted backups with an optional principal-controlled destination (e.g., a network path or removable drive). Cloud sync/backup is a Phase 9 spike with explicit privacy and cost decisions.

**Alternatives:** Cloud-first (rejected: offline); no backup (rejected: unacceptable); third-party backup agent (possible, but must be documented and tested).

**Consequences:** Customer is responsible for off-site copies unless they buy a service. Must be disclosed honestly.

**Evidence:** Restore drill; Phase 9 spike.

**Reversal cost:** Medium.

---

## ADR-016: Signed auto-update

**Status:** **Proposed**
**Date / approver:** 2026-11-09 / pending Gate 9

**Context:** Updates fix defects and security issues, but an unsigned update channel is a supply-chain risk. Code-signing certificates cost money and require identity verification.

**Decision (provisional):** Use electron-updater with signed releases, staged rollout, and a documented rollback to the previous installer. Until a certificate is purchased, pilots use manual, checksum-verified installers and the risk is disclosed.

**Alternatives:** No auto-update (rejected: support burden); unsigned auto-update (rejected: unacceptable); app store (rejected: desktop/offline).

**Consequences:** Certificate budget and process. Update server or static hosting. Rollback testing.

**Evidence:** Update/rollback test in Phase 9.

**Reversal cost:** Medium.

---

## ADR-017: Payment terminal integration

**Status:** **Proposed**
**Date / approver:** 2026-11-09 / pending Gate 6

**Context:** Card terminals vary by provider and country. Direct SDK integration is a vendor dependency and a certification burden.

**Decision (provisional):** v1 records card payments through a manual confirmation adapter (cashier enters the terminal result/reference). The payment port is designed for a future provider adapter. Direct integration requires a new ADR with vendor terms, certification and failure handling.

**Alternatives:** Integrate one provider now (rejected: unknown provider, delays); no card support (rejected: cafés need it); generic middleware (cost/vendor).

**Consequences:** Manual entry risk (typos, fraud) mitigated by reference and reconciliation. Customer may demand integration; that is a paid scope change.

**Evidence:** Payment adapter tests; reconciliation of card totals.

**Reversal cost:** Medium.

---

## ADR-018: Reporting projections

**Status:** Accepted
**Date / approver:** 2026-11-09 / TD

**Context:** Reports over raw collections become slow and inconsistent.

**Decision:** Maintain rebuildable projections for daily sales, product sales, stock valuation, COGS and cash variance. Each has a rebuild command, a watermark, a checksum and a reconciliation test.

**Alternatives:** Query raw collections every time (rejected: slow, inconsistent); materialized views in Mongo (limited); external BI (out of scope).

**Consequences:** Projection code and rebuild tooling. Stale projections must be visible, never silent.

**Evidence:** Rebuild-to-zero tests at every relevant gate.

**Reversal cost:** Low.

---

## ADR-019: MongoDB SSPL redistribution risk

**Status:** **Accepted (Principal, 2026-11-09) — option (a): never bundle the server**
**Date / approver:** 2026-11-09 / Principal; recorded by TD

**Context:** MongoDB Community Server is licensed under the Server Side Public License (SSPL) 1.0. Distributing MongoDB as part of a commercial product, or offering it as a service, may trigger obligations that are incompatible with a closed-source commercial desktop product. This is a legal question, not a technical preference. No lawyer or commercial licence will be available.

**Decision (final):** Keep MongoDB as the mandated database. **Never bundle, embed, auto-download or redistribute the MongoDB server binaries** in the installer or any product artefact. MongoDB Community is installed by the customer from MongoDB's official distribution and is a documented prerequisite. The installer detects an existing installation and guides the user to the official installer when it is missing; it does not itself install MongoDB. The risk is recorded in `08-RISK-REGISTER.md` R-018 and the residual is accepted by the Principal.

**Alternatives:** (a) Customer installs MongoDB separately — chosen: lowest legal exposure, more setup friction; (b) commercial MongoDB licence — rejected: no licence will be purchased; (c) switch to PostgreSQL — violates the mandate and requires a new ADR; (d) MongoDB Atlas — conflicts with offline-first.

**Consequences:** The installer needs a prerequisite step and a typed missing-database error; the support guide must explain the prerequisite. Setup friction is accepted. The SSPL risk is **lowered, not removed**; no legal-review gate remains because the Principal accepted the residual risk on 2026-11-09.

**Evidence:** Principal direction 2026-11-09; Slice 1.3 installer evidence showing detection/guidance and an artefact with no MongoDB binaries; `11-SECURITY-AND-OPERATIONS.md` §12.1.

**Reversal cost:** High.

---

## ADR-020: Testing stack

**Status:** Accepted
**Date / approver:** 2026-11-09 / TD

**Context:** The domain is money- and stock-heavy; device behavior is hard to test manually.

**Decision:** Vitest for unit/integration, fast-check for properties, Playwright for Electron E2E, an installed official MongoDB Community server (single-node replica set `rs0`) for DB tests, fake device adapters with golden byte fixtures. No test tool downloads MongoDB binaries (C-008 resolved 2026-11-09, option A).

**Alternatives:** Jest (workable, but Vitest is faster with Vite); manual QA only (rejected); real devices in CI (impossible).

**Consequences:** Test infrastructure in Phase 1. Flaky tests are quarantined and fixed, never ignored.

**Evidence:** CI pipeline; coverage report.

**Reversal cost:** Low.

---

## ADR-021: Hardware discovery and machine fingerprint (principal's universal code)

**Status:** Accepted
**Date / approver:** 2026-11-09 / TD (principal may review)

**Context:** The principal supplied `UniversalHardware.js` (Arabic instructions, CommonJS, ~850 lines). It enumerates USB, serial/COM, printers and Windows PnP devices, classifies devices by keywords, collects MAC addresses and hardware serials, computes a SHA-256 fingerprint, and polls every 2.5 seconds for device changes. It explicitly notes that the fingerprint is not complete license protection.

**Decision:** **Do not import, execute, copy or paste the supplied file.** Reimplement the needed behavior narrowly behind a `HardwareDiscoveryPort` in the Electron main process:

- on-demand scan with per-source timeouts, caching and partial results;
- stable device keys (PnP instance ID / COM + PnP ID / printer name / USB VID:PID:serial), never array indices;
- classification as a **hint only**, never functional authority;
- explicit user binding of device roles (receipt printer, kitchen printer, scale, scanner);
- machine fingerprint from multiple identifiers using HMAC domain separation, storing only hashed components;
- raw serials and MACs never logged, never sent to the renderer, never persisted;
- the MAC may be included only as an **optional hashed component** for license binding (ADR-012), never as the sole identity;
- fixed, non-interpolated PowerShell scripts (no `Invoke-Expression`, no downloaded scripts);
- no continuous polling in production; watching only on the device-setup screen with backoff;
- tests with sanitized fixtures and fake runners.

**Alternatives:** (a) Adopt as-is — rejected: continuous 2.5 s polling, `-ExecutionPolicy Bypass`, unstable index IDs, silent error swallowing, keyword classification as authority, plain SHA-256 of raw identifiers, no validation/tests; (b) buy a device-management SDK — rejected: cost, vendor lock, overkill; (c) no discovery — rejected: setup friction and support cost.

**Consequences:** More work in Slice 6.4. A safer, testable, privacy-preserving implementation. The license still requires a signed license file; the fingerprint is an input, not protection.

**Evidence:** Slice 6.4 report with fixtures, fingerprint match tests, redaction tests and no-polling test.

**Reversal cost:** Medium.

---

## ADR-022: ESC/POS transport strategy

**Status:** **Proposed**
**Date / approver:** 2026-11-09 / spike in Slice 6.1

**Context:** Printers reach the PC by network (TCP 9100), USB (usually through a Windows printer queue), serial/COM, or Bluetooth. Libraries vary in maintenance and native-module risk.

**Decision (provisional):** Implement an internal ESC/POS encoder with golden byte tests. Transports in priority order: network TCP 9100 (primary), Windows spooler RAW (secondary, via a vetted library or a small helper), serial COM (optional). Avoid native modules where possible. A spike in Slice 6.1 must prove the chosen spooler path on a clean Windows VM before commitment.

**Alternatives:** A third-party ESC/POS library (possible, but must pass license/maintenance review); vendor SDKs (too many); PDF-only printing (rejected: thermal receipts need ESC/POS).

**Consequences:** Encoder work and device testing. Arabic code page/Unicode handling must be proven with real printers.

**Evidence:** Golden fixtures; test print on at least two printer models.

**Reversal cost:** Medium.

---

## ADR-023: E-invoicing — no submission in v1

**Status:** **Accepted (Principal, 2026-11-09) — final for v1**
**Date / approver:** 2026-11-09 / Principal; recorded by TD

**Context:** Egypt's e-invoicing regime may apply to some customers. Direct submission requires certification, credentials and connectivity. No accountant will be available to confirm the legal position.

**Decision (final):** v1 does not submit invoices to any tax authority. It reserves the legal fields (tax registration, invoice UUID, QR, totals) and produces an A4 invoice. The "accountant confirmation before Gate 9" condition is **removed**. The café-facing disclosure is mandatory: a café with a legal e-invoicing obligation needs a separate solution. The residual legal risk is accepted by the Principal.

**Alternatives:** Integrate now (rejected: unknown requirement, delays); ignore fields (rejected: rework); wait for an accountant (rejected: no accountant will arrive and it blocks delivery).

**Consequences:** The disclosure must appear in the demo, onboarding and sales conversation. Fields stay reserved so a future integration does not require rework. No Gate 9 accountant condition remains. The risk is recorded in `08-RISK-REGISTER.md` R-010 and accepted.

**Evidence:** Principal direction 2026-11-09; invoice template review; the disclosure text used in the café demo.

**Reversal cost:** Medium.

---

## ADR-024: AI development governance and agent hierarchy

**Status:** Accepted
**Date / approver:** 2026-11-09 / TD; principal notified

**Context:** The principal proposed a formal hierarchy (Principal → TD → Lead Developer Agent → specialized subagents → skills) and a standard task/report protocol, so that AI-assisted development stays aligned with the architecture and the gate model. The project currently has one builder agent. Unmanaged multi-agent use risks scope drift, duplicated authority, and changes that bypass review.

**Decision:** Adopt the hierarchy, roster, activation policy, and task/report protocol in `17-AI-DEVELOPMENT-GOVERNANCE.md`. One **Lead Developer** is the single implementation coordinator. Six **advisory** subagents (UI/UX, Backend, MongoDB, QA, Desktop Platform, Security Reviewer) are activated progressively, at most two concurrently. Ten **skills** provide procedure only and carry no authority. Gate review remains a fresh session or a human. The official MongoDB driver is mandatory; no Mongoose or ORM. Configuration lives in `CLAUDE.md` and `.claude/`.

**Alternatives:** (a) Single agent with no subagents — rejected: less depth for security, database and QA concerns; (b) run all six agents on every task — rejected: coordination overhead and agent theater; (c) adopt an external agent framework — rejected: unverified dependency, unnecessary; (d) let the Lead self-approve gates — rejected: violates independence.

**Consequences:** More configuration to maintain; subagent output must be integrated and verified by the Lead; progressive activation avoids overbuilding. The gate and slice model is unchanged. Autonomy is bounded to an authorized slice. No application code is authorized by this ADR.

**Evidence:** `17-AI-DEVELOPMENT-GOVERNANCE.md`; `CLAUDE.md`; `.claude/agents/`; `.claude/skills/`. First exercised in Slice 1.1 (Gate 0 signed 2026-11-09).

**Reversal cost:** Low — documentation and configuration only; no runtime code.

---

## ADR-025: Default-driven delivery — no external inputs

**Status:** **Accepted (Principal, 2026-11-09)**
**Date / approver:** 2026-11-09 / Principal; recorded by TD

**Context:** The finished product will be demoed to cafés, and each café decides whether to subscribe. The product must be a flexible, maintainable best fit, not a bespoke install. No further external inputs will arrive: no specific hardware models, no accountant, no lawyer. Documents and briefs that wait on such inputs block delivery indefinitely.

**Decision:**

1. From now until the installer `.exe` is built, every open input is resolved with a documented default or best fit. Record the decision and its residual risk **once**, then proceed. Do not re-open it at every gate unless evidence or a customer requirement changes.
2. **Printers (D-011 final):** generic ESC/POS on 80 mm and 58 mm paper, with the Epson TM-T20III as the reference model. Printer profiles stay configurable so a café's own printer is bound at setup.
3. **Scale (D-021):** weighing is **disabled in v1** behind the existing `ScalePort` adapter. It is enabled per café only after a protocol is chosen and tested on real hardware.
4. **E-invoicing (ADR-023 / D-008 final):** no submission to the tax authority; legal fields reserved; A4 invoice; café-facing disclosure; no accountant condition before Gate 9.
5. **MongoDB (ADR-019 final):** never bundle the server; MongoDB Community from the official distribution is a documented prerequisite; no legal-review gate; residual SSPL risk accepted.
6. Optimise for a product that can be demoed and subscribed to without a bespoke installation. Configuration replaces customisation.

**Alternatives:** Wait for external inputs (rejected: none will arrive; blocks delivery); choose a single fixed configuration per customer (rejected: not maintainable, not demoable); build bespoke integrations (rejected: cost and support burden).

**Consequences:** Delivery proceeds on recorded defaults. The residual risks in `08-RISK-REGISTER.md` are accepted. A future input can replace a default only through a change request and, where the decision is a one-way door, a new ADR. Slice briefs must not block on missing external inputs.

**Evidence:** Principal direction 2026-11-09; this decision log; `08-RISK-REGISTER.md` §3 risk acceptance; amended Slice 1.2 and 1.3 briefs.

**Reversal cost:** Low — a default is isolated in configuration; a later input replaces it by change request.

---

## ADR-026: Slice 1.2 delivery decisions

**Status:** Accepted
**Date / approver:** 2026-11-09 / TD (Slice 1.2 review)

**Context:** The Slice 1.2 builder report raised four items that the governing documents did not settle: the replica-set source for tests (C-008), the timing of FND-004, the MongoDB port, and credential custody until the installer exists. Leaving them open would block the slice or force the builder to invent policy.

**Decision:**

1. **C-008 — test replica set source (option A).** Integration tests run against an already-installed official MongoDB Community server configured as a single-node replica set `rs0`. No test tool downloads, embeds or bundles MongoDB binaries. When MongoDB is absent or unreachable the suite fails with `MONGO_PREREQUISITE_MISSING` and never skips. `13-TEST-STRATEGY.md` §2.3 and the ADR-004 Consequences are amended accordingly; `mongodb-memory-server` is no longer the testing-stack choice (ADR-020 amended).
2. **FND-004 — backup before migration (option A).** FND-004 is delivered in **Slice 1.3**. Slice 1.2 runs migration 0001 only against an empty database, so there is no data to back up. Slice 1.3 must add the pre-migration backup and restore evidence before the first migration that can run on a non-empty database.
3. **MongoDB port (option A).** Cafe ERP owns its MongoDB instance and binds it to loopback on **27018** (D-022). Port 27017 is left to any customer-installed MongoDB service; the provisioner must refuse to adopt or stop a foreign listener. The installer passes the port through configuration.
4. **Credential custody (interim).** Until Slice 1.3, `provision.json` and the migration credential file are owner-only ACL files readable by the interactive user. This is a time-boxed residual (R-030), acceptable for the Gate-1 skeleton because no customer data exists yet. Slice 1.3 introduces a dedicated Windows service account, moves provisioning secrets to the recovery kit, and gives the desktop user only `client.json`.

**Alternatives:** (1) allow `mongodb-memory-server` in dev/CI only — rejected: it still downloads server binaries and contradicts ADR-019; (2) block Slice 1.2 until FND-004 exists — rejected: there is nothing to back up and it delays the transaction proof for no safety gain; (3) use 27017 and stop the official service — rejected: destructive to a customer-installed service and a support hazard; adopt/reconfigure the official service — rejected: takes ownership of a component we do not control; (4) require the service account now — rejected: it belongs with the installer and service registration in Slice 1.3.

**Consequences:** The four items stop blocking Slice 1.2. The builder updates C-008 status, the FND-004 note, port 27018 and R-030 references on the slice branch. Slice 1.3 inherits FND-004, port configuration and the service-account custody work. R-030 stays open until Slice 1.3 closes it.

**Evidence:** Slice 1.2 report §8; amended `13-TEST-STRATEGY.md` §2.3, `03-ARCHITECTURE.md` §11, `02-REQUIREMENTS.md` FND-004, `06-DELIVERY-PLAN.md` §4.2–§4.3, `08-RISK-REGISTER.md` R-030, `11-SECURITY-AND-OPERATIONS.md` §4.

**Reversal cost:** Low — all four are configuration or document changes; the port is a default (D-022) and credential custody is scheduled work.

---

## ADR-027: Argon2id from `@noble/hashes`

**Status:** Accepted (Principal 2026-11-10; **TD confirmed 2026-11-17**: keep the OpenSSL byte-compatibility test, pin the version, record the ADR)
**Date / approver:** 2026-11-10 / Principal

**Context:** The installed Store Node and its CLIs run as `Cafe ERP.exe` with `ELECTRON_RUN_AS_NODE` (CR-002 item 6). Electron's Node is built on BoringSSL, so `node:crypto` `argon2`/`argon2Sync` throw `ERR_CRYPTO_ARGON2_NOT_SUPPORTED`; `process.versions.openssl` is `0.0.0`. CI's unit, integration and drill jobs run on system Node 24 (OpenSSL 3.5), where Argon2 works, so only the installer job ran Electron's crypto. It failed on PR #10 (`f80e441`, run 42837904300: setup exit 3, provision.log `ERR_CRYPTO_ARGON2_NOT_SUPPORTED`). Password, PIN and owner recovery code hashing (ADR-010, `11` §6) and the recovery-kit KDF (`11` §11.2, CR-004) all need Argon2id in that runtime.

**Decision:** Use **`@noble/hashes` 2.4.0** (pinned, exact) for Argon2id in the Store Node: `argon2id` for the recovery-kit KDF (CLI, run rarely) and `argon2idAsync` for password, PIN and recovery-code hashing (yields to the event loop). Parameters, the PHC string format and stored hashes are unchanged. All other crypto stays on `node:crypto` (AES-256-GCM, HMAC, random bytes, timing-safe compare).

- **License:** MIT. **Dependencies:** none. **Install scripts:** none. The Store Node build bundles it, so nothing is resolved at run time.
- **Maintenance and security:** the `paulmillr/noble-hashes` project, independently audited, actively released (2.4.0, 2026-08-27). Already present in this lockfile at 1.8.0 through `electron-builder` (build-time only).
- **Correctness:** a unit test checks that the kit KDF gives the same bytes as OpenSSL's Argon2id (system Node). The CI installer job derives the kit key under Electron, and from Slice 1.4 it also creates the owner and signs in on the installed Store Node.
- **Cost (measured, this machine, Electron 45):** 19 MiB / 2 passes (passwords): about 0.3 s async; 64 MiB / 3 passes (kit): about 0.9 s sync, 1.4 s async. Sign-in is rate-limited and locked out already (`11` §6), so the slower hash does not open a denial-of-service path that did not exist.

**Alternatives:** (1) `hash-wasm` (WASM) — faster, but a WebAssembly blob is harder to review and the speed is not needed; (2) scrypt from `node:crypto` — no dependency, but changes the TD's Argon2id instruction and `11` §6; (3) ship a separate Node runtime — reverses CR-002 item 6 and adds an unsigned executable to the install; (4) native `argon2` addon — needs per-Electron rebuilds and a `postinstall` script, which the `03` dependency policy rules out.

**Consequences:** One new runtime dependency in `apps/store-node`. If the project disappears, the pinned version keeps working (pure JS, bundled); the exit path is `hash-wasm` or, if a later Electron ships Argon2 in `node:crypto`, the built-in, with the same PHC strings, so no stored hash or kit needs migrating. Any `node:crypto` primitive the installed app uses must now be tested under Electron, not only system Node.

**Evidence:** PR #10 installer failure (run 42837904300); local check under `ELECTRON_RUN_AS_NODE=1 electron.exe`; `apps/store-node/test/recovery-kit.test.ts` (OpenSSL known-answer test); CI installer job on the PR #10 and #11 heads.

**Reversal cost:** Low — one module per use site; output is standard Argon2id.

---

## ADR-028: Local merge gate while CI minutes are exhausted

**Status:** Accepted (Principal 2026-11-18)

**Context:** The repository is private on GitHub's free plan. On 2026-11-18 the Actions minutes ran out: jobs no longer start ("recent account payments have failed or your spending limit needs to be increased"). The merge rule was "green CI on the exact head". The Principal keeps GitHub free.

**Decision:** Until the minutes reset, a PR merges when `npm run gate` passes on its exact head commit on the builder's PC: format, lint, typecheck, unit tests with coverage, build, integration tests on the installed MongoDB (Community 9.0.8), Electron E2E, secret scan, the dependency audit gate and the installer build. The commit SHA and the result are posted on the PR before merging, which uses `--match-head-commit`. The installer-on-a-clean-machine job and the two-machine restore drill cannot run locally; they run again on the first CI run after the reset, on `main`, and any failure is fixed before new work.

**Alternatives:** make the repository public (free unlimited minutes; exposes the source); pay for minutes (the Principal keeps GitHub free); stop merging until the reset (stalls integration).

**Consequences:** Weaker evidence for installer and cross-machine restore while CI is down: recorded as R-035. Normal CI resumes automatically after the reset.

**Reversal cost:** Low.

**Update 2026-12-07 (state audit; the decision is unchanged):** The repository is observed **PUBLIC** on GitHub (`isPrivate: false`), not private as the context above assumed, and GitHub Actions is enabled again — a manual dispatch of `ci.yml` on `main` (`f882105`) started run 47917812359, proving jobs start. The 2026-11-18 failures were a billing/minutes block, not test failures. ADR-028 therefore remains accepted but is no longer forced: prefer a green `verify (windows-latest)` run on the exact head when Actions is available, and use the local `npm run gate` only while CI is unavailable. R-035 stays open until the exact 2.6/2.7 heads have a green run. Visibility was not changed.

---

## 2. Provisional defaults (reversible, isolated, dated)

A default is not a signed requirement. Each is isolated in configuration and confirmed by a named gate.

| ID | Default | Why reversible | Isolated in | Confirm with | Customer-visible | Cost if wrong | Confirm by |
|---|---|---|---|---|---|---|---|
| D-001 | Single terminal per store in v1 | Boundary reserved; LAN is a transport change | `settings.topology` | Principal | Setup guide | Medium (re-plan Phase 9) | Decided (Gate 0) |
| D-002 | EGP, 2 decimals | Config before first sale | `settings.currency` | Principal | Receipts, UI | Low before sale, high after | Decided (Gate 0) |
| D-003 | VAT 14%, tax-inclusive | Config before first sale; rates versioned | `settings.tax` | Principal | Receipts, tax report | Low before sale, high after | Decided (Gate 0) |
| D-004 | Timezone `Africa/Cairo` | Config | `settings.timezone` | Principal | Timestamps, reports | Low | Decided (Gate 0) |
| D-005 | Default locale `ar-EG`, English available | Per-user setting | `settings.locale` | Principal | UI language | Low | Decided (Gate 0) |
| D-006 | Business day boundary 04:00 | Config before first sale | `settings.businessDay` | Principal | Reports, Z | Medium after data | Gate 2 |
| D-007 | Manual card terminal | Adapter boundary | `payments.manual` | Principal | Payment screen | Medium | Decided (Gate 0) |
| D-008 | E-invoicing out of scope; no tax-authority submission | Fields reserved; A4 invoice; café-facing disclosure | `settings.compliance` | Principal | Sales conversation | Medium | Decided (Principal 2026-11-09, ADR-023) |
| D-009 | 30-day renewable lease; principal-issued signed unlock; hardware-bound | License generator configurable | `licenses` | Principal | Sales terms | Medium | Decided (Gate 0, ADR-012) |
| D-010 | Local encrypted backup only | Destination configurable | `settings.backup` | Principal | Support guide | Medium | Gate 8 |
| D-011 | Receipt printer baseline: generic ESC/POS 80 mm and 58 mm; Epson TM-T20III as reference; profiles configurable | Adapter/profile | `device_bindings` | Principal | Setup guide | Low | Decided (Principal 2026-11-09; final) |
| D-012 | Inventory deducted on payment | Config; on-send is alternative | `settings.inventory.postingPoint` | Principal | Stock reports | Medium | Gate 3 |
| D-013 | Negative stock blocked with supervisor override | Config + permission | `settings.inventory.allowNegative` | Principal | POS behavior | Low | Gate 3 |
| D-014 | Moving weighted average valuation | Alternative FIFO needs migration | `settings.inventory.valuation` | Principal | Valuation report | Medium | Gate 3 |
| D-015 | Customer PII retained 2 years after last activity; financial records 7 years | Policy config + anonymization job | `settings.retention` | Principal/legal | Privacy notice | Medium | Gate 8 |
| D-016 | Fingerprint match policy: exact; 2-of-N components (N includes the optional hashed MAC); disk-only change allowed with audit; 0 matches → read-only | Policy in license verifier | `licensing.matchPolicy` | Principal | Activation/support | Medium | Gate 9 |
| D-017 | Service charge taxed at default rate | Config | `settings.tax.service` | Principal | Receipts | Low | Gate 5 |
| D-018 | Pilot: 1–2 cafés, 2 weeks | Plan | `06-DELIVERY-PLAN.md` | Principal | Contract | High if unavailable | Gate 9 |
| D-019 | Receipt `RCP-{terminal}-{YYYYMMDD}-{seq:04}`; invoice `INV-{YYYY}-{seq:06}` | Config | `settings.numbering` | Principal | Receipts/invoices | Low | Gate 5 |
| D-020 | Hardware discovery: on-demand scan, 5-minute cache, no production polling | Config/UI | `device_bindings` | TD | Setup screen | Low | Gate 6 |
| D-021 | Weighing scale disabled in v1 behind `ScalePort`; enable per café only after a protocol is tested on real hardware | Adapter/config; no data migration | `device_bindings.scale` | Principal | Setup guide | Low | Decided (Principal 2026-11-09, ADR-025) |
| D-022 | Cafe ERP MongoDB instance on loopback port 27018; 27017 is left to any customer-installed service | Port is configuration; provisioner refuses a foreign listener | `settings.mongo.port` | TD | Setup guide | Low | Decided (TD 2026-11-09, ADR-026) |

---

## 3. Decision rules

1. A decision that changes scope, money, compliance or a one-way door needs the principal.
2. A decision that changes architecture, dependency, data model or security needs an ADR and TD approval.
3. A proposed ADR authorizes a spike, not production code.
4. A provisional default is isolated, dated and confirmed. If it is expensive to reverse, stop and escalate.
5. A decision that exists only in chat does not exist.
6. Under the Principal direction of 2026-11-09 (ADR-025), a default chosen because no external input will arrive is recorded once with its residual risk and is not re-opened at every gate. A new input replaces it only through a change request; a one-way-door change still needs a new ADR.
