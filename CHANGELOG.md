# Changelog

All notable changes to this repository are recorded here.
Format: [Keep a Changelog](https://keepachangelog.com/en/1.1.0/).
This project uses phase/slice identifiers, not semantic versioning, until the first release.

## [Unreleased]

### Added
- `docs/17-AI-DEVELOPMENT-GOVERNANCE.md` — authority hierarchy, agent roster, skill roster, activation policy, TD↔Developer protocol, conflict resolutions.
- `CLAUDE.md` — Lead Developer operating contract.
- `.claude/agents/` — six advisory subagents: UI/UX, Backend, MongoDB, QA, Desktop Platform, Security Reviewer.
- `.claude/skills/` — ten project skills: electron, react-typescript, mongodb-driver, backend-api, pos-system, desktop-ui-ux, automated-testing, secure-application, desktop-packaging, git-workflow.
- ADR-024 — AI development governance and agent hierarchy.

### Changed
- `mongodb-mongoose-development` rejected in favor of `mongodb-driver-development` (official driver only, per ADR-002).
- Security Reviewer is advisory; gate review remains a fresh session or human.
- Progressive agent activation: no standing multi-agent system before application functionality exists.

Application code still begins with Slice 1.1 after Gate 0 sign-off.

## [0.1.0] — 2026-11-09 — Phase 0: Direction

### Added
- `README.md` — repository overview, document map, authority order, ground rules.
- `docs/00-INDEX.md` — reading order, document map, authority order, conflict process, lifecycle.
- `docs/01-CHARTER.md` — purpose, users, smallest sellable journey, success metrics, non-goals, profiles, assumptions.
- `docs/02-REQUIREMENTS.md` — ~110 requirements with IDs, acceptance and rejection paths, priorities, phase map.
- `docs/03-ARCHITECTURE.md` — Store Node + desktop client split, trust boundaries, API surface, sale transaction, print routing, deployment, invariants.
- `docs/04-DATA-MODEL.md` — collection catalog, conventions, invariants, transaction boundaries, projections, migrations, retention, fingerprint storage.
- `docs/05-DOMAIN-RULES.md` — money/tax/discount/payment formulas, recipes, FEFO, costing, movements, counts, transfers, waste, purchasing, ledger postings, shifts, worked examples.
- `docs/06-DELIVERY-PLAN.md` — phases, slice backlog, first three slice briefs, gate calendar, release criteria.
- `docs/07-DECISIONS.md` — 23 ADRs and 20 provisional defaults.
- `docs/08-RISK-REGISTER.md` — 27 risks with triggers, owners and resolve-by dates.
- `docs/09-DEVELOPER-PLAYBOOK.md` — builder workflow, non-negotiables, DoD, git/code/data/security/device rules, evidence format, stop rules.
- `docs/10-INTEGRATIONS-AND-DEVICES.md` — device ports, ESC/POS, receipt/kitchen/invoice printing, drawer, scanner, scale, payments, hardware discovery, fingerprint; classification of the supplied `UniversalHardware.js`.
- `docs/11-SECURITY-AND-OPERATIONS.md` — threat model, Electron hardening, DB roles, auth, audit immutability, licensing, privacy, backup/restore, install/upgrade, logging, incident response.
- `docs/12-UI-UX-GUIDELINES.md` — POS layout, keyboard map, states, money display, RTL, accessibility, screen inventory.
- `docs/13-TEST-STRATEGY.md` — test pyramid, invariants, integration/E2E/device/migration/performance/security tests, CI pipeline, evidence format.
- `docs/14-GLOSSARY.md` — shared vocabulary.
- `docs/15-PROGRESS.md` — current state, next actions, open defaults, constraints.
- `docs/16-GATE-0-REPORT.md` — Phase 0 deliverables, deferred scope, five principal decisions, sign-off checklist.
- `docs/templates/` — slice brief, slice report, ADR, blocker, change request, provisional default, handoff.
- `handoff/DEVELOPER-START-MESSAGE.md` — exact message to forward to the builder agent.
- `.github/pull_request_template.md` — PR evidence and checklist.
- `LICENSE`, `.gitignore`, `.gitattributes`.

### Decisions
- Store Node owns domain, writes and MongoDB; the Electron renderer never touches data or devices.
- MongoDB single-node replica set to enable multi-document transactions.
- Integer money/quantity/rates/costs; no floating point.
- Append-only financial and stock history; corrections are reversals; audit hash chain.
- Print jobs via outbox addressed to terminals.
- The supplied `UniversalHardware.js` is classified and **not adopted**; behavior is reimplemented narrowly (ADR-021).

### Open
- Gate 0 awaiting principal sign-off on five decisions (currency/tax, terminals, card payments, e-invoicing, licensing).
- Legal review required for MongoDB SSPL redistribution before the first paid sale (ADR-019, R-018).
- Printer, scale, card provider, e-invoicing, pilot and code-signing inputs pending.
