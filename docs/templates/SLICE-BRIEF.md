# Slice Brief — <PHASE>.<N> <NAME>

**Issued by:** Technical Director
**Issued on:** <YYYY-MM-DD>
**Gate:** <gate number>
**Branch:** `slice/<phase>.<n>-<slug>`
**Estimate:** <S | M | L>

> This brief is the builder's contract for one slice. If anything here is ambiguous or contradicts a governing document, stop and raise a blocker (`templates/BLOCKER.md`). Do not guess.

---

## 1. Requirement IDs

| ID | Behavior this slice delivers |
|---|---|
| <AREA-NNN> | <one line> |

Governing references (read before coding):

- `docs/02-REQUIREMENTS.md` — the cited IDs
- `docs/03-ARCHITECTURE.md` — §<n>
- `docs/04-DATA-MODEL.md` — §<n> (if data)
- `docs/05-DOMAIN-RULES.md` — §<n> (if money/stock)
- `docs/13-TEST-STRATEGY.md` — §<n>
- `docs/10-INTEGRATIONS-AND-DEVICES.md` — §<n> (if devices)
- `docs/11-SECURITY-AND-OPERATIONS.md` — §<n> (if auth/files/backup/license)

---

## 2. Why now

<What this slice proves, what risk it retires, what it unblocks. One paragraph.>

---

## 3. Seam

<The boundary this slice touches: domain / application / infrastructure / api / renderer / main / devices / operations. State explicitly what must NOT be touched.>

---

## 4. Invariants

These must hold after the slice and must be tested:

1. <invariant>
2. <invariant>

---

## 5. Rejection paths (must be tested)

| Input / situation | Expected typed error | Evidence |
|---|---|---|
| <malformed / unauthorized / duplicate / stale / offline> | `<ERROR_CODE>` | <test name> |

---

## 6. Data impact

- Migrations: <none | name + what changes>
- Collections touched: <list>
- Append-only / immutability implications: <list>
- Indexes added: <list or none>

---

## 7. Out of scope

- <explicitly not in this slice>

Do not add scope "while here". A scope change needs `templates/CHANGE-REQUEST.md`.

---

## 8. Demo (repeatable from a clean state)

1. <command or UI step>
2. <command or UI step>
3. <observable result>

The reviewer must be able to reproduce this from the slice report alone.

---

## 9. Definition of Done

- [ ] Behavior matches the cited requirements, including rejection paths.
- [ ] Unit + property tests (domain), integration tests (transactions), contract tests (boundaries).
- [ ] Authorization enforced at the data layer; store scope on every query.
- [ ] Multi-part writes atomic; history append-only where required.
- [ ] Migrations tested from empty and previous release (if data changed).
- [ ] Loading / empty / error / permission states (if UI).
- [ ] Docs, changelog and `15-PROGRESS.md` updated.
- [ ] Lint, typecheck, tests and build pass.
- [ ] No new critical/high security finding.
- [ ] Slice report (`templates/SLICE-REPORT.md`) complete with exact commands and CI link.

---

## 10. Evidence expected

```text
Command: <exact command>
Result: <exit 0 / N passed by layer>
Commit: <full SHA>
CI: <link on that SHA>
Migrations: empty ✓ / previous ✓
Restore: <if data>
Performance: <metric, value, dataset> (if budgeted)
```

---

## 11. Stop conditions (raise a blocker instead of proceeding)

- Brief contradicts a governing document.
- A new dependency, schema change, architecture change or paid service is needed.
- A money/tax/stock/auth rule is unclear.
- A device/protocol behavior is unproven.
- Work would exceed the estimate by > 25%.
- The working tree does not match `15-PROGRESS.md`.
