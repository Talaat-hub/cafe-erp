# 08 — Risk Register

**Status:** Approved; Gate 0 signed 2026-11-09
**Owner:** Technical Director
**Last review:** 2026-11-09

Every risk has an impact, likelihood, mitigation, owner, trigger and resolve-by date. A risk with no date is a wish. The register is reviewed at every gate.

**Scale:** Impact H/M/L; Likelihood H/M/L. `H/H` risks are escalated to the principal immediately.

---

## 1. Top risks

| ID | Risk | Impact | Likelihood | Mitigation | Owner | Trigger | Resolve by |
|---|---|---|---|---|---|---|---|
| R-001 | Single-node MongoDB replica set cannot be provisioned reliably on customer machines | H | M | Idempotent installer, health check, repair command, clean-VM tests, pilot | Builder + TD | Slice 1.2 | Gate 1 |
| R-002 | Printer/device fragmentation (models, code pages, Arabic, USB vs network) delays Phase 6 | H | M | Internal ESC/POS encoder, golden fixtures, supported-model list, adapter + fakes, pilot printers | Builder + TD | Slice 6.1 | Gate 6 |
| R-003 | Recipe data is wrong or missing, so stock and COGS are untrustworthy | H | H | Recipe validation, missing-recipe flag, onboarding checklist, manual stock mode, pilot audit | TD + Principal | Slice 3.2 | Gate 3 |
| R-004 | Scope explodes into a full ERP; nothing ships | H | H | Non-goals, change control, one slice per gate, trade-off script | TD + Principal | Any request | Ongoing |
| R-005 | Data is lost or a backup is never restored | H | M | Encrypted backups, pre-migration backup, timed restore drill on a different machine | Builder + TD | Slice 1.3 | Gate 1 |
| R-006 | Power loss or crash during a sale corrupts data | H | M | Mongo transactions, WAL, hard-kill fault injection, integrity check on startup | Builder | Slice 1.2 | Gate 2 |
| R-007 | Licensing is bypassed or pirated | M | M | Ed25519 signed license, fingerprint match, read-only expiry, legal terms | TD + Principal | Slice 9.1 | Gate 9 |
| R-008 | Windows code-signing certificate cost/SmartScreen blocks adoption | M | H | Budget decision, checksum-verified manual installers for pilots, disclose honestly | Principal | Gate 9 | Gate 9 |
| R-009 | Pilot needs multi-terminal at launch; architecture retrofit | H | M | Boundary reserved, Phase 9 spike, pilot contract states single-terminal v1, escalate early | TD + Principal | Pilot negotiation | Gate 9 |
| R-010 | Tax/e-invoicing rules change or apply to pilot customers | H | M | Configurable tax, reserved invoice fields, legal review, honest disclosure | Principal + TD | Gate 0 | Gate 9 |
| R-011 | Performance degrades with large catalog/history | M | M | Indexes, projections, benchmark datasets, performance gate | Builder | Slice 7.3 | Gate 7 |
| R-012 | Builder agent drifts: unapproved deps, scope, architecture, weakened tests | H | H | Playbook, stop rules, ADR gate, independent review, exact-commit evidence | TD | Every slice | Ongoing |
| R-013 | Timezone/DST/business-day bugs produce wrong daily totals | M | M | IANA tz, stored business date, tests around 04:00 and DST, no UTC-date grouping | Builder | Slice 5.3 | Gate 5 |
| R-014 | Money rounding or discount allocation drifts; ledger does not reconcile | H | M | Integer money, one rounding function, property tests, reconciliation at every gate | TD + Builder | Slice 2.2 | Every gate |
| R-015 | Arabic RTL rendering or printing is wrong | M | M | Real Arabic content tests, golden print fixtures, pilot review | Builder + Principal | Slice 6.1 | Gate 6 |
| R-016 | Supplier invoice matching is more complex than planned | M | M | Tolerance, manual approval, defer matching if needed | TD | Slice 4.3 | Gate 4 |
| R-017 | Pilot café is disrupted; staff reject the system | H | M | Training, parallel run, on-site support, rollback plan, champion user | Principal + TD | Gate 10 | Release |
| R-018 | MongoDB SSPL licensing blocks commercial redistribution | H | M | Legal review before first paid sale; do not bundle server; customer-installed pilot; alternative plan | Principal + legal | Gate 0 | Before first sale |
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
| — | — | — | None yet | — |

---

## 4. Review log

| Gate | Date | New risks | Closed risks | Notes |
|---|---|---|---|---|
| 0 | 2026-11-09 | Initial register; R-028 licensing renewal lockout | — | Gate 0 approved: 1A, 2A, 3A, 4C, 5C custom |
