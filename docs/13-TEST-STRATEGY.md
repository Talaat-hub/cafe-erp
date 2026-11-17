# 13 — Test Strategy

**Status:** Approved; Gate 0 signed 2026-11-09
**Owner:** Technical Director
**Last review:** 2026-11-09

A test exists to prove a rule or a rejection path, not to increase a number. A test that cannot fail is a defect.

---

## 1. Test pyramid and targets

| Layer | Tool | Scope | Target |
|---|---|---|---|
| Unit (domain) | Vitest | Money, tax, discounts, recipes, FEFO, numbering, state machines | ≥ 90% of `domain/` |
| Property | fast-check | Invariants over generated inputs | Every invariant in `04-DATA-MODEL.md` §4 |
| Integration | Vitest + MongoDB replica set | Use cases, transactions, idempotency, concurrency | Every write use case |
| Contract | Vitest + Zod | API routes, IPC allowlist, error envelope | Every route/channel |
| Component | Vitest + Testing Library | Forms, states, RTL | Key screens |
| E2E | Playwright (Electron) | Journeys, print fakes | Core journeys |
| Device | Vitest + fixtures | ESC/POS bytes, scale frames, scanner sequences | Every adapter |
| Migration | Vitest | Empty + previous release | Every migration |
| Performance | Script + benchmark | Budgeted operations | Named dataset |
| Security | Checklist + scans | Electron, secrets, deps, authz | Every gate |
| Restore | Scripted drill | Backup → different machine | Every data phase |

Overall coverage target: ≥ 70%, and never decreasing.

> **Gate 1 exception (TD, CR-004, 2026-11-10):** overall coverage below 70% is accepted for Gate 1. The Phase 1 suites are integration-heavy (real replica set, installer, two-machine drill), and that evidence is not counted by the unit coverage report. Coverage is still reported on every CI run and must not decrease; the 70% target applies again from Phase 2.

---

## 2. What to test at each layer

### 2.1 Domain (pure)

- Every formula in `05-DOMAIN-RULES.md`.
- Every rejection path with a typed error.
- Every state transition and forbidden transition.
- Edge cases: zero, negative, max safe integer, 100% discount, zero tax, rounding boundaries.

Do not mock the domain. It has no I/O.

### 2.2 Property-based invariants

Generate orders, payments, discounts, tax rates, quantities and recipes. Assert:

1. `sum(payments) == grandTotal`.
2. `netEx + tax == netIncl` per line.
3. `sum(allocated discounts) == order discount`.
4. `sum(line totals) == order subtotal`.
5. Journal debits == credits.
6. `sum(movements) == balance`.
7. Refund ≤ refundable.
8. FEFO order is correct.
9. Recipe consumption is deterministic.
10. COGS equals movement values.
11. Sequence uniqueness under concurrency.
12. No float in persisted money/quantity.
13. Business date correct at boundaries and DST.
14. Moving average returns to zero value at zero quantity.
15. Idempotency returns one result.

Keep failing seeds. A property failure is a bug, not a flaky test.

### 2.3 Integration (replica set)

- Sale posting: all documents or none.
- Refund: reversal + stock + ledger.
- GRN: lots + stock + payable.
- Count post: adjustment + ledger.
- Transfer dispatch/receive/cancel.
- Shift close: Z + variance.
- Period close: reject posting.
- Idempotency: duplicate returns original.
- Concurrency: two payments on one order → one wins.
- Sequence: parallel sales → unique numbers.
- Authorization: direct call denied.

Integration tests run against an **already-installed official MongoDB Community server** configured as a single-node replica set (`rs0`), so transactions are real. The test harness may start and stop that server, but it must never download, embed or bundle MongoDB binaries (ADR-019). CI uses the MongoDB version preinstalled on the runner image. If MongoDB is absent or unreachable, the integration suite fails with `MONGO_PREREQUISITE_MISSING`; it must never skip. (C-008 resolved by the TD, option A.)

### 2.4 Contract

- Every API route rejects unknown fields, wrong types, missing auth.
- Every IPC channel is allowlisted; unknown channel rejected.
- Error envelope shape and stable codes.
- Pagination and filter validation.
- No stack traces or secrets in responses.

### 2.5 Component / UI

- Loading, empty, error, permission states.
- RTL and Arabic with real content.
- Keyboard navigation.
- Money formatting.
- Double-submit prevention.
- Supervisor approval flow.

### 2.6 E2E journeys

Minimum set:

1. **Smallest sellable journey:** open shift → order with modifier → cash → receipt (fake) → daily report → Z.
2. **Inventory deduction:** sale with recipe → stock card shows movement → COGS.
3. **Refund:** paid sale → partial refund → reversal → stock return → report.
4. **GRN:** PO → partial receipt → lot/expiry → payable → valuation.
5. **Count:** blind count → variance approval → adjustment → ledger.
6. **Transfer:** dispatch → in-transit → receive → balances.
7. **Print failure:** printer offline → sale succeeds → retry → printed.
8. **Duplicate submit:** double-click → one sale.
9. **Power loss:** kill mid-sale → restart → no partial.
10. **Arabic:** full journey in `ar-EG` with Arabic receipt.
11. **License:** expiry → read-only (grace defaults to 0); export still works.
12. **Restore:** backup → restore on clean DB → reconcile.

E2E uses a seeded DB and fake devices. Real devices are tested manually in Phase 6 and the pilot.

### 2.7 Device tests

- ESC/POS golden bytes for 58/80, English/Arabic, logo, QR, cut, drawer.
- Scale: stable, unstable, timeout, protocol error.
- Scanner: fast input, slow input, unknown SKU, duplicate.
- Hardware discovery: fixtures, stable keys, partial failure, timeout, redaction.
- Fingerprint: exact, partial, disk-only, zero-match, clock rollback.

No real serial/MAC data in fixtures.

### 2.8 Migration tests

For every migration:

1. Apply to an empty DB.
2. Apply to the previous release fixture.
3. Run the app health check.
4. Run reconciliation.
5. Verify the pre-migration backup exists and restores.

A destructive migration needs an explicit test of the copy → verify → switch → delete sequence.

### 2.9 Performance tests

| Operation | Target | Dataset |
|---|---|---|
| Cold start | ≤ 8 s | 20k sales |
| Sale commit | p95 ≤ 300 ms | 50k sales, 500 products |
| Product search | ≤ 100 ms | 5k products |
| Daily report | ≤ 2 s | 50k sales |
| Stock valuation | ≤ 3 s | 2k items, 200k movements |
| Hardware quick scan | ≤ 1.5 s cached, ≤ 5 s uncached | typical POS PC |
| Receipt render | ≤ 1 s | 80 mm |

Report metric, value, dataset and machine. A claim without these is not evidence.

### 2.10 Security tests

- Electron checklist (automated where possible).
- IPC fuzz: malformed, oversized, unknown fields.
- Auth: lockout, session expiry, privilege escalation.
- Store scope: cross-store query denied.
- Immutable collections: update/delete rejected.
- Secret scan and bundle scan.
- Dependency audit.
- License: tampered signature, wrong fingerprint, clock rollback.
- Logs: no secrets/PII.

### 2.11 Restore drill

Scripted and manual:

1. Take a backup.
2. Provision a clean DB/machine.
3. Restore.
4. Migrate.
5. Verify manifest counts/checksums.
6. Reconcile stock and ledger.
7. Run the smallest journey.
8. Record duration and result.

---

## 3. Test data

- Use builders (`packages/testing/builders`) for orders, sales, items, lots, shifts.
- Seed a deterministic store: 50 products, 30 ingredients, 5 stores, 3 users, 2 printers.
- Arabic fixtures with real names, not placeholders.
- Synthetic serials/MACs only.
- No production data in tests or screenshots.
- Reset the DB between integration tests; never share state across tests.

---

## 4. CI pipeline

On every push and PR (Windows runner):

1. Install with `npm ci`.
2. Lint.
3. Typecheck.
4. Unit + property tests.
5. Integration tests (replica set).
6. Contract tests.
7. Build (store-node + desktop).
8. E2E smoke (smallest journey).
9. Secret scan.
10. Dependency audit.
11. Upload coverage and test artifacts.

Branch protection:

- Require CI green on the exact head commit.
- Require review by TD (or a fresh session).
- No force-push.
- No merge with failing checks.

Nightly (optional):

- Full E2E suite.
- Performance benchmarks.
- Migration from the oldest supported fixture.
- Dependency audit.

---

## 5. Evidence and reporting

Every slice report includes:

```text
Unit:        N passed / N total
Property:    N properties, N runs each
Integration: N passed
Contract:    N passed
E2E:         N passed (list journeys)
Coverage:    domain X%, overall Y% (link)
Performance: metric = value, dataset, machine
Migrations:  empty ✓, previous ✓
Restore:     where, by whom, duration
Security:    checklist, scans, open findings
Commit:      full SHA
CI:          link on that SHA
```

No link, no claim.

---

## 6. Flaky tests

- A flaky test is quarantined with a ticket and an owner.
- It is fixed within the phase; it is never deleted or skipped silently.
- A test that depends on timing must use fake timers or deterministic ordering.
- E2E waits are condition-based, not fixed sleeps.

---

## 7. Test anti-patterns

- Asserting the implementation instead of the rule.
- Mocking the domain to test the domain.
- Testing only the happy path.
- A snapshot with no explanation.
- A test that passes when the feature is removed.
- Shared mutable state between tests.
- Real devices or network in CI.
- Ignoring a failing test because "it is probably flaky".
- Coverage theater: lines executed, no behavior asserted.

---

## 8. Manual test obligations

Some things cannot be automated in CI:

- Real printer output on at least two models (English and Arabic).
- Cash drawer kick on real hardware.
- Scanner timing on a real device.
- Scale protocol on a real device.
- Installer on a clean VM.
- Upgrade and rollback.
- Restore on a different machine.
- Pilot operation.

These are recorded in the slice/gate report with operator, date, device and result.
