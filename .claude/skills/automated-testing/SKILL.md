---
name: automated-testing
description: Procedure for unit, property, integration, contract, E2E, device, and migration tests in Cafe ERP, including fixtures and evidence. Adds no authority.
---

# Automated Testing

## When to use

Every slice. Mandatory for money, stock, auth, migrations, and device boundaries.

## Governing documents (authoritative)

- `docs/13-TEST-STRATEGY.md`
- `docs/04-DATA-MODEL.md` §4
- `docs/05-DOMAIN-RULES.md` §24
- `docs/02-REQUIREMENTS.md` (acceptance + rejection)
- `docs/09-DEVELOPER-PLAYBOOK.md` §6, §13, §15

If this skill conflicts with a document, the document wins.

## Procedure

1. Build a matrix: requirement ID → acceptance test → rejection test → layer.
2. Domain: unit tests for the rule; property tests (fast-check) for invariants.
3. Application: integration tests against a replica set; assert all-or-nothing on interruption.
4. Boundaries: contract tests for every API route and IPC channel (unknown field, wrong type, no auth, oversized).
5. Money/stock: reconciliation tests (`sum(payments) == total`, debits == credits, `sum(movements) == balance`).
6. Migrations: empty DB + previous-release fixture; verify pre-migration backup restores.
7. Devices: deterministic fakes + golden byte fixtures; no real hardware in CI.
8. E2E: the smallest sellable journey plus the slice's journey.
9. Performance: measure the budgeted operation with a named dataset; report metric, value, dataset.
10. Capture evidence: exact command, commit SHA, CI link on that SHA, counts by layer, coverage report.

## Verification

```text
npm run lint && npm run typecheck
npm test -- --run
npm run test:integration
npm run test:e2e
```

## Forbidden

- Skipping, deleting, or weakening tests to pass CI.
- Asserting the implementation instead of the rule.
- Mocking the domain to test the domain.
- Real devices, network, or production data in CI.
- Fixed sleeps in E2E; use condition-based waits.
- Coverage theater or screenshots without commands.

## Output

Return the test matrix, new/changed tests, evidence block, and any quarantined flaky test with a ticket.
