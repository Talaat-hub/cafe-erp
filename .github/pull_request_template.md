<!--
PR title: <type>(<area>): <summary> [REQ-ID]
Example: feat(pos): add split cash payment [POS-008]
-->

## Slice

**Slice:** <phase>.<n> — <name>
**Gate:** <gate>
**Requirements:** <AREA-NNN, ...>

## What changed

- <...>

## What did not change

- <explicitly out of scope>

## Evidence

```text
Unit:        <N passed>
Integration: <N passed>
E2E:         <N passed>
Coverage:    domain <X>%, overall <Y>%
Commit:      <SHA>
CI:          <link on that SHA>
Migrations:  empty <✓/✗>, previous <✓/✗>
Restore:     <if data>
```

## Risk and rollback

- Risk: <...>
- Rollback: <revert commit | restore backup | feature flag>

## Checklist

- [ ] Tests assert the rule and at least one rejection path.
- [ ] No tests skipped, deleted or weakened.
- [ ] Authorization enforced at the data layer; store scope on every query.
- [ ] Multi-part writes atomic; history append-only where required.
- [ ] Migrations tested from empty and previous release (if data changed).
- [ ] No new runtime dependency without an ADR.
- [ ] No secrets, PII or raw hardware identifiers in code, logs or bundles.
- [ ] `15-PROGRESS.md` and `CHANGELOG.md` updated.
- [ ] Slice report attached (`docs/templates/SLICE-REPORT.md`).

## Reviewer notes

<Where to look first; known gaps; questions for the TD.>
