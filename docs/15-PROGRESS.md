# 15 — Progress Record

**Status:** Gate 0 approved 2026-11-09; Slice 1.1 implemented on its branch, awaiting TD review
**Owner:** Technical Director
**Last updated:** 2026-11-09

> This file is the first thing every session reads. If the working tree does not match this record, stop and report.

---

## 1. Current state

| Item | Value |
|---|---|
| Phase | 1 — Slice 1.1 implemented on `slice/1.1-repo-toolchain-ci`; awaiting TD review |
| Branch | `slice/1.1-repo-toolchain-ci` (PR to `main`); `chore/ponytail-plugin` (separate PR, tooling only) |
| Head commit | See `git log -1 --oneline` |
| CI | `.github/workflows/ci.yml` on `windows-latest`; exact-commit run linked in the Slice 1.1 PR |
| Application code | Slice 1.1 shell only (no business logic, no MongoDB) |
| Gate 0 | **Approved 2026-11-09** — 5.1=A, 5.2=A, 5.3=A, 5.4=C, 5.5=C (custom) |
| Next authorized slice | None. Slice 1.2 needs TD acceptance of 1.1 and a brief |
| Harness | Claude Code (desktop app), model Opus 5.5. One harness per branch. Ponytail is enabled on the builder's machine at user scope only; pinning it in the repo is PR #2 (not merged) |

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

1. **TD:** review the Slice 1.1 PR and report against the exact head commit; TD decisions on Q1/Q2/C-007/Q4 are recorded in the report; merge with the README §8 procedure once clean.
2. **Principal:** review the `chore/ponytail-plugin` PR.
3. **Builder:** wait. Do not start Slice 1.2 until the TD accepts 1.1 and issues its brief. Principal still owes printer/scale models and the e-invoicing confirmation before Gate 9.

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
| N-001 | Constraint | `main` has no GitHub-enforced protection: private repo on a free personal account (HTTP 403), and an upgrade is not planned. Permanent posture: local pre-push hook (enabled by `npm ci`) + exact-commit merge procedure + `main-guard` workflow (README §8). Principal approved the hook 2026-11-09. C-007 **accepted by the TD 2026-11-09** (option A); brief amended | `00-INDEX` §5 C-007; `09-DEVELOPER-PLAYBOOK` §7 | Closed (accepted by TD 2026-11-09) |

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
| 2026-11-09 | Builder (Claude Code) Slice 1.1 | Monorepo, strict toolchain, hardened Electron shell with one typed RPC, CI on windows-latest, secret scan; PR opened for TD review. Ponytail plugin pinned at project scope on its own branch |
