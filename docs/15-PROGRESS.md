# 15 — Progress Record

**Status:** Phase 0 complete; Phase 0.3 AI governance complete; awaiting Gate 0 sign-off
**Owner:** Technical Director
**Last updated:** 2026-11-09

> This file is the first thing every session reads. If the working tree does not match this record, stop and report.

---

## 1. Current state

| Item | Value |
|---|---|
| Phase | 0 — Direction; 0.3 AI governance complete |
| Branch | `main` |
| Head commit | See `git log -1 --oneline` (Phase 0 commit) |
| CI | Not created yet (Slice 1.1) |
| Application code | None |
| Gate 0 | **Awaiting principal sign-off** |
| Next authorized slice | **1.1 — Repo, toolchain, CI, app shell** |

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
| Card provider/terminal | Pending | Manual adapter in v1 |
| E-invoicing requirement | Pending | Deferred; fields reserved |
| Currency/tax confirmation | Pending | Default: EGP, 14% inclusive |
| Licensing terms/price | Pending | Default: perpetual + 12 months updates |

---

## 4. Next three actions

1. **Principal:** review `16-GATE-0-REPORT.md` and answer the five decisions (or accept the defaults). Sign Gate 0.
2. **Builder:** read `CLAUDE.md`, `handoff/DEVELOPER-START-MESSAGE.md`, `09-DEVELOPER-PLAYBOOK.md` and `17-AI-DEVELOPMENT-GOVERNANCE.md`; start **Slice 1.1 only** on branch `slice/1.1-repo-toolchain-ci`.
3. **TD:** review the Slice 1.1 report, verify CI on the exact commit, and issue the Slice 1.2 brief if Gate 1 scope is on track.

---

## 5. Open defaults (must be confirmed)

| ID | Default | Confirm by |
|---|---|---|
| D-001 | Single terminal per store in v1 | Gate 1 |
| D-002 | EGP, 2 decimals | Gate 0 |
| D-003 | VAT 14%, tax-inclusive | Gate 0 |
| D-004 | Timezone `Africa/Cairo` | Gate 0 |
| D-005 | Default locale `ar-EG`, English available | Gate 0 |
| D-006 | Business day boundary 04:00 | Gate 2 |
| D-007 | Manual card terminal | Gate 6 |
| D-008 | E-invoicing out of scope | Gate 0 |
| D-009 | Perpetual license + 12 months updates | Gate 8 |
| D-010 | Local encrypted backup only | Gate 8 |
| D-011 | Generic ESC/POS 80/58; Epson TM-T20III reference | Gate 6 |
| D-012 | Inventory deducted on payment | Gate 3 |
| D-013 | Negative stock blocked with override | Gate 3 |
| D-014 | Moving weighted average valuation | Gate 3 |
| D-015 | Customer PII 2 years; financial 7 years | Gate 8 |
| D-016 | Fingerprint match: exact / 2-of-3 / disk-only allowed / 0 → read-only | Gate 9 |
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
- No force-push, no history rewrite.
- Evidence is a command or a CI run on the exact commit.

---

## 8. Session log

| Date | Session | Result |
|---|---|---|
| 2026-11-09 | TD Phase 0 | Project pack created; universal code classified; Gate 0 pending |
| 2026-11-09 | TD Phase 0.3 | AI governance adopted (ADR-024): authority hierarchy, six advisory subagents, ten skills, `CLAUDE.md`; no application code |
