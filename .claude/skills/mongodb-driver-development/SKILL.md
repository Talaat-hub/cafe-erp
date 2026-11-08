---
name: mongodb-driver-development
description: Procedure for MongoDB work in Cafe ERP using the official Node driver (no Mongoose/ORM): schema, indexes, validators, transactions, migrations, projections. Adds no authority.
---

# MongoDB Driver Development

## When to use

Any slice touching collections, queries, indexes, validators, transactions, migrations, projections, or reconciliation.

## Governing documents (authoritative)

- `docs/04-DATA-MODEL.md`
- `docs/05-DOMAIN-RULES.md`
- `docs/03-ARCHITECTURE.md` §3.3
- `docs/11-SECURITY-AND-OPERATIONS.md` §5
- ADR-002, ADR-004, ADR-007, ADR-018

If this skill conflicts with a document, the document wins.

## Hard rule

Use the **official `mongodb` Node driver**. No Mongoose, ORM, ODM, or query builder. A proposal to add one is a stop-and-ask for the TD, not a design choice.

## Procedure

1. Match the document shape in `04-DATA-MODEL.md`; do not invent collections or fields.
2. Use the suffix conventions: `*Minor`, `*Milli`, `*Bp`, `*Micro`. Integers only.
3. Create the index for the real query pattern; capture the explain plan in the report.
4. Add `$jsonSchema` validators through a migration, not ad-hoc code.
5. Put the write in exactly one transaction; define bounded retries for transient errors.
6. Allocate sequences with `findOneAndUpdate` + `$inc` inside the transaction.
7. For immutable collections, confirm the app role cannot update/delete.
8. Migrations: forward-only, checksummed, tested from empty and previous release; pre-migration backup verified.
9. Projections: rebuildable, watermarked, checksummed; reconcile to zero difference.
10. Run integration tests against a replica set so transactions are real.

## Verification

```text
npm test -- --run            # integration suite
npm run migrate:test         # empty + previous fixture
npm run reconcile -- --verify-only
```

## Forbidden

- Mongoose/ORM/ODM.
- Schema change without a migration.
- Editing an applied migration.
- Multi-part writes outside a transaction.
- Ad-hoc runtime index creation.
- Raw serials, MACs, or PII in stored diagnostics.

## Output

Return document shape, indexes + explain, transaction boundary, migration plan, reconciliation result, and tests added.
