---
name: pos-system-development
description: Procedure for point-of-sale slices in Cafe ERP: orders, pricing, payments, shifts, receipts, voids, refunds, and idempotency. Adds no authority.
---

# POS System Development

## When to use

Any slice touching orders, cart, pricing, discounts, payments, cash shifts, receipts, voids, or refunds.

## Governing documents (authoritative)

- `docs/02-REQUIREMENTS.md` — POS-*, CSH-*, PRN-*
- `docs/05-DOMAIN-RULES.md` §3–§8, §20
- `docs/03-ARCHITECTURE.md` §7
- `docs/12-UI-UX-GUIDELINES.md`
- `docs/13-TEST-STRATEGY.md` §2.6

If this skill conflicts with a document, the document wins.

## Procedure

1. Identify the order lifecycle state and the allowed transitions (`05-DOMAIN-RULES` §6).
2. Resolve price from the active price list, variant, modifier deltas, and channel. Snapshot it on the line.
3. Compute tax per line with the snapshotted rate. Never tax the order total.
4. Allocate order discounts proportionally, then distribute the remainder by largest fraction (tie: lowest index).
5. Enforce `sum(payments) == grandTotal` exactly. Cash change is not revenue. Reject non-cash overpayment.
6. Post the sale in one transaction: sale, lines, payments, movements, balances, journal, print jobs, audit, idempotency, sequence.
7. Make submission idempotent; a duplicate returns the original sale.
8. Void before payment only; after payment use refund with reversal. Never edit a posted sale.
9. Print from the immutable snapshot via the outbox; printer failure never fails the sale.
10. Test the smallest sellable journey as a regression, plus double-submit and printer-offline.

## Verification

```text
npm test -- --run
npm run test:e2e -- --grep "smallest sellable journey"
npm run reconcile -- --verify-only
```

- Payments sum, tax sum, journal balance, stock replay: all zero difference.
- Rejection tests for insufficient stock, overpayment, duplicate, unauthorized void.

## Forbidden

- Floating-point money.
- Editing a paid sale.
- Blocking the sale on printer/drawer failure.
- Recomputing a refund from current prices.
- Discount above threshold without approval and audit.

## Output

Return lifecycle changes, pricing/tax behavior, payment rules, transaction boundary, tests, and reconciliation result.
