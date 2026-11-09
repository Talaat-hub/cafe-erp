# 00 — Document Index, Authority, and Conflict Rules

**Status:** Approved; Gate 0 signed 2026-11-09; Principal direction 2026-11-09 applied (ADR-025)
**Owner:** Technical Director
**Last review:** 2026-11-09

---

## 1. Purpose

This index is the entry point to the project pack. It defines:

- what each document answers;
- the order in which each role should read;
- which document wins when two disagree;
- how documents are changed and retired.

The document set is a **tool**, not a deliverable. A document that is not read at a gate is deleted or shrunk.

---

## 2. Reading order

### 2.1 Principal (product owner)

1. `16-GATE-0-REPORT.md` — the Gate 0 decision and sign-off record
2. `01-CHARTER.md` — scope, success, non-goals
3. `07-DECISIONS.md` — decisions and open defaults
4. `08-RISK-REGISTER.md` — what can hurt the plan
5. `06-DELIVERY-PLAN.md` — order, gates, estimates

### 2.2 Builder (AI developer agent)

1. `../CLAUDE.md` — the Lead Developer contract
2. `../handoff/DEVELOPER-START-MESSAGE.md`
3. `09-DEVELOPER-PLAYBOOK.md` — **mandatory before any code**
4. `17-AI-DEVELOPMENT-GOVERNANCE.md` — agents, skills, task protocol
5. `15-PROGRESS.md` — current state and next action
6. `01-CHARTER.md`
7. `02-REQUIREMENTS.md` — the slice's requirement IDs
8. `03-ARCHITECTURE.md` — boundaries and stack
9. `04-DATA-MODEL.md` and `05-DOMAIN-RULES.md` — if the slice touches data or money
10. `13-TEST-STRATEGY.md` — evidence expected
11. `10-INTEGRATIONS-AND-DEVICES.md` — if the slice touches devices or printing
12. `11-SECURITY-AND-OPERATIONS.md` — if the slice touches auth, files, backups, licensing

### 2.3 Reviewer (fresh session or human)

1. `00-INDEX.md`
2. `09-DEVELOPER-PLAYBOOK.md` §10–§14 (evidence and gate rules)
3. `13-TEST-STRATEGY.md`
4. The slice brief and slice report
5. The diff on the exact commit
6. `02-REQUIREMENTS.md` for the cited IDs
7. Profile checks in `01-CHARTER.md` §7 and `11-SECURITY-AND-OPERATIONS.md`

---

## 3. Document map

| Document | Answers | Owner | Gate |
|---|---|---|---|
| `01-CHARTER.md` | Why, for whom, success, non-goals, profile | Principal + TD | 0 |
| `02-REQUIREMENTS.md` | What behavior is contracted | TD | 0, every slice |
| `03-ARCHITECTURE.md` | How it is built, boundaries, failure modes | TD | 0, 1 |
| `04-DATA-MODEL.md` | What is stored, derived, forbidden | TD | 0, every data slice |
| `05-DOMAIN-RULES.md` | Money, tax, inventory, numbering, reversals | TD | 0, every money/inventory slice |
| `06-DELIVERY-PLAN.md` | In what order, with what proof | TD | 0, every gate |
| `07-DECISIONS.md` | What was decided and what it costs to reverse | TD + Principal | 0, every gate |
| `08-RISK-REGISTER.md` | What could break the plan | TD | 0, every gate |
| `09-DEVELOPER-PLAYBOOK.md` | How the builder must work | TD | Before code |
| `10-INTEGRATIONS-AND-DEVICES.md` | Device, printer, invoice, hardware discovery | TD | 6 |
| `11-SECURITY-AND-OPERATIONS.md` | Threat model, hardening, backup, install, licensing | TD | 1, every gate |
| `12-UI-UX-GUIDELINES.md` | POS speed, states, RTL, accessibility | TD | Every UI slice |
| `13-TEST-STRATEGY.md` | How correctness is proven | TD | 0, every slice |
| `14-GLOSSARY.md` | Shared vocabulary | TD | Always |
| `15-PROGRESS.md` | Where work stands and what is next | Builder + TD | Every session |
| `16-GATE-0-REPORT.md` | Phase 0 deliverables and sign-off | TD | 0 |
| `17-AI-DEVELOPMENT-GOVERNANCE.md` | Authority hierarchy, agents, skills, task protocol | TD | 0, 1 |

---

## 4. Authority order

When two documents disagree, the higher item governs **until the conflict is formally resolved**:

1. `01-CHARTER.md`
2. `02-REQUIREMENTS.md`
3. Accepted ADRs in `07-DECISIONS.md`
4. `03-ARCHITECTURE.md`
5. `04-DATA-MODEL.md`
6. `05-DOMAIN-RULES.md`
7. `06-DELIVERY-PLAN.md`
8. Everything else (guides, templates, progress notes)

**Never resolve a conflict by reading order.** A later-read document does not override an earlier one. Conflicts are numbered, recorded, and resolved by the principal or TD in writing.

---

## 5. Conflict process

1. Any party raises a conflict as `C-NNN` with:
   - the exact quotes and file/line references;
   - the governing reference by the authority order above;
   - the decision needed and the deadline.
2. The TD proposes a resolution and records it as an ADR or a correction.
3. The principal approves if the resolution changes scope, money, compliance, or a one-way door.
4. Until resolved, the builder stops work that depends on the answer and continues only on independent work.

### Conflict register

| ID | Date | Between | Summary | Governing ref | Status | Deadline |
|---|---|---|---|---|---|---|
| C-007 | 2026-11-09 | `06-DELIVERY-PLAN` §4.1 (Slice 1.1 invariant "CI is green on the exact commit (checked by branch protection)") vs. the repository's GitHub plan | Branch protection and rulesets return HTTP 403 for a private repo on a free personal account, and the Principal does not plan to upgrade. The invariant cannot be checked the way the brief names. Proposed replacement: local pre-push hook (prevent) + exact-commit merge procedure (prevent) + `main-guard` workflow (detect); see README §8 | `06-DELIVERY-PLAN` §4.1; Principal decision 2026-11-09 | **Accepted (TD, 2026-11-09), option A.** `06-DELIVERY-PLAN` §4.1 amended | Closed |
| C-008 | 2026-11-09 | `13-TEST-STRATEGY` §2.3 ("Use `mongodb-memory-server` with `replSet` (or a Docker replica set)") and `07-DECISIONS` ADR-004 Consequences and ADR-020 (both named `mongodb-memory-server`) vs. ADR-019 and the Slice 1.2 brief ("Never vendor, download, embed or commit MongoDB server binaries") | `mongodb-memory-server` downloads MongoDB server binaries at install or test time. That is a download the brief forbids, and it would add a dependency. Slice 1.2 instead starts a replica set from the MongoDB already installed on the machine: on CI, the MongoDB 7.0 that ships with GitHub's `windows-latest` image. Tests fail with `MONGO_PREREQUISITE_MISSING`, never skip, when MongoDB is absent. Proposed: amend `13` §2.3 and the ADR-004 Consequences to "a replica set started from the installed official MongoDB (ADR-019)" | ADR-019 (accepted) outranks `13`; ADR-004 and ADR-019 are both accepted, and ADR-019 is the later, specific decision | **Resolved by CR-001 (Principal, 2026-11-09), option A:** `13` §2.3, ADR-004 and ADR-020 amended on the Slice 1.2 branch. TD ratification pending | TD review of Slice 1.2 |

---

## 6. Document lifecycle

| Status | Meaning | Who may change |
|---|---|---|
| **Draft** | Being written; not authoritative | Author |
| **In review** | Complete enough to critique | Author + reviewers |
| **Approved** | Authoritative for its gate | TD; principal for scope/money |
| **Superseded** | Replaced; kept for history | Nobody edits; link to replacement |
| **Retired** | Deleted from the pack | TD |

Every document header carries: status, owner, last review date, and the gate at which it is read.

### Change control

A change to an approved document requires a **change request** (`templates/CHANGE-REQUEST.md`) unless it is:

- a typo or broken link;
- a clarification that does not change behavior, cost, or risk;
- a progress-record update.

Change requests state: what changes, why now, cost, risk, what is displaced, and what happens if deferred. The TD accepts, defers with a date, or rejects with a reason. The result is recorded in `07-DECISIONS.md` or `15-PROGRESS.md`.

---

## 7. Registers that must stay current

| Register | File | Updated by | When |
|---|---|---|---|
| Decisions | `07-DECISIONS.md` | TD | Before any architecture/dependency change |
| Risks | `08-RISK-REGISTER.md` | TD | Every gate |
| Conflicts | §5 above | Anyone | On discovery |
| Provisional defaults | `07-DECISIONS.md` §4 | TD | On creation and confirmation |
| Progress | `15-PROGRESS.md` | Builder | Every session |
| Requirements | `02-REQUIREMENTS.md` | TD | Via change request |

---

## 8. Templates

| Template | Use |
|---|---|
| `templates/SLICE-BRIEF.md` | Issued by TD before implementation |
| `templates/SLICE-REPORT.md` | Returned by builder after implementation |
| `templates/ADR.md` | Any decision that changes architecture, dependency, data, or cost |
| `templates/BLOCKER.md` | When the builder cannot proceed |
| `templates/CHANGE-REQUEST.md` | Any scope or approved-document change |
| `templates/DEFAULT.md` | A reversible default when the principal is unreachable |
| `templates/HANDOFF.md` | End-of-session resume record |

---

## 9. Documentation rule

- If a document is not read at a gate, delete or shrink it.
- If two documents repeat the same rule, one owns it and the other links to it.
- If a rule is not testable, rewrite it until it is.
- If a decision exists only in chat, it does not exist.
