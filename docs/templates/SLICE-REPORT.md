# Slice Report — <PHASE>.<N> <NAME>

**Builder:**
**Date:**
**Branch:**
**Head commit (full SHA):**
**CI run (link, on that SHA):**
**Gate:**

> A gate report is evidence, not a narrative. If a reviewer cannot reproduce the demo from this file alone, the report is incomplete.

---

## 1. Requirements delivered

| ID | Delivered behavior | Test(s) |
|---|---|---|
| <AREA-NNN> | <what actually works> | `<test name>` |

## 2. Deferred scope

| Item | Why deferred | Target |
|---|---|---|
| <item> | <reason> | <slice/gate> |

## 3. Demo (repeatable from a clean state)

```text
1. <command / step>
2. <command / step>
3. <expected observable result>
```

## 4. Evidence

```text
Unit:        <N passed / N total>
Property:    <N properties, N runs each>
Integration: <N passed>
Contract:    <N passed>
E2E:         <N passed: <journeys>>
Coverage:    domain <X>%, overall <Y>% (<link>)
Performance: <metric> = <value>, dataset <name>, machine <name>
Migrations:  empty <✓/✗>, previous release <✓/✗>
Restore:     <where, by whom, duration, result>  (if data)
Security:    checklist <✓/✗>, secret scan <✓/✗>, dep audit <open critical/high>
Commit:      <full SHA>
CI:          <link on that SHA>
```

## 5. Definition of Done

- [ ] Behavior matches cited requirements, including rejection paths.
- [ ] Unit + property + integration + contract tests added.
- [ ] Authorization enforced at data layer; store scope on every query.
- [ ] Multi-part writes atomic; history append-only where required.
- [ ] Migrations tested from empty and previous release (if data changed).
- [ ] UI states present (if UI).
- [ ] Docs, changelog, `15-PROGRESS.md` updated.
- [ ] Lint, typecheck, tests, build pass.
- [ ] No new critical/high security finding.
- [ ] No tests skipped, deleted or weakened.
- [ ] No new runtime dependency without an ADR.

## 6. Known defects

| ID | Severity | Description | Plan | Target |
|---|---|---|---|---|
| <id> | <S1/S2/S3> | <description> | <fix/workaround> | <date> |

## 7. Deviations from the brief

| Deviation | Reason | Approved by | Decision reference |
|---|---|---|---|
| <what changed> | <why> | <TD/principal> | <ADR/CR id> |

## 8. Decisions needed

| Question | Options | Recommendation | Deadline |
|---|---|---|---|
| <question> | A) … B) … | <option + why> | <date> |

## 9. Self-review answers

1. Does the diff match the brief with nothing unrelated?
2. Do tests assert the rule and at least one rejection, not only the happy path?
3. Is authorization enforced where the data lives? Store scope everywhere?
4. Are multi-part writes atomic? Numbers allocated inside the transaction?
5. Do migrations run forward cleanly from the previous release?
6. Is there a restore, or only a backup claim?
7. Any skipped/weakened tests, `any`, or lint suppressions hiding a defect?
8. Any new dependency/service/architecture change without a decision?
9. Are known gaps named, not hidden?
10. Can a reviewer reproduce the demo from this report alone?
