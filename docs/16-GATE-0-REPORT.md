# 16 — Gate 0 Report

**Gate:** 0 — Direction
**Date:** 2026-11-09
**Prepared by:** Technical Director
**Decision owner:** Mahmoud Talaat (principal)
**Status:** **Awaiting sign-off**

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
| Decision log (23 ADRs, 20 defaults) | `07-DECISIONS.md` | Complete |
| Risk register (27 risks) | `08-RISK-REGISTER.md` | Complete |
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

**Governance note:** the AI development governance layer (`docs/17`, `CLAUDE.md`, `.claude/`) is configuration and procedure. It does not change the five decisions in §5, does not sign Gate 0, and does not authorize application code.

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

## 5. Decisions needed from the principal

Please answer **A/B/C** for each. If you accept the recommendation, reply "1A, 2A, 3A, 4A, 5A" (or just "accept the defaults").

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

### 5.5 Licensing model

**Question:** Is **perpetual per-store license + 12 months of updates/support**, with offline activation, grace and read-only expiry, acceptable as the provisional model?

- **A (recommended):** Yes, provisional.
- **B:** Subscription (specify term and lock behavior).
- **C:** Different model (specify).

**Why it matters:** It determines the license generator, activation UX, support workflow and sales terms.

---

## 6. Inputs still needed (not blocking Gate 0)

| Input | Needed by | If missing |
|---|---|---|
| Exact receipt/kitchen printer models | Gate 6 | Generic ESC/POS 80/58; Epson TM-T20III reference |
| Scale model and protocol | Gate 6 | Feature disabled |
| Card provider and terminal | Gate 6 | Manual adapter only |
| Invoice legal fields / tax registration | Gate 5 | Placeholder fields; no submission |
| Pilot café(s) | Gate 9 | Release cannot be validated in the real world |
| Code-signing certificate budget | Gate 9 | Checksum-verified manual installers; SmartScreen risk disclosed |
| MongoDB SSPL legal position | Before first paid sale | Do not bundle server binaries; pilots install separately |

---

## 7. Risks the principal is asked to acknowledge

| ID | Risk | Residual position |
|---|---|---|
| R-004 | Scope explosion | Mitigated by non-goals and change control; principal must enforce |
| R-009 | Multi-terminal demand at pilot | Accepted for v1 if 5.2 = A |
| R-018 | MongoDB SSPL blocks redistribution | Open; legal review required before first paid sale |
| R-008 | Code-signing cost/SmartScreen | Open; budget decision at Gate 9 |
| R-003 | Recipe data quality | Mitigated by onboarding and flags; pilot must audit |
| R-017 | Pilot disruption | Mitigated by training, parallel run, rollback |

---

## 8. Gate 0 sign-off checklist

The principal confirms:

- [ ] The purpose and smallest sellable journey in `01-CHARTER.md` are correct.
- [ ] The non-goals in `01-CHARTER.md` §6 are accepted.
- [ ] The profile and risk packs in `01-CHARTER.md` §7 are accepted.
- [ ] The five decisions in §5 are answered or defaulted in writing.
- [ ] The deferred scope in §3 is accepted.
- [ ] The open risks in §7 are acknowledged.
- [ ] Phase 1 (Slice 1.1 only) is authorized.
- [ ] The builder may proceed on branch `slice/1.1-repo-toolchain-ci`.

**Sign-off:** reply in writing with the five answers and the phrase:

> "Gate 0 approved. Phase 1, Slice 1.1 authorized."

---

## 9. What happens after sign-off

1. The principal's answers are recorded in `07-DECISIONS.md` and `15-PROGRESS.md`.
2. The TD issues the Slice 1.1 brief (already drafted in `06-DELIVERY-PLAN.md` §4.1).
3. The builder starts Slice 1.1 only.
4. At the end of Slice 1.1, the builder submits a slice report with exact commands and a CI link.
5. The TD reviews; a fresh session or human reviews at Gate 1.
6. No business features until Gate 1 is accepted.

---

## 10. TD recommendation

**Approve Gate 0 with defaults 5.1=A, 5.2=A, 5.3=A, 5.4=A, 5.5=A**, and provide the printer/scale models when available.

The plan is deliberately conservative on money, stock, audit and backup, and deliberately narrow on features. That is the correct trade for a product that a café will trust with its cash and its stock.
