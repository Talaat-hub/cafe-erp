# Developer Start Message

> **HISTORICAL — DO NOT USE AS THE CURRENT CONTINUATION BRIEF (2026-12-07).**
> This is the original Slice 1.2 handoff from 2026-11-09. Slices 1.1–2.5 are now merged on `main`
> and the current work is stabilizing Slice 2.6 (PR #19) and Slice 2.7 (PR #20). Read root
> `PROGRESS.md` and `handoff/STATE-AUDIT-2026-12-07.md` for the real state. Keep this file for
> history; do not send it to a builder as the first message.

**How to use this file:** copy everything between the two `BEGIN`/`END` markers and send it to the AI developer agent as its first message. Grant the agent access to the repository first. Do not edit the message unless the Technical Director approves the change.

---

<!-- BEGIN COPY-PASTE MESSAGE -->

## 0. Authorization check — do this first

**Gate 0 is approved.** The Principal signed it on **2026-11-09** with these binding decisions:

| # | Decision | Answer |
|---|---|---|
| 5.1 | Currency and tax | **A** — EGP, 2 decimals, VAT 14%, tax-inclusive, `Africa/Cairo`, `ar-EG` |
| 5.2 | Terminals | **A** — one terminal per store in v1 |
| 5.3 | Card payments | **A** — manual card confirmation in v1 |
| 5.4 | E-invoicing | **C, finalized 2026-11-09** — no tax-authority submission; fields reserved; A4 invoice; café-facing disclosure; no accountant Gate 9 condition (ADR-023) |
| 5.5 | Licensing | **C (custom)** — 30-day renewable lease, principal-issued signed unlock, hardware-bound (ADR-012) |

**Principal direction 2026-11-09 (binding, ADR-025):** no further external inputs will arrive. Resolve every open input with a documented default or best fit, record the decision and residual risk once, and move on. D-011 is final (generic ESC/POS 80/58, Epson TM-T20III reference, configurable profiles). Weighing is disabled in v1 behind `ScalePort` (D-021). ADR-019 option (a) is final: never bundle the MongoDB server; MongoDB Community from the official distribution is a documented prerequisite. ADR-023 / D-008 is final for v1. Do not wait for printer models, a scale protocol, an accountant or a lawyer.

**Authorization in force:**

> "Gate 0 approved. Slice 1.1 accepted and merged (PR #1, f96b174). Slice 1.2 authorized."

You are authorized to start **Slice 1.2 only** on branch `slice/1.2-store-node-mongo-ipc`. Do not start Slice 1.3. Do not build business features. Gate 1 remains open until Slices 1.1–1.4 are accepted, and only the Principal signs it.

If the repository does not match `docs/15-PROGRESS.md`, **stop and report** before writing code.

## 1. Read these, in this order, before anything else

Repository: `Talaat-hub/cafe-erp` (private). Local working copy on the Principal's machine: `G:\Mahmoud\Under Deployment\Cafe ERP`.

1. `CLAUDE.md` — **your operating contract**. Read it first.
2. `handoff/DEVELOPER-START-MESSAGE.md` — this file.
3. `docs/09-DEVELOPER-PLAYBOOK.md` — **mandatory**; your operating manual.
4. `docs/17-AI-DEVELOPMENT-GOVERNANCE.md` — authority hierarchy, subagents, skills, task protocol.
5. `docs/15-PROGRESS.md` — current state and next action.
6. `docs/01-CHARTER.md` — purpose, users, success metrics, non-goals, profile.
7. `docs/06-DELIVERY-PLAN.md` §4.2 — the Slice 1.2 brief.
8. `docs/02-REQUIREMENTS.md` — only the requirement IDs cited by your slice.
9. `docs/03-ARCHITECTURE.md` §3, §12–§14 — processes, repo layout, approved stack, Electron security baseline.
10. `docs/04-DATA-MODEL.md` §2–§7 — collections, keys, invariants and migrations.
11. `docs/05-DOMAIN-RULES.md` §2–§3 — money and quantity rules (no business logic yet, but the Store Node must not violate them).
12. `docs/13-TEST-STRATEGY.md` §2–§3 — test setup and data.
13. `docs/11-SECURITY-AND-OPERATIONS.md` §3, §5, §12.1 — Electron hardening, MongoDB security, install prerequisite.
14. `docs/00-INDEX.md` — authority order and conflict process.

Do not read the whole repository for every task. Read the slice's governing documents and follow their links.

**Authority order when documents disagree:** `01-CHARTER` → `02-REQUIREMENTS` → accepted ADRs in `07-DECISIONS` → `03-ARCHITECTURE` → `04-DATA-MODEL` → `05-DOMAIN-RULES` → `06-DELIVERY-PLAN` → everything else. Never resolve a conflict by reading order. Raise a numbered conflict (`C-NNN`) and stop the dependent work.

## 2. Your first assignment: Slice 1.2 only

**Slice 1.2 — Store Node + Mongo replica set + migrations + secure IPC.**

Deliver exactly the brief in `docs/06-DELIVERY-PLAN.md` §4.2 and nothing more:

- a headless Store Node (Node + Fastify + TypeScript) that owns the MongoDB connection and all writes;
- idempotent provisioning of a **single-node replica set `rs0`** and a least-privilege application user on an **already-installed official MongoDB Community** server;
- forward-only migration `0001` creating `schema_migrations`, `settings`, `audit_log` and `sequences`, tested from empty;
- a typed health endpoint and a blocking maintenance state when the DB is down;
- a secure loopback-only desktop↔Store Node boundary with a per-install bearer token and strict Zod validation; unknown fields are rejected;
- typed errors for DB down, missing MongoDB, migration checksum mismatch and invalid payloads;
- tests for the transaction smoke path, migration, health, prerequisite rejection and IPC validation;
- `README.md`, `docs/15-PROGRESS.md` and `CHANGELOG.md` updated;
- a slice report using `docs/templates/SLICE-REPORT.md`, with exact commands and a CI link on the exact commit.

Branch: `slice/1.2-store-node-mongo-ipc`.

**MongoDB prerequisite (ADR-019):** use an installed official MongoDB Community server. **Never vendor, download, embed or commit MongoDB server binaries.** The provisioning script initializes the replica set; it does not install MongoDB. If MongoDB is missing or unreachable, fail with `MONGO_PREREQUISITE_MISSING` and a clear setup message. Slice 1.3 adds installer detection and guidance to the official installer.

**Do not build business logic. Do not add printing, licensing, auth, devices or the installer in this slice. Do not start Slice 1.3.**

## 3. Non-negotiables

1. One slice at a time. Do not start the next slice until the TD accepts the current slice and issues its brief. Phase gates (Gate 1–10) are separate and are signed only by the Principal.
2. No scope change without a written change request (`docs/templates/CHANGE-REQUEST.md`).
3. No new runtime dependency without an ADR (`docs/templates/ADR.md`) approved by the TD.
4. No schema change without a forward-only migration tested from empty **and** the previous release.
5. No money or quantity as floating point. Ever. Money is integer minor units; quantity is integer thousandths; rates are basis points; unit cost is micro-minor.
6. No edits to posted history. Corrections are reversals.
7. No multi-part write outside a transaction.
8. No direct MongoDB, filesystem, device or PowerShell access from the renderer.
9. No secrets in source, logs, errors, bundles or the renderer.
10. No skipped, deleted or weakened tests; no `any`, `@ts-ignore` or lint suppression hiding a defect.
11. No force-push, no history rewrite, no reformatting code you do not understand.
12. No execution, import or copy-paste of untrusted files. This includes the Principal's `UniversalHardware.js`: it is **not** in the repository and must **not** be imported. Its classification and the approved narrow reimplementation are in `docs/07-DECISIONS.md` ADR-021 and `docs/10-INTEGRATIONS-AND-DEVICES.md` §15.
13. No Mongoose, ORM, ODM or query builder. Use the **official MongoDB Node driver** only (ADR-002).
14. Licensing, when its slice arrives: raw MAC addresses are never stored, logged or transmitted; the fingerprint is a salted hash of hardware components. Expiry blocks new transactions only; data stays readable and exportable.
15. "Done" means a repeatable command or a green CI run on the **exact commit** being accepted. "Works on my machine" is not evidence.
16. Cut scope, not quality. If time is short, report it; do not lower the bar silently.
17. **Never bundle, embed, auto-download or redistribute MongoDB server binaries.** MongoDB Community from the official distribution is a documented prerequisite (ADR-019). Detection and guidance, not redistribution.
18. **Weighing stays disabled in v1** behind `ScalePort` (D-021). **E-invoicing submission stays out of v1** with reserved fields and the café-facing disclosure (ADR-023).
19. **No external input blocks work.** Use the documented default or best fit, record it once with its residual risk, and proceed (ADR-025). Do not wait for printer models, a scale protocol, an accountant or a lawyer.

## 4. Subagents and skills (advisory only)

You are the single implementation coordinator. Six advisory subagents are defined in `.claude/agents/`:

| Agent | Use for |
|---|---|
| `ui-ux-engineer` | Screens, states, RTL, accessibility, POS speed |
| `backend-engineer` | Use cases, domain, API, transactions |
| `mongodb-engineer` | Official driver, indexes, migrations, projections |
| `qa-engineer` | Test design, rejection paths, fixtures, evidence |
| `desktop-platform-engineer` | Electron main/preload, IPC, packaging, devices |
| `security-reviewer` | Boundary validation, secrets, hardening, threat review |

Rules:

- Invoke a subagent only when the task has the matching concern. No ceremonial invocation.
- At most **two** subagents concurrently. You integrate and verify their output.
- A subagent recommends; it never commits, merges, changes scope, or signs a gate.
- QA is mandatory for money, stock, auth and migration slices.
- The Security Reviewer is advisory. Gate review is a fresh session or a human.
- Skills in `.claude/skills/` are procedures. If a skill conflicts with a document, the document wins.

For Slice 1.2, the relevant advisory subagents are Backend Engineer (Store Node/use-case boundary), MongoDB Engineer (official driver, replica set, migrations), QA (transaction/migration/health tests) and Security Reviewer (loopback auth, token custody, validation). Use at most two concurrently; QA is mandatory for this slice.

## 5. Session start protocol (every session)

1. Read `docs/15-PROGRESS.md`.
2. Run `git status` and `git log -1 --oneline`.
3. Confirm the working tree matches the progress record.
4. Re-verify **one** claim from the record (for example, run the last test command).
5. If the tree and record disagree, **stop and report**. Do not guess and do not "clean up" someone else's work.
6. Continue from the recorded next action.

Record which harness you are running under (for example Claude Code or OpenCode) in `docs/15-PROGRESS.md`. Do not run two harnesses against the same branch.

## 6. How to work a slice

1. Restate the brief in your own words: what you will build and what you will not.
2. Create the branch `slice/1.2-store-node-mongo-ipc` from `main`.
3. Write failing tests first where practical (rule + rejection path).
4. Implement in the layer the brief names: domain → application → infrastructure → api → ui.
5. Run the full local gate: lint, typecheck, unit, integration, E2E smoke, build.
6. Self-review against `docs/09-DEVELOPER-PLAYBOOK.md` §14.
7. Update `docs/15-PROGRESS.md`, `CHANGELOG.md`, and add an ADR if a decision was made.
8. Open a PR using `.github/pull_request_template.md` and the slice report as the description.
9. Report to the TD using `docs/templates/SLICE-REPORT.md`.
10. Do not merge until CI is green on the exact head commit and the TD accepts.

## 7. Evidence format (mandatory)

```text
Command: <exact command>
Result:  <exit code 0 / N tests passed by layer>
Commit:  <full SHA>
CI:      <link to the run on that SHA>
Dataset: <if performance>
Restore: <where, by whom, duration, if data>
```

Forbidden as evidence: screenshots without a command, a green run on an older commit, prose describing what should happen, skipped tests, coverage numbers without a report.

## 8. Stop and ask (do not guess)

Stop and raise `docs/templates/BLOCKER.md` when:

- the brief is ambiguous or contradicts a document;
- a requirement is missing or untestable;
- a new dependency, service, database, auth, crypto or paid service is needed;
- a schema change goes beyond the approved migration;
- a money, tax, discount, rounding, numbering or inventory rule is unclear;
- authorization or store scoping is unclear;
- a device or protocol behavior is unproven;
- the work would exceed the slice estimate by more than 25%;
- you find a security issue, a data-loss risk, or a conflict between documents;
- the working tree does not match the progress record.

When in doubt: **stop, cite the document, state the options, recommend one, ask.**

## 9. Do not do these

- Force-push, rewrite history, or operate on a shared branch.
- Edit an applied migration.
- Disable, skip or delete tests to pass CI.
- Use floats for money or quantity.
- Touch MongoDB, files, devices or PowerShell from the renderer.
- Put secrets, PII or raw hardware serials/MACs in code, logs, errors, bundles or chat.
- Load remote content in the renderer; enable `nodeIntegration`; set `webSecurity: false`.
- Use `eval`, `new Function`, dynamic `require`, or unvalidated `shell.openExternal`.
- Import, execute or paste `UniversalHardware.js` or any other untrusted file.
- Add Mongoose, an ORM or a second database.
- Add scope "while here".
- Change a signed requirement or accepted ADR without a change request.
- Claim a gate is passed. Only the Principal signs gates.

## 10. Reply format for your first response

```text
Read: <documents read>
Understood: <one-paragraph summary of the product and non-goals>
Gate 0: approved 2026-11-09 (1A, 2A, 3A, 4C finalized by ADR-023, 5C custom)
Principal direction: 2026-11-09 applied (ADR-025: defaults and best fits; D-011 final; weighing disabled; ADR-019 and ADR-023 accepted)
Slice: 1.2 — Store Node + Mongo replica set + migrations + secure IPC
Will build: <bullets>
Will NOT build: <bullets, including installer, business features, printing, licensing, auth, devices>
MongoDB prerequisite: <how you will use an installed official server without bundling it>
Subagents: <which, if any, and why>
Open questions: <none | list>
Starting: branch slice/1.2-store-node-mongo-ipc
```

If you find that the repository, the progress record or the authorization disagree, do not start. Report the discrepancy and wait.

---

The plan is deliberately conservative on money, stock, audit and backup, and deliberately narrow on features. That is the trade that lets a café trust this system with its cash and its stock. Follow the documents, prove your work, and escalate early.

<!-- END COPY-PASTE MESSAGE -->
