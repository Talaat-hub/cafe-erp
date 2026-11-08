# 15 — Progress Record

**Status:** Phase 0 complete; Gate 0 approved 2026-11-09; Phase 1 authorized for Slice 1.1 only
**Owner:** Technical Director
**Last updated:** 2026-11-09

> This file is the first thing every session reads. If the working tree does not match this record, stop and report.

---

## 1. Current state

| Item | Value |
|---|---|
| Phase | 0 — Direction complete (including 0.3 AI governance); Phase 1 authorized for Slice 1.1 |
| Branch | `main` |
| Head commit | See `git log -1 --oneline` |
| CI | Not created yet (Slice 1.1) |
| Application code | None |
| Gate 0 | **Approved 2026-11-09** — 5.1=A, 5.2=A, 5.3=A, 5.4=C, 5.5=C (custom) |
| Next authorized slice | **1.1 — Repo, toolchain, CI, app shell** (only) |

---

## 2. What is complete

- Project charter, requirements, architecture, data model, domain rules.
- Delivery plan with phases, slices and gates.
- Decision log (ADRs) and provisional defaults.
- Risk register.
- Developer playbook.
- Integrations and devices plan, including the classification of the principal's `UniversalHardware.js`.
- Security and operations plan.
- UI/UX guidelines.
- Test strategy.
- Glossary.
- Templates.
- Developer handoff message.
- Gate 0 report.
- AI development governance (`docs/17`, `CLAUDE.md`, six advisory subagents, ten skills) — ADR-024. Configuration only; no application code.

---

## 3. External inputs

| Input | Status | Notes |
|---|---|---|
| Business context | Received | Café system, sold to cafés/restaurants, Electron + MongoDB |
| GitHub account | Received | `Talaat-hub`; private repo |
| Working folder | Received | `G:\Mahmoud\Under Deployment\Cafe ERP` |
| Universal hardware code | **Received and classified** | `UniversalHardware.js`; not adopted as code; see ADR-021 and `10-INTEGRATIONS-AND-DEVICES.md` §15 |
| Exact printer models | Pending | Default: generic ESC/POS 80/58; Epson TM-T20III reference |
| Scale model/protocol | Pending | Feature disabled until provided |
| Card provider/terminal | Pending | Manual adapter in v1 (Gate 0 decision 5.3=A) |
| E-invoicing requirement | Deferred | Gate 0 decision 5.4=C: accountant confirmation required before Gate 9; fields reserved |
| Currency/tax confirmation | **Received** | EGP, 2 decimals, VAT 14% inclusive, `Africa/Cairo`, `ar-EG` (5.1=A) |
| Licensing terms | **Received** | 30-day renewable lease; principal-issued signed unlock; hardware-bound (5.5=C custom, ADR-012). Price remains a principal decision |

---

## 4. Next three actions

1. **Builder:** read `CLAUDE.md`, `handoff/DEVELOPER-START-MESSAGE.md`, `09-DEVELOPER-PLAYBOOK.md` and `17-AI-DEVELOPMENT-GOVERNANCE.md`; start **Slice 1.1 only** on branch `slice/1.1-repo-toolchain-ci`.
2. **TD:** review the Slice 1.1 report, verify CI on the exact commit, and issue the Slice 1.2 brief if Gate 1 scope is on track.
3. **Principal:** provide printer/scale models and confirm the e-invoicing legal position with an accountant before Gate 9.

---

## 5. Defaults status

| ID | Default | Confirm by |
|---|---|---|
| D-001 | Single terminal per store in v1 | Decided (Gate 0) |
| D-002 | EGP, 2 decimals | Decided (Gate 0) |
| D-003 | VAT 14%, tax-inclusive | Decided (Gate 0) |
| D-004 | Timezone `Africa/Cairo` | Decided (Gate 0) |
| D-005 | Default locale `ar-EG`, English available | Decided (Gate 0) |
| D-006 | Business day boundary 04:00 | Gate 2 |
| D-007 | Manual card terminal | Decided (Gate 0) |
| D-008 | E-invoicing out of scope | Deferred (accountant before Gate 9) |
| D-009 | 30-day renewable lease; principal-issued signed unlock; hardware-bound | Decided (Gate 0, ADR-012) |
| D-010 | Local encrypted backup only | Gate 8 |
| D-011 | Generic ESC/POS 80/58; Epson TM-T20III reference | Gate 6 |
| D-012 | Inventory deducted on payment | Gate 3 |
| D-013 | Negative stock blocked with override | Gate 3 |
| D-014 | Moving weighted average valuation | Gate 3 |
| D-015 | Customer PII 2 years; financial 7 years | Gate 8 |
| D-016 | Fingerprint match: exact / 2-of-N / disk-only allowed / 0 → read-only | Gate 9 |
| D-017 | Service charge taxed at default rate | Gate 5 |
| D-018 | Pilot 1–2 cafés, 2 weeks | Gate 9 |
| D-019 | Receipt/invoice numbering formats | Gate 5 |
| D-020 | Hardware scan on demand, 5-minute cache, no production polling | Gate 6 |

---

## 6. Blockers and conflicts

| ID | Type | Description | Governing reference | Deadline |
|---|---|---|---|---|
| — | — | No open blockers | — | — |

---

## 7. Constraints for the next session

- Do not start Slice 1.2 before Gate 1.
- Do not add runtime dependencies without an ADR.
- Do not import or copy `UniversalHardware.js`.
- Do not change money, tax, inventory, auth or licensing rules.
- Licensing is a 30-day renewable lease (ADR-012). Expiry locks new transactions only; data stays readable and exportable. Raw MAC values are never stored or logged; the fingerprint is hashed.
- No force-push, no history rewrite.
- Evidence is a command or a CI run on the exact commit.

---

## 8. Session log

| Date | Session | Result |
|---|---|---|
| 2026-11-09 | TD Phase 0 | Project pack created; universal code classified; Gate 0 report prepared (approved later the same day) |
| 2026-11-09 | TD Phase 0.3 | AI governance adopted (ADR-024): authority hierarchy, six advisory subagents, ten skills, `CLAUDE.md`; no application code |
| 2026-11-09 | Principal + TD | Gate 0 approved: 5.1=A, 5.2=A, 5.3=A, 5.4=C, 5.5=C (custom 30-day lease). Phase 1 authorized for Slice 1.1 only |
