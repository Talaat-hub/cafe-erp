# 15 — Progress Record

**Status:** Gate 0 approved 2026-11-09; Gate 1 approved 2026-11-17; Slices 1.1–2.5 merged on `main`; **Slice 2.6 (PR #19) and Slice 2.7 (PR #20) open and stacked**; licensing 2.8 blocked on external inputs
**Owner:** Technical Director
**Last updated:** 2026-12-07

> **Resume source:** root `PROGRESS.md` is the working resume file (Principal instruction
> 2026-11-17). This document is the formal session log and record. If they disagree, the verified Git
> tree wins; reconcile and report. Do not restart at Slice 1.2.

---

## 1. Current state

| Item | Value |
|---|---|
| Phase | 2 — Slices 2.0–2.5 merged on `main` (`f882105`). **Slice 2.6 (PR #19) and Slice 2.7 (PR #20) open, stacked in that order**. Gate 1 approved 2026-11-17 |
| Branch | `slice/2.6-dashboard` (PR #19 → `main`) ← `slice/2.7-attendance` (PR #20 → `slice/2.6-dashboard`, to be retargeted to `main` after #19). `chore/ponytail-plugin` is a separate PR handled by the Principal |
| Head commit | `origin/main` = `f88210558edf7700b634ff804cba1b4679541ba6` "Merge PR #18: Slice 2.5 CRM and personal-data encryption". PR #19 head `36bd876`; PR #20 head `1e8a2e8` |
| CI | GitHub Actions is available again: manual dispatch on `main` (`f882105`) started run [47917812359](https://github.com/Talaat-hub/cafe-erp/actions/runs/47917812359). The 2026-11-18 failures were a billing block (jobs never started), not test failures. No green run yet on the exact #19/#20 heads |
| Application code | Slices 1.1–2.5 merged. 2.6 dashboard/KPIs and 2.7 attendance exist only on their open branches |
| Gate 0 | **Approved 2026-11-09** — 5.1=A, 5.2=A, 5.3=A, 5.4=C (finalized by ADR-023), 5.5=C (custom) |
| Gate 1 | **Approved 2026-11-17** by the Principal |
| Next authorized slice | None beyond stabilizing 2.6/2.7. Licensing 2.8 is blocked on external inputs; do not start a new business slice first |
| Harness | OpenCode (project contract in `AGENTS.md`) and Claude Code (`.claude/`). One primary agent per working tree. Ponytail is enabled on the builder's machine at user scope only; pinning it in the repo is PR #2 (not merged) |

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
| GitHub account | Received | `Talaat-hub`; repository currently **PUBLIC** on GitHub (README/ADR-028 still say private — recorded discrepancy, visibility unchanged) |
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

1. **Builder:** reconcile the stale state documents (root `PROGRESS.md`, this file, `README.md`, `CLAUDE.md`, the handoff warning, the ADR-028 note, R-035, `CHANGELOG.md`). Documentation only.
2. **Builder:** stabilize Slice 2.6 (PR #19) against the audit in `handoff/STATE-AUDIT-2026-12-07.md`; fix the confirmed defects, add the missing tests, settle the return-attribution and Manager/Admin questions, then run the gate or CI on the exact head.
3. **Principal:** authorize the merge of PR #19 when its exact head is green.
4. **Builder:** after #19 is merged, merge the new `main` into `slice/2.7-attendance` with a normal merge commit (no rebase/force-push), retarget PR #20 to `main`, and stabilize it the same way.
5. **Principal:** authorize the merge of PR #20 when its exact head is green.
6. **Builder:** do not start Slice 2.8 or any new business slice before 2.6/2.7 are integrated. Licensing 2.8 remains blocked on the Anubis product code and Ed25519 public key; do not invent or ship a test key.
7. **Principal:** no input required for 2.6/2.7 except the merge authorizations and the policy questions listed in `PROGRESS.md`. The `chore/ponytail-plugin` PR remains a separate tooling decision.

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
| N-001 | Constraint | `main` has no GitHub-enforced protection: the 2026-11-09 record assumed a private repo on a free personal account (HTTP 403). The repository is now observed **PUBLIC**; `main` still has no enforced branch protection. Permanent posture: local pre-push hook (enabled by `npm ci`) + exact-commit merge procedure + `main-guard` workflow (README §8). Principal approved the hook 2026-11-09. C-007 **accepted by the TD 2026-11-09** (option A); brief amended | `00-INDEX` §5 C-007; `09-DEVELOPER-PLAYBOOK` §7 | Re-verify if branch protection becomes available |

---

## 7. Constraints for the next session

- Work only on the authorized slice. **Stabilize Slice 2.6 (PR #19), then Slice 2.7 (PR #20).** Do not start Slice 2.8 or any new business slice until 2.6/2.7 are integrated. Gate 1 is already approved (2026-11-17).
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
| 2026-11-09 | Builder | CR-001 applies the Slice 1.2 report recommendations under the Principal's early-start authorization; the technical decision is ADR-026 (TD): C-008 option A, FND-004 to Slice 1.3, port 27018 (D-022), R-030 |
| 2026-11-10 | Builder | PR #8 reconciled with `main` 93a19b5 (CR-004) by a merge commit, not a rebase (no force-push, `09` §7); docs take `main`'s ADR-026 / C-008 / D-022 / R-030 wording; code unchanged |
| 2026-11-09 | Principal | Directed the builder to **start Slice 1.3 before the TD accepts 1.2** ("Start 1.3 now"); recorded as a Principal override of the one-slice-at-a-time rule. 1.3 is stacked on the unmerged 1.2 branch |
| 2026-11-10 | Builder | PR #10 amended per CR-004: passphrase-encrypted recovery kit (Argon2id + AES-256-GCM, no raw key, passphrase never stored, required to restore; wrong passphrase writes nothing), R-031 closed, CR-002 decision recorded, `11` §11.2 amended. Merged the reconciled 1.2 branch in (no rebase) |
| 2026-11-09 | Builder (Claude Code) Slice 1.3 | Encrypted driver-based backups (scheduled, verified, retention), FND-004 pre-migration backup, restore with verification, DISK_LOW, rotating redacted logs, support bundle, per-machine NSIS installer (MongoDB prerequisite check, MongoDB service, Store Node SYSTEM task, recovery kit, explicit data removal), CI installer job and two-machine restore drill. CR-002 records 12 design decisions for the TD. PR opened, stacked on PR #8 |
| 2026-11-10 | Principal | Directed the builder to **start Slice 1.4 before the TD accepts 1.2 and 1.3** ("Start 1.4 now"); recorded as a Principal override. 1.4 is stacked on the 1.3 branch |
| 2026-11-10 | Builder (Claude Code) Slice 1.4 | Role matrix, migration 0002, users/roles/sessions, password and PIN sign-in, lockout, refresh rotation, per-request authorization, audit hash chain with startup verification, AUD-002 registry, desktop setup/sign-in/sign-out with tokens in main memory. Advisory QA and security reviews applied. CR-003 records 16 decisions for the TD |
| 2026-11-10 | Builder | PR #11 amended per CR-004: owner-only resets of users holding `users.manage` (R-032 closed), exactly one active owner, audited ownership transfer, break-glass owner recovery code (sealed in the recovery kit under the install passphrase, Argon2id hash in `owner_recovery`, migration 0003; reset or transfer, every use audited), desktop setup passphrase and one-time code screen, owner reset form, `recovery-kit` command. CR-003 decision recorded. R-033 (installer flake) monitored. Coverage below 70% accepted for Gate 1 (`13` §1). Merged the amended 1.3 branch in (no rebase) |
| 2026-11-10 | TD clarification (CR-004) | Licensing, recorded and **not built**: v1 is local only, one device and one owner account per store. Device lock and unlock use the hashed multi-component fingerprint (MAC hashed as one component, 2-of-N match, manual override; ADR-012, ADR-021, D-016); there is no raw-MAC binding. The license panel is a separate vendor tool (Phase 9); no telemetry, no remote kill |
| 2026-11-10 | Builder | PR #10 installer job failed: Electron's Node (BoringSSL) has no Argon2 (`ERR_CRYPTO_ARGON2_NOT_SUPPORTED`). Stopped and reported (CLAUDE.md §8). Principal chose `@noble/hashes`; **ADR-027** added; the kit KDF moved to it (2.4.0, pinned, bundled) with an OpenSSL known-answer test |
| 2026-11-17 | Builder | Final TD rulings implemented on the 1.4 branch: single-use owner recovery code (new code sealed into a new kit on each use), wrong transfer passwords count toward lockout, kit-move prompt, new owner may change the old owner's role. ADR-027 confirmed. TD waived the merge gate; from now on the Principal directs. Root `PROGRESS.md` added as the resume file |
| 2026-11-17 | Builder | PR #8 merged (`67eb130`), PR #10 merged (`3931187`), PR #11 merged (`5395c37`), each after green CI on its exact head. Gate 1 code complete on `main`. Slice 2.0 (ops channel, app shell, company settings) opened |
| 2026-11-17 | Builder | Slice 2.1 roles: Admin/Manager/Seller/Delivery and custom roles, hidden Admin, Manager limits, own-password change, Users/Roles/My password screens, migration 0004. PR #13 (2.0) CI blocked by new picomatch advisory GHSA-fc5q-39xc-vjpf (dev-only, no fix); exception needs the Principal's approval |
| 2026-11-17 | Builder | Slice 2.2 catalog: categories, units, products, soft delete when unused, migration 0005, Catalog screen. Audit gate exception approved by the Principal (R-034) on the 2.0 branch |
| 2026-11-17 | Builder | Slice 2.3 inventory: append-only movements, no negative stock under races, moving average cost, low stock, Inventory screen, migration 0006 |
| 2026-11-17 | Builder | Slice 2.4 POS: server-priced sales per 05 §2/§4, numbering D-019, stock in the same transaction, discount limits, returns, invoice template (item F), migration 0007. PR #13 (2.0) merged `c42d64e`; PR #14 (2.1) CI green |
| 2026-11-18 | Builder | Slice 2.5 CRM: customers, segments, interactions, follow-ups, purchase history, loyalty, POS picker; personal data AES-256-GCM at rest (HKDF from the backup key), blind phone index; migration 0008. PR #15 (2.2) merged `0596c55` |
| 2026-11-17 | Builder | **R-033 recurred** on `main` `5395c37` (installer setup exit 3) and in a 2.0 integration run: `mongod --version` exceeded the 15 s probe on a cold runner. Probe now 60 s with one retry (test added); fixed on the 2.0 branch, merged to `main` with it |
| 2026-11-18 | Builder | Slice 2.6 dashboard and employee KPIs opened as PR #19 (`slice/2.6-dashboard`, head `36bd876`): summary tiles, 7-day and top-product SVG charts, employee KPIs over a date range, Manager cannot see the Admin, Seller 403 |
| 2026-11-18 | Builder | Slice 2.7 attendance opened as PR #20 (`slice/2.7-attendance`, head `1e8a2e8`, stacked on #19): `AttendanceDevicePort` boundary, machine log import, links, in-app clocking, day summaries, migration 0009, dashboard attendance totals. No live device adapter |
| 2026-11-18 | GitHub Actions | Billing/minutes block: CI jobs on `main` and the slice branches did not start ("recent account payments have failed or your spending limit needs to be increased"). ADR-028 (local `npm run gate`) accepted by the Principal. R-035 opened |
| 2026-12-07 | Builder (OpenCode) | Read-only state audit. `origin/main` `f882105`; #19 MERGEABLE, #20 CONFLICTING (stacked); repo observed PUBLIC; Actions available again (dispatch run `47917812359` on `main` started, in progress). `npm test` on the 2.6 head: 22 files, 291 tests. Audit written to `handoff/STATE-AUDIT-2026-12-07.md` |
| 2026-12-07 | Builder (OpenCode) | Documentation reconciliation: resume pointer to `PROGRESS.md`, current state, open PRs, visibility/Actions discrepancies, 2.6/2.7 audit findings. Docs only; no business logic |
