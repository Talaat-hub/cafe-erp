# 16 — Gate 0 Report

**Gate:** 0 — Direction
**Date:** 2026-11-09
**Prepared by:** Technical Director
**Decision owner:** Mahmoud Talaat (principal)
**Status:** **Approved** — signed by the Principal on 2026-11-09

---

## 1. Purpose of this gate

Gate 0 decides **what we are building, what we are not building, and on which defaults**. It authorizes Phase 1 (the walking skeleton). It does **not** authorize business features.

Silence is rejection. A verbal "looks good" is not a sign-off.

---

## 2. Scope delivered

| Artifact | File | Status |
|---|---|---|
| Charter (purpose, users, success, non-goals, profile) | `01-CHARTER.md` | Complete |
| Requirements (IDs, acceptance, rejections, priority) | `02-REQUIREMENTS.md` | Complete |
| Architecture (processes, boundaries, stack, deployment, failures) | `03-ARCHITECTURE.md` | Complete |
| Data model (collections, invariants, migrations, retention) | `04-DATA-MODEL.md` | Complete |
| Domain rules (money, tax, inventory, numbering, reversals) | `05-DOMAIN-RULES.md` | Complete |
| Delivery plan (phases, slices, gates, first three briefs) | `06-DELIVERY-PLAN.md` | Complete |
| Decision log (24 ADRs, 20 defaults) | `07-DECISIONS.md` | Complete |
| Risk register (28 risks) | `08-RISK-REGISTER.md` | Complete |
| Developer playbook | `09-DEVELOPER-PLAYBOOK.md` | Complete |
| Integrations and devices (incl. universal code classification) | `10-INTEGRATIONS-AND-DEVICES.md` | Complete |
| Security and operations | `11-SECURITY-AND-OPERATIONS.md` | Complete |
| UI/UX guidelines | `12-UI-UX-GUIDELINES.md` | Complete |
| Test strategy | `13-TEST-STRATEGY.md` | Complete |
| Glossary | `14-GLOSSARY.md` | Complete |
| Progress record | `15-PROGRESS.md` | Complete |
| Developer handoff message | `../handoff/DEVELOPER-START-MESSAGE.md` | Complete |
| Templates | `templates/` | Complete |
| AI development governance | `17-AI-DEVELOPMENT-GOVERNANCE.md`, `../CLAUDE.md`, `.claude/agents/`, `.claude/skills/` | Complete (configuration only) |

---

## 3. Scope deferred (explicit)

- Multi-terminal LAN (Phase 9 spike; boundary reserved).
- Cloud sync/backup (Phase 9 spike).
- Direct card-terminal SDK integration (manual adapter in v1).
- E-invoicing submission (fields reserved).
- macOS/Linux.
- KDS, customer display, RFID, biometrics, mobile, online ordering.
- Full statutory accounting, payroll, fixed assets.
- Custom report builder.

Each requires a change request and an ADR.

**Governance note:** the AI development governance layer (`docs/17`, `CLAUDE.md`, `.claude/`) is configuration and procedure. It did not sign Gate 0, does not change the five decisions in §5, and does not itself authorize application code.

---

## 4. Key decisions already taken by the TD

These are technical decisions within the TD's authority; the principal may challenge any of them.

| Decision | Why |
|---|---|
| Store Node + Desktop Client split | Keeps the renderer away from the DB and makes future multi-terminal a transport change |
| MongoDB single-node replica set | Transactions are mandatory for sale + stock + ledger atomicity |
| Integer money/quantity | No floating-point drift; reconciliation is possible |
| Append-only history + audit hash chain | Trust and tamper evidence |
| Print jobs via outbox | Printer failure never fails a sale |
| Reimplement the supplied hardware code | The supplied file is unsafe to adopt as-is (polling, PowerShell bypass, unstable IDs, privacy, no tests) |

---

## 5. Decisions from the principal (answered 2026-11-09)

The questions below were answered on 2026-11-09; the answers recorded above are binding. The original options are kept for the record.

**Recorded answers — 2026-11-09 (binding):**

| # | Decision | Answer | Effect |
|---|---|---|---|
| 5.1 | Currency and tax | **A** | EGP, 2 decimals, VAT 14%, tax-inclusive, `Africa/Cairo`, `ar-EG`. |
| 5.2 | Terminals | **A** | One terminal per store in v1; multi-terminal deferred. |
| 5.3 | Card payments | **A** | Manual card confirmation in v1; direct integration deferred. |
| 5.4 | E-invoicing | **C → final** | Final for v1 under the Principal direction 2026-11-09: no tax-authority submission; legal fields reserved; A4 invoice; café-facing disclosure; no accountant Gate 9 condition (ADR-023). |
| 5.5 | Licensing | **C (custom)** | 30-day renewable lease, principal-issued signed unlock, hardware-bound. Recorded in ADR-012. |

### 5.1 Currency and tax

**Question:** Is the default correct: **EGP, 2 decimals, VAT 14%, prices tax-inclusive**, timezone `Africa/Cairo`, locale `ar-EG`?

- **A (recommended):** Yes, use these defaults.
- **B:** Change the rate/currency/mode (specify).
- **C:** Decide later, but before Phase 2 (the first sale).

**Why it matters:** Currency and tax mode cannot change after the first sale without a migration.

### 5.2 Terminals

**Question:** Is **one terminal per store** acceptable for v1?

- **A (recommended):** Yes, single terminal; multi-terminal is a Phase 9 spike.
- **B:** No, two or more terminals are required at launch. This re-plans Phases 1–2 and adds significant work.
- **C:** Undecided; proceed single-terminal and revisit at Gate 2.

**Why it matters:** It changes the first sellable journey and the pilot contract.

### 5.3 Card payments

**Question:** Is **manual card confirmation** (cashier records the terminal result/reference) acceptable for v1?

- **A (recommended):** Yes, manual adapter; direct integration later.
- **B:** No, direct integration is required. Provide the provider and terminal model; this adds a vendor dependency and certification.
- **C:** No card payments in v1.

### 5.4 E-invoicing

**Question:** Is **e-invoicing out of scope for v1**, with legal fields reserved, acceptable?

- **A (recommended):** Yes, defer submission; produce a compliant-looking A4 invoice.
- **B:** No, submission is legally required for the pilot. Provide the authority/provider and requirements; this becomes a separate project.
- **C:** Undecided; confirm with an accountant before Gate 9.

**Recorded: C, finalized 2026-11-09.** E-invoicing submission is out of v1 scope. Invoice fields remain reserved and the A4 invoice is produced. Under the Principal direction of 2026-11-09 the "accountant confirmation before Gate 9" condition is removed; ADR-023 is accepted. The café-facing disclosure is mandatory: a café with a legal e-invoicing obligation needs a separate solution. The residual legal risk is accepted by the Principal and recorded in `08-RISK-REGISTER.md` R-010.

### 5.5 Licensing model

**Question:** Is **perpetual per-store license + 12 months of updates/support**, with offline activation, grace and read-only expiry, acceptable as the provisional model?

- **A (recommended):** Yes, provisional.
- **B:** Subscription (specify term and lock behavior).
- **C:** Different model (specify).

**Recorded: C (custom).** The Principal specified:

- a **30-day lease** that opens and renews manually;
- if payment is not received, the application **locks automatically** until the Principal issues an unlock;
- the Principal unlocks from the vendor side;
- the device is bound using its **MAC address** to prevent copying and fraud.

**TD implementation constraints (binding):** the business intent is accepted; the mechanism is constrained by `11-SECURITY-AND-OPERATIONS.md` §9–§10:

- the lease is enforced offline from an Ed25519-signed license with an expiry date; renewal is a new signed license the Principal generates and the customer applies — no mandatory internet connection and no telemetry;
- the device binding uses a salted hash of hardware components **including the MAC**; the raw MAC is never stored, logged, or transmitted. MAC alone is not a reliable key (spoofable, changes with adapters, VMs, Windows randomization), so the match policy in D-016 applies;
- expiry locks **new transactions** and puts the app in read-only mode; data remains readable, exportable and backup-able. Data is never held hostage;
- clock rollback is detected and treated as expiry;
- a full remote kill switch and online activation are deferred; they conflict with the offline-first requirement in v1.

**Why it matters:** It determines the license generator, activation UX, support workflow and sales terms.

---

## 6. External inputs — resolved by default (not blocking Gate 0)

No further external inputs will arrive (Principal direction 2026-11-09, ADR-025). The rows below are resolved by documented defaults or best fits and are recorded once with their residual risk.

| Input | Status | Default / decision |
|---|---|---|
| Exact receipt/kitchen printer models | **Resolved by default** | D-011 final: generic ESC/POS 80/58; Epson TM-T20III reference; configurable profiles |
| Scale model and protocol | **Resolved by default** | Weighing disabled in v1 behind `ScalePort` (D-021); per-café enablement only after a real-hardware test |
| Card provider and terminal | Pending, non-blocking | Manual adapter only (Gate 0 5.3=A) |
| Invoice legal fields / tax registration | **Resolved by default** | Reserved fields; no submission (ADR-023) |
| MongoDB SSPL legal position | **Resolved by default** | ADR-019 option (a): never bundle the server; official distribution is a documented prerequisite; residual accepted |
| Pilot café(s) | Pending, non-blocking | Release cannot be validated in the real world; demo-to-subscribe decides |
| Code-signing certificate budget | Pending, non-blocking | Checksum-verified manual installers; SmartScreen risk disclosed (R-008) |

---

## 7. Risks acknowledged at Gate 0

| ID | Risk | Residual position |
|---|---|---|
| R-004 | Scope explosion | Mitigated by non-goals and change control; principal must enforce |
| R-009 | Multi-terminal demand at pilot | Accepted for v1 if 5.2 = A |
| R-002 | Printer/device fragmentation | **Accepted residual (2026-11-09):** D-011 final baseline and configurable profiles; Arabic and 58 mm still proven in Phase 6 |
| R-010 | Tax/e-invoicing rules apply to a café | **Accepted residual (2026-11-09):** no submission in v1; reserved fields; mandatory café-facing disclosure (ADR-023) |
| R-018 | MongoDB SSPL blocks redistribution | **Accepted residual (2026-11-09):** never bundle the server; official distribution is a documented prerequisite (ADR-019); risk lowered, not removed |
| R-029 | Weighing disabled in v1 | **Accepted residual (2026-11-09):** `ScalePort` reserved; per-café enablement only after a tested protocol (D-021) |
| R-008 | Code-signing cost/SmartScreen | Open; budget decision at Gate 9 |
| R-028 | 30-day lease renewal causes false lockout or support burden | Accepted for v1; mitigated by countdown warnings, read-only (not data lock), hashed multi-component fingerprint, and principal override |
| R-003 | Recipe data quality | Mitigated by onboarding and flags; pilot must audit |
| R-017 | Pilot disruption | Mitigated by training, parallel run, rollback |

---

## 8. Gate 0 sign-off checklist

The principal confirms:

- [x] The purpose and smallest sellable journey in `01-CHARTER.md` are correct.
- [x] The non-goals in `01-CHARTER.md` §6 are accepted.
- [x] The profile and risk packs in `01-CHARTER.md` §7 are accepted.
- [x] The five decisions in §5 are answered or defaulted in writing.
- [x] The deferred scope in §3 is accepted.
- [x] The open risks in §7 are acknowledged.
- [x] Phase 1 (Slice 1.1 only) is authorized.
- [x] The builder may proceed on branch `slice/1.1-repo-toolchain-ci`.

**Sign-off:** the Principal answered the five decisions on 2026-11-09 (5.1=A, 5.2=A, 5.3=A, 5.4=C, 5.5=C custom) and authorized Phase 1.

> "Gate 0 approved. Phase 1, Slice 1.1 authorized."

**Signature:** Principal / Product Owner — 2026-11-09
**Recorded by:** Technical Director — 2026-11-09

---

## 9. What happens after sign-off

> **Historical record.** This section records the actions planned after the Gate 0 sign-off. Slice 1.1 is complete; the current authorization is Slice 1.2 (see §11 and `15-PROGRESS.md`).

1. The principal's answers are recorded in `07-DECISIONS.md` and `15-PROGRESS.md`.
2. The TD issues the Slice 1.1 brief (already drafted in `06-DELIVERY-PLAN.md` §4.1).
3. The builder starts Slice 1.1 only.
4. At the end of Slice 1.1, the builder submits a slice report with exact commands and a CI link.
5. The TD reviews; a fresh session or human reviews at Gate 1.
6. No business features until Gate 1 is accepted.

---

## 10. Gate decision

**Approved** on 2026-11-09 by the Principal with **5.1=A, 5.2=A, 5.3=A, 5.4=C, 5.5=C (custom)**.

Phase 1 was authorized for **Slice 1.1 only**. Slice 1.1 was accepted and merged on 2026-11-09; **Slice 1.2 is now authorized**. E-invoicing is final for v1 under ADR-023 (no submission; reserved fields; A4 invoice; disclosure; residual risk accepted). The licensing model is recorded in ADR-012.

The plan is deliberately conservative on money, stock, audit and backup, and deliberately narrow on features. That is the correct trade for a product that a café will trust with its cash and its stock.

---

## 11. Addendum — Principal direction 2026-11-09 (default-driven delivery)

This addendum does **not** re-open Gate 0. It finalizes the inputs that were deferred and records the Principal's standing direction.

1. **No further external inputs will arrive.** No specific hardware models, no accountant, no lawyer. Every open input is resolved with a documented default or best fit; the decision and residual risk are recorded once and work proceeds (ADR-025).
2. **Printers (D-011 final):** generic ESC/POS 80 mm and 58 mm; Epson TM-T20III reference; configurable profiles bound at setup.
3. **Scale (D-021):** weighing is disabled in v1 behind the existing `ScalePort`. It is enabled per café only after a protocol is chosen and tested on real hardware. R-029 is accepted.
4. **E-invoicing (ADR-023 / D-008 final):** no tax-authority submission; legal fields reserved; A4 invoice; café-facing disclosure. The "accountant confirmation before Gate 9" condition is removed. R-010 is accepted.
5. **MongoDB (ADR-019 final, option a):** never bundle, embed or redistribute the server. MongoDB Community from the official distribution is a documented prerequisite. The installer detects it and guides the user to the official installer. The legal-review gate is replaced by the Principal's recorded acceptance. R-018 is accepted; the risk is lowered, not removed.
6. **Slice 1.3 implication:** the installer must detect MongoDB and guide the user to the official distribution without redistributing it. The detection/guidance requirement is now part of the Slice 1.3 brief in `06-DELIVERY-PLAN.md` §4.3.

**Recorded by:** Technical Director — 2026-11-09
**Authority:** Principal direction message dated 2026-11-09; risk acceptance in `08-RISK-REGISTER.md` §3.
