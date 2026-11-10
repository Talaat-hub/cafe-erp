# 15 — Progress Record

**Status:** Gate 0 approved 2026-11-09; Slice 1.1 accepted and merged; **Slices 1.2, 1.3 and 1.4 implemented on their branches, awaiting TD review**; Gate 1 not signed
**Owner:** Technical Director
**Last updated:** 2026-11-09

> This file is the first thing every session reads. If the working tree does not match this record, stop and report.

---

## 1. Current state

| Item | Value |
|---|---|
| Phase | 1 — Slice 1.1 accepted and merged; **Slices 1.2 (PR #8), 1.3 (PR #10) and 1.4 implemented, stacked in that order, awaiting TD review**. 1.3 and 1.4 were started on Principal overrides (2026-11-09, 2026-11-10). Gate 1 needs all four accepted |
| Branch | `slice/1.2-store-node-mongo-ipc` (PR #8 → `main`) ← `slice/1.3-backup-installer-support` (PR #10 → 1.2) ← `slice/1.4-users-roles-audit` (PR → 1.3). Merge in order, retargeting each to `main`. `chore/ponytail-plugin` is a separate PR handled by the Principal |
| Head commit | See `git log -1 --oneline` on `main`. Docs-only merges after `222b510` do not change the application tree; the tree check is that `main` contains the Slice 1.1 merge `f96b174` and the Principal-direction merge `222b510` |
| CI | Application evidence: PR #1 head `5c6af60` run [42547186347](https://github.com/Talaat-hub/cafe-erp/actions/runs/42547186347) success; merge `f96b174` `CI` `42611840271` and `Main guard` `42611840255` success. Docs evidence: PR #3 head `0871e3d` run [42613363713](https://github.com/Talaat-hub/cafe-erp/actions/runs/42613363713) success; merge `222b510` `CI` `42613604739` and `Main guard` `42613604783` success |
| Application code | Slice 1.1 shell + Slice 1.2 on its branch: loopback Store Node, provisioning on the installed official MongoDB, migration 0001, health and maintenance screen, single instance. No business logic |
| Gate 0 | **Approved 2026-11-09** — 5.1=A, 5.2=A, 5.3=A, 5.4=C (finalized by ADR-023), 5.5=C (custom) |
| Gate 1 | **Not signed.** Phase gate after Slices 1.1–1.4; only the Principal signs |
| Next authorized slice | None. Slices 1.1–1.4 complete Phase 1; after TD acceptance, the Principal decides Gate 1 |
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
- **Slice 1.1 accepted and merged** (PR #1, merge commit `f96b174`): monorepo, strict toolchain, hardened Electron shell with one typed allowlisted RPC, CI on `windows-latest`, secret scan, dependency audit, E2E smoke, pre-push hook and `main-guard`. CI and `main-guard` green on the merge commit.

---

## 3. External inputs

| Input | Status | Notes |
|---|---|---|
| Business context | Received | Café system, sold to cafés/restaurants, Electron + MongoDB |
| GitHub account | Received | `Talaat-hub`; private repo |
| Working folder | Received | `G:\Mahmoud\Under Deployment\Cafe ERP` |
| Universal hardware code | **Received and classified** | `UniversalHardware.js`; not adopted as code; see ADR-021 and `10-INTEGRATIONS-AND-DEVICES.md` §15 |
| Exact printer models | **Resolved by default** | D-011 final: generic ESC/POS 80 mm and 58 mm; Epson TM-T20III reference; profiles configurable and bound at setup |
| Scale model/protocol | **Resolved by default** | Weighing disabled in v1 behind `ScalePort`; per-café enablement only after a tested protocol (D-021, ADR-025) |
| Card provider/terminal | Pending, non-blocking | Manual adapter in v1 (Gate 0 decision 5.3=A); no external input needed to build |
| E-invoicing requirement | **Resolved by default** | ADR-023 final: no tax-authority submission; legal fields reserved; A4 invoice; café-facing disclosure; no accountant condition before Gate 9 |
| MongoDB SSPL position | **Resolved by default** | ADR-019 option (a) final: never bundle the server; MongoDB Community from the official distribution is a documented prerequisite; residual risk accepted |
| Currency/tax confirmation | **Received** | EGP, 2 decimals, VAT 14% inclusive, `Africa/Cairo`, `ar-EG` (5.1=A) |
| Licensing terms | **Received** | 30-day renewable lease; principal-issued signed unlock; hardware-bound (5.5=C custom, ADR-012). Price remains a principal decision |
| Further external inputs | **None will arrive** | Standing Principal direction 2026-11-09 (ADR-025): use documented defaults or best fits; record once with the residual risk and move on |

---

## 4. Next actions

1. **TD:** review the Slice 1.2 PR (#8) against its exact head commit; ratify or reject CR-001 (Principal accepted the builder's Q1–Q4 recommendations on 2026-11-09: C-008 option A, FND-004 to 1.3, MongoDB port 27018, R-030 accepted); accept or return the slice. Gate 1 remains open until Slices 1.2–1.4 are accepted.
2. **TD:** review the Slice 1.3 PR (stacked on #8; started on the Principal's override 2026-11-09); decide CR-002. Merge order: #8 first, then retarget 1.3 to `main`.
3. **TD:** review the Slice 1.4 PR (stacked on 1.3; started on the Principal's override 2026-11-10; no detailed brief in `06`); decide CR-003.
4. **Builder:** wait. Phase 1 is complete on branches; Gate 1 is the Principal's after the TD accepts 1.2–1.4.
5. **Principal:** no input required. Review Gate 1 when the TD presents it; the `chore/ponytail-plugin` PR remains the Principal's separate tooling decision.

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
| D-008 | E-invoicing out of scope; no tax-authority submission; disclosure | Decided (Principal 2026-11-09, ADR-023) |
| D-009 | 30-day renewable lease; principal-issued signed unlock; hardware-bound | Decided (Gate 0, ADR-012) |
| D-010 | Local encrypted backup only | Gate 8 |
| D-011 | Generic ESC/POS 80/58; Epson TM-T20III reference; configurable profiles | Decided (Principal 2026-11-09; final) |
| D-012 | Inventory deducted on payment | Gate 3 |
| D-013 | Negative stock blocked with override | Gate 3 |
| D-014 | Moving weighted average valuation | Gate 3 |
| D-015 | Customer PII 2 years; financial 7 years | Gate 8 |
| D-016 | Fingerprint match: exact / 2-of-N / disk-only allowed / 0 → read-only | Gate 9 |
| D-017 | Service charge taxed at default rate | Gate 5 |
| D-018 | Pilot 1–2 cafés, 2 weeks | Gate 9 |
| D-019 | Receipt/invoice numbering formats | Gate 5 |
| D-020 | Hardware scan on demand, 5-minute cache, no production polling | Gate 6 |
| D-021 | Weighing scale disabled in v1 behind `ScalePort`; per-café enablement after a tested protocol | Decided (Principal 2026-11-09, ADR-025) |

---

## 6. Blockers and conflicts

| ID | Type | Description | Governing reference | Deadline |
|---|---|---|---|---|
| — | — | No open blockers | — | — |
| C-008 | Conflict | `13-TEST-STRATEGY` §2.3 / ADR-004 / ADR-020 named `mongodb-memory-server` (downloads MongoDB) vs. ADR-019. **Resolved by CR-001 (Principal 2026-11-09), option A**; documents amended on the 1.2 branch; TD ratification pending | `00-INDEX` §5 C-008; `docs/change-requests/CR-001` | TD review of Slice 1.2 |
| N-001 | Constraint | `main` has no GitHub-enforced protection: private repo on a free personal account (HTTP 403), and an upgrade is not planned. Permanent posture: local pre-push hook (enabled by `npm ci`) + exact-commit merge procedure + `main-guard` workflow (README §8). Principal approved the hook 2026-11-09. C-007 **accepted by the TD 2026-11-09** (option A); brief amended | `00-INDEX` §5 C-007; `09-DEVELOPER-PLAYBOOK` §7 | Closed (accepted by TD 2026-11-09) |

---

## 7. Constraints for the next session

- Work only on the authorized slice. **Slice 1.2 is authorized.** Do not start Slice 1.3 until the TD accepts 1.2 and issues its brief. Gate 1 is signed by the Principal only after Slices 1.1–1.4 are accepted.
- No external input blocks work. Use the documented default or best fit, record it once with its residual risk, and move on (ADR-025). Do not wait for printer models, a scale protocol, an accountant or a lawyer.
- Never bundle, embed, auto-download or redistribute MongoDB server binaries. MongoDB Community from the official distribution is a documented prerequisite (ADR-019).
- Do not add runtime dependencies without an ADR.
- Do not import or copy `UniversalHardware.js`.
- Do not change money, tax, inventory, auth or licensing rules.
- Weighing stays disabled in v1 behind `ScalePort` (D-021). Do not enable it without a tested protocol and a per-café decision.
- E-invoicing submission is out of v1; keep the legal fields reserved and the café-facing disclosure (ADR-023).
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
| 2026-11-09 | TD review Slice 1.1 | Accepted at `5c6af60` after fixing the NUL byte, RPC hardening and C-007; merged with the exact-commit procedure as `f96b174`. CI run `42611840271` and `main-guard` run `42611840255` green on `main` |
| 2026-11-09 | Principal direction | Default-driven delivery (ADR-025): no further external inputs. D-011 and D-008 final; ADR-019 option (a) and ADR-023 accepted; weighing disabled in v1 (D-021); residual risks R-002/R-010/R-018/R-029 accepted. Slice 1.2 authorized |
| 2026-11-09 | TD docs merge | Principal-direction changes merged via PR #3 as `222b5107` after `verify (windows-latest)` passed on head `0871e3d`; `CI` run `42613604739` and `main-guard` run `42613604783` green on the merge commit |
| 2026-11-09 | Builder (Claude Code) Slice 1.2 | Loopback Store Node (token, Host/Origin checks, strict Zod, typed envelope), idempotent provisioning on the installed official MongoDB (ACL, keyfile, rs0, least-privilege users), migration 0001 with checksums, health and maintenance screen, single instance. Integration tests on CI's preinstalled MongoDB. C-008 raised. PR opened for TD review |
| 2026-11-09 | Principal + Builder | Principal accepted the Slice 1.2 report recommendations (Q1–Q4) ahead of the TD review: CR-001 records C-008 option A (installed MongoDB for tests), FND-004 moved to Slice 1.3, default MongoDB port 27018, residual risk R-030. Applied on the 1.2 branch; TD ratification pending. Slice 1.3 not started |
| 2026-11-09 | Principal | Directed the builder to **start Slice 1.3 before the TD accepts 1.2** ("Start 1.3 now"); recorded as a Principal override of the one-slice-at-a-time rule. 1.3 is stacked on the unmerged 1.2 branch |
| 2026-11-09 | Builder (Claude Code) Slice 1.3 | Encrypted driver-based backups (scheduled, verified, retention), FND-004 pre-migration backup, restore with verification, DISK_LOW, rotating redacted logs, support bundle, per-machine NSIS installer (MongoDB prerequisite check, MongoDB service, Store Node SYSTEM task, recovery kit, explicit data removal), CI installer job and two-machine restore drill. CR-002 records 12 design decisions for the TD. PR opened, stacked on PR #8 |
| 2026-11-10 | Principal | Directed the builder to **start Slice 1.4 before the TD accepts 1.2 and 1.3** ("Start 1.4 now"); recorded as a Principal override. 1.4 is stacked on the 1.3 branch |
| 2026-11-10 | Builder (Claude Code) Slice 1.4 | Role matrix, migration 0002, users/roles/sessions, password and PIN sign-in, lockout, refresh rotation, per-request authorization, audit hash chain with startup verification, AUD-002 registry, desktop setup/sign-in/sign-out with tokens in main memory. Advisory QA and security reviews applied. CR-003 records 16 decisions for the TD |
