# 17 — AI Development Governance

**Status:** Approved by the Technical Director. Effective for documentation and agent configuration immediately. **Does not authorize application code.**
**Owner:** Technical Director
**Last review:** 2026-11-09
**Related:** ADR-024, `09-DEVELOPER-PLAYBOOK.md`, `06-DELIVERY-PLAN.md`

---

## 1. Purpose

This document defines:

- who decides what (authority hierarchy);
- which specialized agents exist and when they may be invoked;
- which skills exist and what authority they do **not** have;
- the standard protocol between the Technical Director (TD) and the Lead Developer;
- how the agent structure stays subordinate to the existing gate and slice model.

It adds **no new product scope and no new authorization**. Gate 0 still governs the start of application code, and each slice still requires its own authorization.

---

## 2. Authority hierarchy

| Level | Role | Owns | May decide | May not decide |
|---|---|---|---|---|
| 1 | **Principal / Product Owner** | Product vision, business objectives, budget, commercial terms | Scope, non-goals, gate sign-off, phase progression, changes affecting money/compliance/scope | Technical implementation details |
| 2 | **Technical Director (TD)** | Architecture, engineering standards, slice design, acceptance criteria | Technical architecture, dependencies (via ADR), slice briefs, technical conflict resolution, slice acceptance | Product scope, pricing, legal/commercial terms, gate sign-off |
| 3 | **Lead Developer Agent** | Implementation and integration within an authorized slice | How to implement inside the brief; which subagent to consult; internal task decomposition | Scope, architecture, dependencies, schema, money/tax/stock rules, gate outcomes |
| 4 | **Specialized Subagents** | A focused technical concern | Technical recommendations within their concern | Project direction, scope, architecture, acceptance, gate outcomes |
| 5 | **Skills** | Reusable procedure and convention | Nothing | Everything |

**Rule:** authority is not delegated downward by convenience. A subagent's output is a recommendation to the Lead; the Lead's output is a proposal to the TD; the TD's acceptance is a proposal to the Principal at a gate. The Principal signs gates.

### 2.1 Decision rights

| Decision | Decides | Consulted | Recorded in |
|---|---|---|---|
| Product scope / non-goals | Principal | TD | `01-CHARTER.md`, change request |
| Gate sign-off | Principal | TD, reviewer | Gate report |
| Architecture / stack | TD | Lead, Principal (if cost) | ADR in `07-DECISIONS.md` |
| New runtime dependency | TD | Lead, Security Reviewer | ADR |
| Data model / money rules | TD | Lead, Backend, MongoDB, QA | `04-DATA-MODEL.md`, `05-DOMAIN-RULES.md` |
| Slice brief and acceptance criteria | TD | Lead | `templates/SLICE-BRIEF.md` |
| Implementation approach inside a brief | Lead | Subagents | Slice report |
| Test design inside a brief | Lead + QA | TD | `13-TEST-STRATEGY.md` |
| Security findings | Security Reviewer reports | TD decides | Slice report, risk register |

---

## 3. Agent roster

Six project-level subagents. They are **not** all active at once. The Lead Developer is the main session, defined by `CLAUDE.md`; it is not a subagent file.

| Agent | File | Scope | Invoke when |
|---|---|---|---|
| **UI/UX Engineer** | `.claude/agents/ui-ux-engineer.md` | Renderer components, states, RTL, accessibility, POS speed | A slice touches screens, forms, or interaction |
| **Backend Engineer** | `.claude/agents/backend-engineer.md` | Store Node domain/application/api, use cases, transactions | A slice touches use cases, API, or domain rules |
| **MongoDB Database Engineer** | `.claude/agents/mongodb-engineer.md` | Official driver, indexes, migrations, transactions, projections | A slice touches schema, queries, migrations, or reconciliation |
| **QA Engineer** | `.claude/agents/qa-engineer.md` | Test design, rejection paths, fixtures, CI evidence | Every slice with behavior; mandatory for money/stock |
| **Desktop Platform Engineer** | `.claude/agents/desktop-platform-engineer.md` | Electron main/preload, IPC, packaging, installer, devices | A slice touches the desktop shell, IPC, devices, or packaging |
| **Security Reviewer** | `.claude/agents/security-reviewer.md` | Threat review, boundary validation, secrets, Electron hardening | Every gate; any slice touching auth, files, devices, licensing, IPC |

### 3.1 Invocation rules

1. The Lead invokes a subagent only when the task has a matching concern. No ceremonial invocation.
2. At most **two** subagents run concurrently per task; the Lead integrates their output.
3. A subagent receives the slice brief, the governing documents, and an explicit question. It does not receive the whole repository.
4. A subagent returns a written recommendation with evidence and open questions. It does not merge, commit, or sign.
5. The Lead owns the final diff and the slice report. A subagent's work is not accepted until the Lead verifies it.
6. The Security Reviewer must not review code it wrote; if it contributed, the TD assigns a fresh reviewer.
7. Subagents never write to `07-DECISIONS.md`, `02-REQUIREMENTS.md`, or `15-PROGRESS.md`.

### 3.2 Progressive activation

| Phase / slice | Active subagents |
|---|---|
| Gate 0 (signed 2026-11-09) | None. Documentation only. |
| Slice 1.1 | Desktop Platform Engineer (advisory), Security Reviewer (checklist), QA (test harness) |
| Slice 1.2 | Backend, MongoDB, Security Reviewer |
| Phase 2 | Backend, UI/UX, QA, Security Reviewer |
| Phase 3+ | Add MongoDB and Desktop Platform as relevant |
| Phase 6 | Desktop Platform Engineer mandatory |
| Every gate | Security Reviewer mandatory |

The Lead may proceed without a subagent when the task is small and within its competence. It may not skip QA for a slice that touches money, stock, auth, or migration.

---

## 4. Skill roster

Ten project skills. Each is a **procedure**, not a requirement. It links to the authoritative document and adds no decision authority.

| Skill | Path | Use | Governing documents |
|---|---|---|---|
| `electron-development` | `.claude/skills/electron-development/SKILL.md` | Main/preload/IPC/window/updater work | `03-ARCHITECTURE.md` §14, `11-SECURITY` §3 |
| `react-typescript-development` | `.claude/skills/react-typescript-development/SKILL.md` | Renderer components, state, forms | `12-UI-UX`, `03-ARCHITECTURE` §13 |
| `mongodb-driver-development` | `.claude/skills/mongodb-driver-development/SKILL.md` | Official driver, indexes, transactions, migrations | `04-DATA-MODEL`, `05-DOMAIN-RULES`, ADR-002/004 |
| `backend-api-development` | `.claude/skills/backend-api-development/SKILL.md` | Fastify routes, Zod, errors, use cases | `03-ARCHITECTURE` §5, `11-SECURITY` §4 |
| `pos-system-development` | `.claude/skills/pos-system-development/SKILL.md` | POS flow, payments, shifts, receipts | `02-REQUIREMENTS` POS/CSH, `05-DOMAIN-RULES` |
| `desktop-ui-ux-design` | `.claude/skills/desktop-ui-ux-design/SKILL.md` | POS layout, states, RTL, accessibility | `12-UI-UX` |
| `automated-testing` | `.claude/skills/automated-testing/SKILL.md` | Unit, property, integration, E2E, fixtures | `13-TEST-STRATEGY` |
| `secure-application-development` | `.claude/skills/secure-application-development/SKILL.md` | Threat modeling, validation, secrets, authz | `11-SECURITY` |
| `desktop-packaging-and-release` | `.claude/skills/desktop-packaging-and-release/SKILL.md` | Installer, signing, upgrade, rollback | `11-SECURITY` §12, ADR-016 |
| `git-workflow-and-code-review` | `.claude/skills/git-workflow-and-code-review/SKILL.md` | Branches, commits, PR evidence, review | `09-PLAYBOOK` §7/§14 |

### 4.1 Skill rules

1. A skill may not restate a rule that a document owns; it links to it.
2. If a skill conflicts with an authoritative document, the document wins and the skill is corrected.
3. A skill cannot authorize a dependency, schema change, architecture change, or scope change.
4. Skills contain no secrets, credentials, customer data, or device-specific keys.
5. Skills are versioned in the repository and reviewed like code.

---

## 5. TD → Developer task protocol

Every assignment uses `templates/SLICE-BRIEF.md`, which is the single owner of the task format. The required fields are:

| Field | In the template |
|---|---|
| Task ID | Slice number (`<phase>.<n>`) |
| Objective | §2 Why now |
| Business requirements | §1 Requirement IDs |
| Technical requirements | §3 Seam, §4 Invariants |
| Architecture references | §1 Governing references |
| Dependencies | §3 Seam, §7 Out of scope |
| Scope boundaries | §7 Out of scope |
| Acceptance criteria | §9 Definition of Done, §5 Rejection paths |
| Expected deliverables | §8 Demo, §10 Evidence |

A task is not assignable if any field is missing or untestable. The Lead must restate the brief before starting; a mismatch is a blocker, not an interpretation.

---

## 6. Developer → TD report protocol

Every report uses `templates/SLICE-REPORT.md`. The required return fields are:

| Field | In the template |
|---|---|
| Task analysis | §9 Self-review answers |
| Implementation summary | §1 Requirements delivered |
| Files created / modified | PR diff (linked in §4) |
| Tests performed | §4 Evidence |
| Test results | §4 Evidence |
| Commit SHA | §4 Evidence |
| CI evidence | §4 Evidence |
| Outstanding issues | §6 Known defects, §8 Decisions needed |
| Completion status | §5 Definition of Done |

A report without a commit SHA and a CI link on that SHA is not a report. It is a status note.

---

## 7. Independence and gate review

- A subagent's review is **advisory**. It reduces defects; it does not sign a gate.
- The Lead never signs its own gate.
- Gate review is performed by a **fresh session or a human**, using the exact commit and the evidence in `00-INDEX.md` §2.3.
- The Security Reviewer is a control against defects, not a substitute for independent review.
- If the Security Reviewer contributed code, a different reviewer must review it.
- Silence is rejection. A gate passes only with a written principal decision.

---

## 8. Repository as source of truth

```text
CLAUDE.md                     # Lead Developer contract (root)
.claude/
  agents/                     # six subagent definitions
  skills/<name>/SKILL.md      # ten project skills
docs/                         # authoritative documents (00–17, templates)
handoff/                      # TD → builder start message
```

Rules:

1. The TD's approved documents remain authoritative over `CLAUDE.md`, agents and skills.
2. `CLAUDE.md` is the Lead's first read; it points to the documents, it does not replace them.
3. Every session updates `15-PROGRESS.md` so work survives context resets and usage limits.
4. Agent and skill files are reviewed in PRs like code.
5. No secrets, customer data, or raw device identifiers in any agent or skill file.
6. Do not maintain two divergent copies of the same instruction. One owner, links elsewhere.

### 8.1 Harness note

These artifacts use Claude Code's native layout (`.claude/` and `CLAUDE.md`). If the builder runs under a different harness (for example OpenCode), the content is portable: `CLAUDE.md` becomes the root agent instruction and each `SKILL.md` is registered as a skill. **Pick one harness per session and record it in `15-PROGRESS.md`.** Do not run two harnesses against the same branch.

---

## 9. Conflict resolutions (this governance)

| ID | Conflict | Resolution |
|---|---|---|
| C-001 | Proposed skill `mongodb-mongoose-development` vs ADR-002 (official driver, no ORM) | **Rejected Mongoose.** Skill renamed `mongodb-driver-development`. The MongoDB agent must reject Mongoose and ORMs. |
| C-002 | Security Reviewer as gate approver | **Rejected.** Subagent review is advisory; gates are reviewed by a fresh session or human. |
| C-003 | "Autonomous developer" vs TD/Principal authority | Autonomy is **inside an authorized slice only**. Direction, scope, architecture and dependencies remain with TD/Principal. |
| C-004 | Claude Code layout vs current harness | Layout is Claude Code-native; content is portable. One harness per session, recorded in progress. |
| C-005 | Skills duplicating requirements | Skills are procedural wrappers that link to documents. Documents win on conflict. |
| C-006 | Six agents active from day one | **Rejected.** Progressive activation per §3.2; Lead is the only default actor. |

---

## 10. Prohibited patterns

- Standing up all six agents on every task ("agent theater").
- A subagent merging, committing, or signing a gate.
- A skill overriding an ADR, requirement, or domain rule.
- Using agent autonomy to add scope, dependencies, or schema changes.
- Duplicating a document's rule inside a skill.
- Committing secrets or customer data into agent/skill files.
- Parallel harnesses on one branch.
- Reporting completion without a commit SHA and CI evidence.

---

## 11. Change control

This document and the agent/skill files change by:

1. a change request (`templates/CHANGE-REQUEST.md`) if they alter authority, gates, or scope;
2. a normal reviewed PR if they only correct procedure;
3. an ADR if they change architecture, dependencies, or the slice model.

The TD owns this document. The Principal approves anything that changes authorization or scope.

---

## 12. Effectiveness and review

- Effective immediately for documentation and agent configuration.
- Agent configuration is exercised for the first time in **Slice 1.1** (Gate 0 signed 2026-11-09).
- Reviewed at **Gate 1** and at every gate where a new agent is activated.
- If the structure adds coordination cost without improving evidence quality, it is reduced. Complexity is not a deliverable.
