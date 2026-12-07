# 08 — Risk Register

**Status:** Approved; Gate 0 signed 2026-11-09; Principal direction 2026-11-09 applied (R-002, R-010, R-018 and R-029 residual risk accepted); R-030 recorded at the Slice 1.2 review; R-036 recorded 2026-12-08 (dated dev-only audit exceptions)
**Owner:** Technical Director
**Last review:** 2026-12-08

Every risk has an impact, likelihood, mitigation, owner, trigger and resolve-by date. A risk with no date is a wish. The register is reviewed at every gate.

**Scale:** Impact H/M/L; Likelihood H/M/L. `H/H` risks are escalated to the principal immediately.

---

## 1. Top risks

| ID | Risk | Impact | Likelihood | Mitigation | Owner | Trigger | Resolve by |
|---|---|---|---|---|---|---|---|
| R-001 | Single-node MongoDB replica set cannot be provisioned reliably on customer machines | H | M | Idempotent installer, health check, repair command, clean-VM tests, pilot | Builder + TD | Slice 1.2 | Gate 1 |
| R-002 | Printer/device fragmentation (models, code pages, Arabic, USB vs network) delays Phase 6 | H | M | D-011 final baseline (generic ESC/POS 80/58, Epson TM-T20III reference), configurable profiles, internal encoder, golden fixtures, adapter + fakes, pilot printers; residual accepted 2026-11-09 | Builder + TD | Slice 6.1 | Gate 6 |
| R-003 | Recipe data is wrong or missing, so stock and COGS are untrustworthy | H | H | Recipe validation, missing-recipe flag, onboarding checklist, manual stock mode, pilot audit | TD + Principal | Slice 3.2 | Gate 3 |
| R-004 | Scope explodes into a full ERP; nothing ships | H | H | Non-goals, change control, one slice per gate, trade-off script | TD + Principal | Any request | Ongoing |
| R-005 | Data is lost or a backup is never restored | H | M | Encrypted backups, pre-migration backup, timed restore drill on a different machine | Builder + TD | Slice 1.3 | Gate 1 |
| R-006 | Power loss or crash during a sale corrupts data | H | M | Mongo transactions, WAL, hard-kill fault injection, integrity check on startup | Builder | Slice 1.2 | Gate 2 |
| R-007 | Licensing is bypassed or pirated | M | M | Ed25519 signed license, fingerprint match, read-only expiry, legal terms | TD + Principal | Slice 9.1 | Gate 9 |
| R-008 | Windows code-signing certificate cost/SmartScreen blocks adoption | M | H | Budget decision, checksum-verified manual installers for pilots, disclose honestly | Principal | Gate 9 | Gate 9 |
| R-009 | Pilot needs multi-terminal at launch; architecture retrofit | H | M | Boundary reserved, Phase 9 spike, pilot contract states single-terminal v1, escalate early | TD + Principal | Pilot negotiation | Gate 9 |
| R-010 | Tax/e-invoicing rules change or apply to pilot customers | H | M | Configurable tax, reserved invoice fields, honest café-facing disclosure, ADR-023 final (no tax-authority submission); residual accepted 2026-11-09 | Principal + TD | Gate 0 | Accepted 2026-11-09 |
| R-011 | Performance degrades with large catalog/history | M | M | Indexes, projections, benchmark datasets, performance gate | Builder | Slice 7.3 | Gate 7 |
| R-012 | Builder agent drifts: unapproved deps, scope, architecture, weakened tests | H | H | Playbook, stop rules, ADR gate, independent review, exact-commit evidence | TD | Every slice | Ongoing |
| R-013 | Timezone/DST/business-day bugs produce wrong daily totals | M | M | IANA tz, stored business date, tests around 04:00 and DST, no UTC-date grouping | Builder | Slice 5.3 | Gate 5 |
| R-014 | Money rounding or discount allocation drifts; ledger does not reconcile | H | M | Integer money, one rounding function, property tests, reconciliation at every gate | TD + Builder | Slice 2.2 | Every gate |
| R-015 | Arabic RTL rendering or printing is wrong | M | M | Real Arabic content tests, golden print fixtures, pilot review | Builder + Principal | Slice 6.1 | Gate 6 |
| R-016 | Supplier invoice matching is more complex than planned | M | M | Tolerance, manual approval, defer matching if needed | TD | Slice 4.3 | Gate 4 |
| R-017 | Pilot café is disrupted; staff reject the system | H | M | Training, parallel run, on-site support, rollback plan, champion user | Principal + TD | Gate 10 | Release |
| R-018 | MongoDB SSPL licensing blocks commercial redistribution | H | M | ADR-019 option (a) final: never bundle the server; official MongoDB Community distribution is a documented prerequisite; installer detects and guides; residual accepted 2026-11-09 | Principal | Gate 0 | Accepted 2026-11-09 |
| R-019 | Electron security misconfiguration exposes the machine or data | H | M | Hardening checklist, CSP, sandbox, contextIsolation, IPC validation, security review | Builder + TD | Slice 1.1 | Gate 1 |
| R-020 | Secret or private key leaks in the app bundle | H | L | No private keys in app, bundle scan, secret scan, safeStorage, rotation | Builder + TD | Every release | Every release |
| R-021 | Hardware fingerprint is unstable or privacy-invasive | M | M | Multiple identifiers, hashed components, 2-of-N match policy, no raw data, disclosure | TD | Slice 6.4 | Gate 9 |
| R-022 | PowerShell/AV/EDR blocks hardware scans or flags the app | M | H | Fixed non-interpolated scripts, on-demand only, graceful degradation, manual binding, vendor guidance | Builder + TD | Slice 6.4 | Gate 6 |
| R-023 | `systeminformation` or another dependency is abandoned/vulnerable | M | L | Pin version, audit, adapter boundary, fallback to native enumeration | TD | Slice 1.1 | Gate 6 |
| R-024 | Bus factor / AI session continuity loss | H | M | Progress record, handoff template, ADRs, tests, small slices | TD + Builder | Every session | Ongoing |
| R-025 | Customer PII handling is non-compliant | H | L | Data minimization, retention policy, anonymization, disclosure, legal review | Principal + TD | Gate 8 | Gate 10 |
| R-026 | Disk full or filesystem corruption stops the store | M | M | Pre-flight checks, thresholds, safe stop, backups, health alerts | Builder | Slice 1.3 | Gate 1 |
| R-027 | Auto-detected device is misclassified and the wrong printer is used | M | M | Classification is a hint only; explicit binding; test print; per-role config | Builder + TD | Slice 6.4 | Gate 6 |
| R-028 | 30-day lease renewal causes a false lockout, blocks sales, or creates support burden | H | M | Visible countdown, warnings at 7/3/1 days, read-only (not data lock), hashed multi-component fingerprint, principal manual override, renewal test on a clean VM | TD + Principal | Slice 9.1 | Gate 9 |
| R-032 | A manager could reset a peer manager's password and act as them | M | L | **Closed 2026-11-10 by restriction (not accepted)** (CR-003 item 10 as amended by CR-004): only the owner may reset the password or PIN of another user who holds `users.manage`; exactly one active owner per store; break-glass owner recovery code in the recovery kit | TD + Builder | Slice 1.4 | **Closed 2026-11-10** |
| R-031 | A recovery kit holding the raw backup key would let anyone with the kit and a backup read that backup | H | L | Closed by the passphrase-encrypted recovery kit (CR-002 item 3 as amended by CR-004): Argon2id-derived key + AES-256-GCM; the raw backup key is never written to the kit; the passphrase is set at setup, never stored on the machine, and required to restore; a wrong passphrase fails with `RECOVERY_KIT_PASSPHRASE_INVALID` and writes nothing | TD + Builder | Slice 1.3 | **Closed 2026-11-10 by mitigation (not accepted)** |
| R-033 | The CI installer job failed once on `3c50574` (setup exit 3, no provisioning log) and did not recur on later runs; an intermittent install failure would reach customers | M | L | Setup mirrors provisioning output to `%TEMP%\cafe-erp-setup.log`, and CI prints it on failure. **Monitored:** if it recurs, the builder stops and reports to the TD before Gate 1 (CR-004) | Builder + TD | Slice 1.4 | **Cause found and fixed 2026-11-17**: it recurred on `main` `5395c37` (setup exit 3, `provision.log`: "MongoDB Server was found but its version could not be read") and in an integration run. `mongod --version` on a cold runner (first start of the 160 MB binary, antivirus scan) exceeded the 15 s probe timeout. The probe now allows 60 s and tries twice; a unit test covers the retry. Monitored until three green installer runs |
| R-034 | New advisory GHSA-fc5q-39xc-vjpf: `picomatch` ≤ 4.0.7 ReDoS, high, no patched version. Dev/build tooling only (vite, vitest); the shipped app's dependencies audit clean | L | L | CI gate `scripts/audit-check.mjs` fails on any high/critical advisory except a dated, reasoned entry in `audit-exceptions.json`; production dependencies never get an exception. This entry expires 2026-12-17 and is re-reviewed then | Builder | 2026-12-17 | **Accepted (Principal 2026-11-17)** |
| R-035 | GitHub Actions minutes exhausted (2026-11-18): installer-on-clean-machine and two-machine restore drill are not run on merges while CI is down | M | M | ADR-028 local gate on the exact head; both jobs run on `main` at the first CI run after the reset and failures are fixed before new work | Builder | CI reset | **Open** |
| R-036 | New dev-only advisories (2026-12-08): `cross-spawn` 7.0.6 command/argument injection on Windows (critical/high, via eslint, electron-builder, node-gyp) and `tar` 7.5.22 archive/symlink issues (high, via electron-builder). No patched 7.x `tar`; patched line is 8.x (major) and electron-builder pins 7.x | M | L | CI gate fails on any high/critical advisory except a dated, reasoned entry in `audit-exceptions.json`; production dependencies never get an exception and `npm audit --omit=dev` is clean. Build tooling spawns fixed tool paths with trusted arguments and extracts build-pipeline archives only. Entries expire 2027-01-07, then re-reviewed or the tooling is upgraded | Builder | 2027-01-07 | **Accepted (Principal 2026-12-08)** |
| R-029 | Weighing is disabled in v1; cafés that sell by weight cannot use the product until a scale protocol is chosen and tested | M | M | `ScalePort` adapter boundary, fake scale with recorded frames, per-café enablement only after a real-hardware test; disclose at demo; residual accepted 2026-11-09 | TD + Principal | Slice 6.x | Accepted 2026-11-09 |
| R-030 | Provisioning and migration credentials are readable by the interactive desktop user until Slice 1.3 | M | L | Owner-only ACL files, no secrets in the renderer/logs/support bundle, credentials limited to provisioning and migration; Slice 1.3 introduces a dedicated Windows service account, moves provisioning secrets to the recovery kit and gives the desktop user only `client.json` (ADR-026) | Builder + TD | Slice 1.2 | Slice 1.3 |

---

## 2. Escalation rules

Escalate to the principal immediately when:

- a risk becomes `H/H`;
- a one-way door changes (data model, money, tenancy, licensing, deployment);
- a legal/compliance question appears (tax, e-invoicing, SSPL, privacy);
- a gate slips by more than 25%;
- a security finding is critical/high;
- the pilot reports data loss or wrong money.

Escalation format:

```markdown
Impact: <what is affected, in business terms>
Cause: <the technical or planning cause>
Options: A) <cost/consequence> B) <cost/consequence>
Recommendation: <option + why>
Decision needed by: <date>
```

---

## 3. Risk acceptance

A risk may be accepted only in writing by the principal, with:

- the residual risk stated in plain language;
- the mitigation that remains;
- the review date.

Accepted risks are listed here:

| ID | Accepted by | Date | Residual risk | Review |
|---|---|---|---|---|
| R-002 | Principal (direction 2026-11-09) | 2026-11-09 | Generic ESC/POS 80/58 with the TM-T20III reference and configurable profiles may not cover every café printer; Arabic and 58 mm behaviour must still be proven on real hardware in Phase 6 | Gate 6 |
| R-010 | Principal (direction 2026-11-09) | 2026-11-09 | A café with a legal e-invoicing obligation needs a separate solution; v1 does not submit to the tax authority and discloses this | Gate 9 |
| R-018 | Principal (direction 2026-11-09) | 2026-11-09 | Requiring the official MongoDB distribution lowers but does not remove the SSPL risk; no server is bundled and no legal-review gate remains | Before first paid sale |
| R-029 | Principal (direction 2026-11-09) | 2026-11-09 | Weighed sales are unavailable in v1; cafés that need scales must wait for a tested protocol and per-café enablement | Gate 6 |

An accepted residual risk is not re-escalated at every gate. Escalate again only if new facts change the impact or likelihood, or if a customer requirement makes the residual unacceptable.

---

## 4. Review log

| Gate | Date | New risks | Closed risks | Notes |
|---|---|---|---|---|
| 0 | 2026-11-09 | Initial register; R-028 licensing renewal lockout | — | Gate 0 approved: 1A, 2A, 3A, 4C, 5C custom |
| — | 2026-11-09 | R-029 scale disabled in v1 | R-010, R-018 accepted (residual); R-002 and R-029 residual accepted | Principal direction: default-driven delivery (ADR-025); D-011 and D-008 final; ADR-019 and ADR-023 accepted; no external inputs will arrive |
| — | 2026-11-09 | R-030 credential custody until Slice 1.3 | — | Slice 1.2 review (ADR-026): interim owner-only ACL files accepted for the Gate-1 skeleton; closed by the Slice 1.3 service account |
