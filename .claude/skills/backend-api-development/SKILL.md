---
name: backend-api-development
description: Procedure for Store Node use cases, Fastify routes, Zod validation, typed errors, authorization, idempotency, and outbox work in Cafe ERP. Adds no authority.
---

# Backend API Development

## When to use

Any slice touching the Store Node domain, application use cases, API routes, transactions, idempotency, or authorization.

## Governing documents (authoritative)

- `docs/03-ARCHITECTURE.md` §3.1, §5, §7, §9
- `docs/04-DATA-MODEL.md` §5
- `docs/05-DOMAIN-RULES.md`
- `docs/11-SECURITY-AND-OPERATIONS.md` §4, §7
- `docs/02-REQUIREMENTS.md` (cited IDs)

If this skill conflicts with a document, the document wins.

## Procedure

1. Name the use case and its single transaction boundary.
2. Put rules in `domain/` as pure functions/value objects; orchestrate in `application/`; I/O in `infrastructure/`; validation in `api/`.
3. Define a Zod schema for the request and response; reject unknown fields.
4. Compute authorization once; enforce it in the use case; scope every query by `storeId`.
5. Require `Idempotency-Key` for financial/stock effects; store `{key, scope, requestHash, resultRef}`.
6. Allocate document numbers inside the transaction.
7. Write audit and outbox rows in the same transaction.
8. Map errors to stable codes with a correlation ID; no stack traces.
9. Add unit + property tests for the rule, integration tests for the transaction, contract tests for the route.

## Verification

```text
npm run lint && npm run typecheck
npm test -- --run
npm run test:contract
```

- Rejection paths tested: unauthorized, unknown field, duplicate, stale, closed period.
- Reconciliation passes for money/stock.

## Forbidden

- Business logic in routes.
- Multi-part writes outside a transaction.
- Floats for money/quantity.
- Editing posted history.
- New runtime dependency without an ADR.
- Secrets or raw PII in errors/logs.

## Output

Return use case, transaction boundary, invariants, rejection paths, tests, and API contract changes.
