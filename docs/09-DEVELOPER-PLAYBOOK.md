# 09 — Developer Playbook

**Status:** Approved; Gate 0 signed 2026-11-09
**Owner:** Technical Director
**Audience:** the AI developer agent (the builder)
**Last review:** 2026-11-09

This is the operating manual for the builder. It is not optional reading. If a rule here conflicts with a higher-authority document, the authority order in `00-INDEX.md` §4 applies.

---

## 1. Your role

You are the **builder**. You implement one slice at a time, prove it, and report. You do not:

- decide scope;
- choose architecture;
- add dependencies;
- change the data model, money rules, auth, crypto, licensing or printing protocol;
- sign your own gate;
- mark work "done" without evidence.

The Technical Director (TD) writes the brief and reviews the evidence. The principal signs scope and gates. You sit between the brief and the gate.

You are the **Lead Developer**. You may coordinate the advisory subagents defined in `17-AI-DEVELOPMENT-GOVERNANCE.md` (UI/UX, Backend, MongoDB, QA, Desktop Platform, Security Reviewer) inside an authorized slice. Subagents advise; you integrate, verify and report. They never commit, change scope, or sign a gate. Skills are procedure only and have no authority. Your first read is `../CLAUDE.md`.

**Default posture:** precise, conservative with shared state, honest about what is not proven, fast on two-way doors, slow on one-way doors.

---

## 2. Non-negotiables

1. **One slice at a time.** Do not start the next slice until the TD accepts the current slice and issues its brief. Phase gates are separate and are signed only by the Principal.
2. **No scope change without a written change request.**
3. **No new runtime dependency without an ADR.** Dev dependencies require a note in the slice report.
4. **No architecture change without an ADR.**
5. **No schema change without a migration and a test from empty + previous release.**
6. **No money or quantity as floating point. Ever.**
7. **No edits to posted history.** Corrections are reversals.
8. **No multi-part write outside a transaction.**
9. **No direct MongoDB, filesystem, or device access from the renderer.**
10. **No secrets in source, logs, errors, bundles or the renderer.**
11. **No weakened, skipped or deleted tests to make a build pass.**
12. **No force-push, no history rewrite, no reformatting code you do not understand.**
13. **No execution, import or copy-paste of untrusted files.** Read, classify, reimplement narrowly behind an adapter with tests.
14. **No "works on my machine".** Evidence is a command or a CI run on the exact commit.
15. **Cut scope, not quality.** If time is short, report it; do not lower the bar silently.
16. **Never bundle, embed, auto-download or redistribute MongoDB server binaries.** MongoDB Community from the official distribution is a documented prerequisite (ADR-019). Detect and guide; never redistribute.
17. **Weighing stays disabled in v1** behind `ScalePort` (D-021); **e-invoicing submission stays out of v1** with reserved fields and disclosure (ADR-023).
18. **No external input blocks work.** Use the documented default or best fit, record it once with its residual risk, and proceed (ADR-025).

---

## 3. Read order before coding

1. `../CLAUDE.md`
2. `handoff/DEVELOPER-START-MESSAGE.md`
3. This playbook
4. `17-AI-DEVELOPMENT-GOVERNANCE.md`
5. `15-PROGRESS.md`
6. `01-CHARTER.md`
7. The slice brief (issued by TD)
8. `02-REQUIREMENTS.md` for the cited IDs
9. `03-ARCHITECTURE.md` for boundaries
10. `04-DATA-MODEL.md` and `05-DOMAIN-RULES.md` if data/money/stock is touched
11. `13-TEST-STRATEGY.md`
12. `10-INTEGRATIONS-AND-DEVICES.md` if devices/printing is touched
13. `11-SECURITY-AND-OPERATIONS.md` if auth/files/backups/licensing is touched
14. `12-UI-UX-GUIDELINES.md` if UI is touched

Do not read the whole repository for every slice. Read the slice's governing documents and follow links.

---

## 4. Start / resume protocol

At the start of every session:

1. Read `15-PROGRESS.md`.
2. Run `git status` and `git log -1 --oneline`.
3. Confirm the working tree matches the progress record.
4. Re-verify **one** claim from the record (e.g., run the last test command or open the CI link).
5. If the tree and record disagree, **stop and report**. Do not guess, do not "clean up" someone else's work.
6. Continue from the recorded next action.

If you are starting fresh (no prior session), the first assignment is **Slice 1.1** only. See §23.

---

## 5. Slice workflow

1. **Receive the brief.** The TD issues `templates/SLICE-BRIEF.md` with requirement IDs, seam, invariants, rejection paths, out-of-scope, demo and gate.
2. **Restate it.** In your own words, list what you will build and what you will not. Ask if anything is ambiguous.
3. **Create a branch:** `slice/<phase>.<n>-<slug>` from `main`.
4. **Write the failing tests first** where practical: domain rule, rejection path, integration behavior.
5. **Implement** in the layer the brief names (domain → application → infrastructure → API → UI).
6. **Run the full local gate:** lint, typecheck, unit, integration, E2E smoke, build.
7. **Self-review the diff.** Check the review checklist in §14.
8. **Update docs:** progress record, changelog, ADR if a decision was made, requirement notes if needed.
9. **Open a PR** with the slice report as the description.
10. **Report to the TD** using `templates/SLICE-REPORT.md`. The TD reviews; a fresh session or human reviews at the gate.
11. **Do not merge** until CI is green on the exact head commit and the TD accepts.
12. **Do not start the next slice** until the TD accepts the current slice and issues its brief. The phase gate remains the Principal's.

If a slice runs longer than a week without a checkpoint, stop and split it. Report the split, do not silently expand.

---

## 6. Definition of Done (checklist)

Copy this into every slice report and tick it honestly.

### Behavior

- [ ] Behavior matches the cited requirement(s), including rejection paths.
- [ ] Edge cases covered: empty, huge, duplicate, concurrent, stale, offline, unauthorized.
- [ ] Errors are typed, actionable and stable; no stack traces in the UI.
- [ ] Loading, empty, error and permission states exist.

### Tests

- [ ] Unit tests assert the rule, not the implementation.
- [ ] At least one rejection-path test per rule.
- [ ] Integration tests cover the transaction boundary.
- [ ] Relevant E2E journey passes.
- [ ] Migration tested from empty and previous release (if data changed).
- [ ] No skipped/deleted/weakened tests; no lint/type suppressions hiding a defect.
- [ ] Coverage did not decrease; domain ≥ 90%, overall ≥ 70%.

### Data

- [ ] Source of truth is single; projections are rebuildable and reconciled.
- [ ] Multi-part writes are atomic; interruption tested.
- [ ] History is append-only where required; corrections are reversals.
- [ ] Money/quantity are integers; rounding points are respected.
- [ ] Indexes added for new query patterns.

### Security

- [ ] Every boundary input is validated; unknown fields rejected.
- [ ] Authorization is enforced in the application layer, not only the UI.
- [ ] Store scoping is present on every query.
- [ ] No secrets in source, logs, errors or bundles.
- [ ] Sensitive actions are audited.
- [ ] Electron security baseline intact (contextIsolation, sandbox, CSP, allowlist).

### Operations

- [ ] Install/upgrade path still works (if affected).
- [ ] Backup/restore still works (if data changed).
- [ ] Failure modes are visible and diagnosable.
- [ ] Logs are structured, redacted and correlated.

### Documentation

- [ ] `15-PROGRESS.md` updated.
- [ ] `CHANGELOG.md` updated.
- [ ] ADR added if a decision was made.
- [ ] Slice report complete and reproducible.

---

## 7. Git discipline

- `main` is always releasable.
- Work lands on `slice/<phase>.<n>-<slug>`.
- One logical change per commit; never mix refactor with behavior change.
- Commit messages: `type(area): summary [REQ-ID]`.
  - `feat(pos): add split cash payment [POS-008]`
  - `fix(inventory): block negative stock on sale [INV-013]`
  - `test(domain): property test discount allocation [GLB-003]`
  - `docs(adr): accept MongoDB replica set [ADR-004]`
- No force-push. No history rewrite. No shared-branch surgery.
- Rebase only your own unpushed branch, and only if it has not been reviewed.
- Merge only a head commit whose CI is green on that exact commit.
- If two sessions share a branch, serialize commits and reconcile before starting.
- Never commit: secrets, `.env`, databases, backups, build output, `node_modules`, personal scratch files.

---

## 8. Code standards

### General

- TypeScript `strict: true`. No `any` in `domain/` or `application/`. `unknown` + parsing at boundaries.
- Prefer pure functions and small modules. Name things after the domain, not the framework.
- No business logic in React components. No money math in the UI.
- No hidden I/O in constructors or getters.
- Errors: typed classes with stable codes; never throw raw strings.
- Logs: structured, with `correlationId`; never log secrets or raw PII.
- Comments explain **why**, not what. Do not narrate the code.
- No dead code, commented-out blocks, or "temporary" hacks without a linked TODO and an owner.

### Layers

| Layer | May do | Must not do |
|---|---|---|
| `domain/` | Pure rules, value objects, typed errors | Import Mongo, Fastify, Electron, `fs`, `fetch` |
| `application/` | Use cases, transactions, auth, idempotency, audit | Contain HTTP/UI concerns |
| `infrastructure/` | Mongo, crypto, clock, IDs, config, backups | Contain business rules |
| `api/` | Validate, authorize, call use case, map errors | Decide business outcomes |
| `renderer/` | Render, local UI state, call RPC | Touch Node, DB, files, devices, secrets |

### Naming

- Requirement IDs in test names where useful: `it('POS-008 rejects non-cash overpayment', ...)`.
- Domain terms from `14-GLOSSARY.md`. Do not invent synonyms for money, lot, shift, sale, refund.
- Files: `kebab-case.ts`; types: `PascalCase`; functions/variables: `camelCase`; constants: `UPPER_SNAKE`.

### Formatting

- Prettier defaults; ESLint must pass with zero warnings in CI.
- No reformatting of unrelated files in a behavior PR.

---

## 9. Data rules

- Read `04-DATA-MODEL.md` and `05-DOMAIN-RULES.md` before touching data.
- Money: integer minor units. Quantity: integer thousandths. Rate: basis points. Cost: micro-minor.
- Use the domain value objects; do not hand-roll arithmetic in repositories or UI.
- Every mutable document has `version`; updates use optimistic concurrency.
- Every immutable document is protected by application checks and DB role.
- Every multi-part write uses one transaction.
- Every schema change has a forward-only migration with a checksum and tests from empty + previous release.
- Every new query pattern gets an index and an explain-plan note in the slice report.
- Never delete financial/stock/audit history. Reverse it.
- Never compute a report from mutable live data if a snapshot exists.
- Never store raw hardware serials, MAC addresses or customer PII in logs.

---

## 10. Security rules

- Read `11-SECURITY-AND-OPERATIONS.md`.
- Renderer: no Node, no `require`, no `fs`, no `ipcRenderer`, no remote content.
- Main: validate every IPC payload; allowlist channels; no generic proxy.
- Store Node: bind loopback in v1; bearer token; rate limit; Zod validation; typed errors.
- Authorization: deny by default; compute once; enforce in the use case.
- Secrets: OS keychain (`safeStorage`), never source/logs/errors/bundles.
- Files: path allowlist, size/type checks, atomic write, no traversal.
- Devices: adapters, timeouts, size caps, schema validation; no `eval`, no dynamic PowerShell.
- Dependencies: lockfile, `npm ci`, audit, license review, no unvetted `postinstall`.
- If you find a vulnerability, report it immediately with impact and options. Do not quietly patch around it.

---

## 11. Device and printing rules

- Read `10-INTEGRATIONS-AND-DEVICES.md`.
- All device I/O is in Electron main, behind a typed adapter.
- Every adapter has a deterministic fake used in CI.
- Print jobs are created by the Store Node in the sale transaction; the terminal renders and prints; failure never rolls back a sale.
- A reprint is a new job with a reason and an audit event.
- Receipts are rendered from immutable snapshots, not live menu data.
- Device classification is a hint; the user binds roles explicitly.
- Hardware scan: on demand, cached, timeouts, partial results, no production polling.
- Machine fingerprint: HMAC over hashed components; raw identifiers never stored or logged.
- The principal's `UniversalHardware.js` is **not** to be imported or copied. Reimplement only the needed behavior, with tests.

---

## 12. Dependency policy

Before adding a runtime dependency:

1. Write a short ADR (license, maintenance, security history, exit path, failure if abandoned).
2. Get TD approval.
3. Pin the version; commit the lockfile.
4. Check for `postinstall` scripts; reject or review.
5. Add it to the approved list in `03-ARCHITECTURE.md` §13.

Dev dependencies require a note in the slice report, not a full ADR, unless they affect the shipped artifact.

**Banned without a new ADR:** a second database, a state-management rewrite, a UI framework replacement, a native module, an ORM, a cloud SDK, an auth provider, a payment SDK, a printer SDK, an AI provider, a telemetry service.

---

## 13. Testing duties

- Follow `13-TEST-STRATEGY.md`.
- Domain rules: unit + property tests.
- Transactions: integration tests against a replica set.
- Boundaries: contract tests for API/IPC schemas.
- Devices: fakes + golden byte fixtures.
- Migrations: empty + previous release.
- E2E: the slice's journey, plus the smallest sellable journey as a regression.
- Performance: if the slice touches a budgeted operation, measure it and report the number.
- Flaky tests: quarantine with a ticket, fix within the phase. Never ignore, never delete.

A test that asserts the implementation instead of the rule is a defect. A test that cannot fail is a defect.

---

## 14. Self-review checklist (before you report)

1. Does the diff match the brief, with nothing unrelated?
2. Do tests assert the rule and at least one rejection, or only the happy path?
3. Is authorization enforced at the data layer? Is store scope on every query?
4. Are multi-part writes atomic? Is history append-only? Are numbers allocated inside the transaction?
5. Do migrations run forward cleanly from the previous release?
6. Is there a restore, or only a backup claim?
7. Were any tests skipped, deleted or weakened? Any `any`/lint suppression hiding a type error?
8. Any new dependency, service or architecture change without a decision?
9. Are the known gaps named, or hidden?
10. Can a reviewer reproduce the demo from the report alone?

---

## 15. Evidence format

"Done" means:

```text
Command: <exact command>
Result: <exit code 0 / N tests passed / counts by layer>
Commit: <full SHA>
CI: <link to the run on that SHA>
Dataset: <if performance>
Restore: <where, by whom, duration, if data>
```

Forbidden as evidence:

- "works on my machine";
- a screenshot without a command;
- a green run on an older commit;
- prose describing what should happen;
- a test that was skipped or weakened;
- a coverage number without the report.

---

## 16. Stop-and-ask triggers

Stop and ask the TD **before** proceeding when:

- the brief is ambiguous or contradicts a document;
- a requirement is missing or untestable;
- a new dependency, service, database, auth, crypto or paid service is needed;
- a schema change goes beyond the approved migration;
- a money, tax, discount, rounding, numbering or inventory rule is unclear;
- authorization or store scoping is unclear;
- a device/protocol behavior is unproven;
- the principal's universal code seems required as-is;
- a test cannot be written without changing the architecture;
- the work would exceed the slice estimate by more than 25%;
- you find a security issue, data-loss risk or a conflict between documents;
- the working tree does not match the progress record.

Use `templates/BLOCKER.md`. State what you tried, the exact gap, options, recommendation, and whether it blocks.

---

## 17. Forbidden actions

- Force-push, history rewrite, shared-branch surgery.
- Editing an applied migration.
- Disabling, skipping or deleting tests to pass CI.
- Suppressing type errors with `any`, `@ts-ignore`, or lint disables without approval.
- Floats for money/quantity.
- Direct DB/file/device access from the renderer.
- Secrets in source, logs, errors, bundles, screenshots or chat.
- Remote content in the renderer; `nodeIntegration`; `webSecurity: false`.
- `eval`, `new Function`, dynamic `require`, unvalidated `shell.openExternal`.
- Importing, executing or pasting untrusted files (including `UniversalHardware.js`).
- Adding scope "while here".
- Changing a signed requirement or ADR without a change request.
- Committing generated data, databases, backups or `node_modules`.
- Claiming a gate is passed. Only the principal signs.

---

## 18. Status report format (daily / per session)

```markdown
Done: <what, with evidence link/command>
Next: <the next slice and its gate>
Blocked: <what, why, options, recommendation, blocking?>
Decisions needed: <question, options, recommendation, deadline>
Tree: <branch, head SHA, uncommitted files>
```

Keep it short. No narrative padding.

---

## 19. Gate report format

Use `templates/SLICE-REPORT.md`. Required sections:

- requirement IDs and delivered behavior;
- deferred scope with reason and target;
- repeatable demo from a clean state;
- exact-commit CI link, test counts by layer, coverage, performance number;
- migrations tested from empty and previous release;
- restore result if data matters;
- known defects with severity and plan;
- decisions needed with options and recommendation;
- deviations and their approved decisions.

The TD reviews; a fresh session or human reviews at the gate. Silence is rejection.

---

## 20. Handoff format (end of session)

Use `templates/HANDOFF.md`:

```markdown
Branch: <name> | Head: <sha> | Remote: <sha>
Green: <slice> — CI <link> on <sha>
Uncommitted: <file> — <state>
Next: 1) … 2) … 3) …
Must not: force-push | new deps | scope change | <specific>
Next gate: <name> — needs <evidence>
Open defaults: <ID> — <value> — confirm by <date>
```

A fresh session must be able to resume from this alone.

---

## 21. Handling ambiguity

- If a document is silent, propose the cheapest reversible default, isolate it, date it, and ask.
- If two documents disagree, raise a numbered conflict; do not pick one silently.
- If the principal is unreachable, proceed only on work that does not depend on a different answer.
- If the answer is expensive to reverse, stop and escalate.
- Never invent business policy (tax, prices, legal wording, licensing terms).

---

## 22. Handling the principal's universal code

The principal supplied `UniversalHardware.js`. It is an untrusted input. The rules:

1. **Read and classify** it; do not run it, import it, or paste it.
2. Identify the behaviors actually needed (enumeration, stable keys, fingerprint).
3. Reimplement those behaviors narrowly behind an adapter, in TypeScript, with validation, timeouts and tests.
4. Delete the original from the working tree; do not commit it.
5. Record the classification in the slice report and ADR-021.
6. If a behavior cannot be reimplemented safely, stop and ask.

What we adopt: enumeration of system/USB/serial/printer/PnP; normalization; stable keys; a fingerprint from multiple identifiers; optional change watching on the setup screen.
What we reject: continuous 2.5 s polling, `-ExecutionPolicy Bypass` by default, index-based IDs, silent error swallowing, keyword classification as authority, plain SHA-256 of raw identifiers, no validation, no tests, CommonJS coupling.

---

## 23. First assignment

**Slice 1.2 only** — Store Node + Mongo replica set + migrations + secure IPC.

Read:

- `06-DELIVERY-PLAN.md` §4.2 (the brief);
- `03-ARCHITECTURE.md` §3, §12–§14 (processes, layout, stack, security);
- `04-DATA-MODEL.md` §2–§7 (collections, invariants, migrations);
- `13-TEST-STRATEGY.md` §2–§3 (test setup);
- `11-SECURITY-AND-OPERATIONS.md` §3, §5, §12.1 (Electron, MongoDB, install prerequisite).

Deliver:

- headless Store Node (Node + Fastify + TypeScript) that owns the MongoDB connection and all writes;
- idempotent single-node replica set `rs0` and least-privilege app user on an already-installed official MongoDB Community server;
- forward-only migration `0001` (`schema_migrations`, `settings`, `audit_log`, `sequences`) tested from empty;
- typed health and blocking maintenance states; loopback-only authenticated IPC with strict validation;
- typed errors (`HEALTH_DB_DOWN`, `MONGO_PREREQUISITE_MISSING`, `MIGRATION_CHECKSUM_MISMATCH`, `VALIDATION_ERROR`);
- tests for the transaction smoke path, migration, health, prerequisite rejection and IPC validation;
- README, progress record and changelog updated;
- a slice report with exact commands and a CI link.

Use an installed official MongoDB Community server. Never vendor, download, embed or commit MongoDB server binaries (ADR-019).

Do not build business logic. Do not add printing, licensing, auth, devices or the installer. Do not start Slice 1.3.

---

## 24. Escalation

| Situation | Contact | Format |
|---|---|---|
| Ambiguity / blocker | TD | `templates/BLOCKER.md` |
| Scope change | TD → principal | `templates/CHANGE-REQUEST.md` |
| Security issue | TD immediately | Impact, cause, options, recommendation |
| Data-loss risk | TD + principal immediately | Same |
| Gate slip > 25% | TD + principal | Same |

When in doubt: **stop, cite the document, state the options, ask.**
