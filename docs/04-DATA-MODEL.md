# 04 — Data Model

**Status:** Approved; Gate 0 signed 2026-11-09
**Owner:** Technical Director
**Last review:** 2026-11-09

---

## 1. Principles

1. **Store truth once; derive the rest.** Movements are truth; balances are projections. Sales are truth; daily reports are projections.
2. **History is append-only.** Sales, stock movements, journal entries, audit events, loyalty/credit ledgers and sent messages are never edited. Corrections are reversals.
3. **Multi-part writes are atomic.** One use case = one transaction.
4. **Validate at the boundary and in the database.** Zod at the API/IPC edge; `$jsonSchema` validators as defense in depth.
5. **Snapshot what must not change.** Sale lines, prices, tax rates, recipe versions and document templates are snapshotted at posting time.
6. **IDs are application-generated ULIDs.** No reliance on database-generated identity for business documents.
7. **No floating point for money or quantity.**
8. **Every record is scoped by `storeId`** even in single-store v1, to prevent future cross-store accidents.

---

## 2. Conventions

| Field suffix | Type | Meaning |
|---|---|---|
| `*Minor` | integer | Money in minor units (EGP piasters) |
| `*Milli` | integer | Quantity in thousandths of the base unit |
| `*Bp` | integer | Basis points (1400 = 14%) |
| `*Micro` | integer | Unit cost in micro-minor per base unit (1e-6 EGP) |
| `*At` | ISO string (UTC) | Event timestamp |
| `*Date` | `YYYY-MM-DD` | Business date in store timezone |
| `*Id` | ULID string | Reference to another document |

Every document also has:

```ts
{
  _id: string;          // ULID
  storeId: string;      // configured store
  createdAt: string;    // UTC
  createdBy: string;    // userId or "system"
  updatedAt?: string;   // only on mutable operational docs
  updatedBy?: string;
  version?: number;     // optimistic concurrency on mutable docs
}
```

Immutable documents omit `updatedAt`/`updatedBy` and are protected by application rules and DB roles.

---

## 3. Collection catalog

### 3.1 System and security

| Collection | Purpose | Key fields | Indexes | Mutability |
|---|---|---|---|---|
| `schema_migrations` | Applied migrations | `_id` (name), `checksum`, `appliedAt`, `durationMs` | `_id` | Append-only |
| `settings` | Store configuration (singleton per store) | `storeProfile`, `currency`, `tax`, `locale`, `timezone`, `businessDayBoundary`, `numbering`, `features`, `version` | `storeId` unique | Versioned |
| `sequences` | Document numbers | `_id` = `type:terminal:period`, `value` | `_id` | Atomic `$inc` |
| `idempotency_keys` | Duplicate-request protection | `_id` (key), `scope`, `requestHash`, `resultRef`, `createdAt`, `expiresAt` | `_id`, TTL on `expiresAt` | Append-only |
| `audit_log` | Sensitive action trail | `_id`, `at`, `actorId`, `action`, `entityType`, `entityId`, `payload`, `prevHash`, `hash` | `at`, `actorId`, `entityType+entityId` | Append-only + hash chain |
| `outbox_jobs` | Print jobs and async events | `_id`, `type`, `targetTerminalId`, `role`, `payload`, `status`, `attempts`, `lastError`, `idempotencyKey` | `status+createdAt`, `targetTerminalId+status` | Mutable status |
| `device_bindings` | Explicit device roles | `_id`, `role`, `deviceKey`, `transport`, `profile`, `enabled`, `updatedAt`, `updatedBy` | `role` unique per store | Versioned |
| `machine_identity` | Privacy-preserving fingerprint | `_id`, `fingerprint`, `componentHashes`, `algorithm`, `firstSeenAt`, `lastSeenAt`, `matchState` | `fingerprint` unique | Append-only history |
| `licenses` | Activation records | `_id`, `licenseId`, `licensee`, `fingerprint`, `features`, `issuedAt`, `expiresAt`, `graceDays` (default 0), `status`, `signatureHash` | `licenseId`, `fingerprint` | Append-only + status |
| `users` | Staff accounts | `_id`, `username`, `displayName`, `passwordHash`, `pinHash`, `roleIds`, `active`, `failedAttempts`, `lockedUntil` | `username` unique | Versioned |
| `roles` | Permission sets | `_id`, `name`, `permissions[]`, `system` | `name` unique | Versioned |
| `auth_sessions` | Refresh-token records | `_id`, `userId`, `tokenHash`, `terminalId`, `createdAt`, `expiresAt`, `revokedAt` | `tokenHash` unique, TTL | Append-only + revoke |
| `owner_recovery` | Break-glass owner recovery code (CR-004, migration 0003) | `_id`, `storeId`, `codeHash` (Argon2id), `createdAt`, `createdBy` | `storeId` unique | One per store; never holds the code |
| `categories`, `units`, `products` | Catalog (Slice 2.2, migration 0005) | `name`, `active`, `deleted`; products: `sku`, `barcode`, `categoryId`, `unitId`, `priceMinor`, `costMinor`, `minStockMilli`, `stockMilli` | name/SKU unique per store among `deleted: false` | Soft delete only when unused |
| `time_entries` | Clock in/out (optional) | `_id`, `userId`, `terminalId`, `inAt`, `outAt`, `correctionOf` | `userId+inAt` | Append-only |

### 3.2 Catalog

| Collection | Purpose | Key fields | Indexes | Mutability |
|---|---|---|---|---|
| `tax_rates` | Tax definitions | `_id`, `name`, `rateBp`, `inclusive`, `effectiveFrom`, `active` | `active` | Versioned |
| `categories` | Menu categories | `_id`, `name {en,ar}`, `sort`, `active`, `printerGroupId` | `sort`, `active` | Versioned |
| `products` | Sellable concepts | `_id`, `sku`, `name {en,ar}`, `categoryId`, `taxRateId`, `active`, `channels[]`, `availability`, `imagePath` | `sku` unique, `categoryId` | Versioned |
| `product_variants` | Sizes/forms with price | `_id`, `productId`, `name {en,ar}`, `priceMinor`, `sku`, `active`, `recipeId` | `productId`, `sku` unique | Versioned |
| `modifier_groups` | Selection rules | `_id`, `name {en,ar}`, `min`, `max`, `required` | `active` | Versioned |
| `modifier_options` | Options and deltas | `_id`, `groupId`, `name {en,ar}`, `priceDeltaMinor`, `ingredientEffects[]` | `groupId` | Versioned |
| `product_modifier_groups` | Join with ordering | `_id`, `productId`, `groupId`, `sort` | `productId+groupId` unique | Versioned |
| `recipes` | BOM versions | `_id`, `variantId`, `version`, `lines[{itemId, qtyMilli, wastageBp}]`, `active`, `effectiveFrom` | `variantId+version` unique | Immutable version |
| `combos` | Bundles | `_id`, `name`, `priceMinor`, `components[{variantId, qty}]`, `active` | `active` | Versioned |
| `price_lists` | Channel/effective prices | `_id`, `name`, `channel`, `effectiveFrom`, `prices[{variantId, priceMinor}]` | `channel+effectiveFrom` | Immutable version |

### 3.3 Inventory

| Collection | Purpose | Key fields | Indexes | Mutability |
|---|---|---|---|---|
| `items` | Ingredients/supplies/resale | `_id`, `sku`, `name {en,ar}`, `type`, `baseUnit`, `purchaseUnit`, `conversionFactorMilli`, `precision`, `trackLots`, `trackExpiry`, `parLevelMilli`, `reorderPointMilli`, `active` | `sku` unique, `active` | Versioned |
| `stores` | Physical stock locations | `_id`, `name`, `type` (`dry`, `chiller`, `freezer`, `bar`, `front`, `kitchen`), `active` | `type` | Versioned |
| `lots` | Batch/expiry tracking | `_id`, `itemId`, `storeId`, `lotCode`, `receivedAt`, `expiryDate`, `supplierId`, `unitCostMicro`, `qtyReceivedMilli`, `qtyRemainingMilli`, `status` | `itemId+storeId+expiryDate`, `lotCode` | Mutable remaining only |
| `stock_movements` | Append-only truth | `_id`, `at`, `businessDate`, `type`, `itemId`, `storeId`, `lotId?`, `qtyMilli` (signed), `unitCostMicro`, `valueMinor`, `refType`, `refId`, `reasonCode`, `actorId`, `terminalId`, `idempotencyKey` | `itemId+storeId+at`, `refType+refId`, `businessDate` | Append-only |
| `stock_balances` | Projection | `_id` = `itemId:storeId`, `qtyMilli`, `valueMinor`, `avgCostMicro`, `updatedAt` | `_id` | Rebuildable |
| `stock_counts` | Count sessions | `_id`, `storeId`, `scope`, `status`, `lines[{itemId, lotId?, countedMilli, systemMilli, varianceMilli}]`, `approvedBy`, `postedAt` | `storeId+status` | Mutable until posted |
| `transfers` | Inter-store movement | `_id`, `fromStoreId`, `toStoreId`, `status`, `lines[{itemId, lotId?, qtyMilli}]`, `shippedAt`, `receivedAt` | `status` | Mutable until received |
| `waste_logs` | Spoilage/loss | `_id`, `itemId`, `lotId?`, `storeId`, `qtyMilli`, `reasonCode`, `note`, `photoPath`, `actorId`, `at` | `at`, `reasonCode` | Append-only |
| `production_orders` | Assembly (optional) | `_id`, `outputItemId`, `outputLotId`, `inputs[]`, `status`, `postedAt` | `status` | Mutable until posted |

### 3.4 Purchasing

| Collection | Purpose | Key fields | Indexes | Mutability |
|---|---|---|---|---|
| `suppliers` | Vendor master | `_id`, `name`, `contact`, `taxId`, `paymentTermsDays`, `active` | `name`, `taxId` | Versioned |
| `purchase_orders` | Order to supplier | `_id`, `number`, `supplierId`, `status`, `lines[{itemId, qtyMilli, unitCostMinor, taxRateBp}]`, `totals`, `approvedBy` | `number` unique, `status` | Mutable until closed |
| `goods_receipts` | Receipt of goods | `_id`, `number`, `poId`, `supplierId`, `lines[{itemId, qtyMilli, unitCostMinor, lotCode, expiryDate}]`, `receivedAt`, `receivedBy` | `number` unique, `poId` | Immutable after post |
| `supplier_invoices` | Vendor invoice | `_id`, `number`, `supplierId`, `receiptIds[]`, `totals`, `dueDate`, `matchStatus`, `status` | `number`, `supplierId+dueDate` | Mutable until paid |
| `supplier_payments` | Payments | `_id`, `supplierId`, `invoiceIds[]`, `amountMinor`, `method`, `at`, `actorId` | `supplierId+at` | Append-only |
| `purchase_returns` | Returns/credits | `_id`, `receiptId`, `lines[]`, `reason`, `creditMinor`, `at` | `receiptId` | Append-only |

### 3.5 Sales and customers

| Collection | Purpose | Key fields | Indexes | Mutability |
|---|---|---|---|---|
| `areas` | Dining areas | `_id`, `name`, `sort` | `sort` | Versioned |
| `tables` | Tables | `_id`, `areaId`, `name`, `seats`, `status` | `areaId`, `status` | Versioned |
| `orders` | Operational order | `_id`, `number?`, `type`, `tableId?`, `customerId?`, `status`, `lines[]`, `totals`, `shiftId`, `terminalId`, `version` | `status`, `terminalId+status`, `tableId` | Mutable until posted |
| `sales` | Immutable posted sale | `_id`, `number`, `businessDate`, `orderId`, `shiftId`, `terminalId`, `lines[]` (snapshot), `totals`, `tax[]`, `costMinor`, `postedAt`, `postedBy` | `number` unique, `businessDate`, `shiftId` | Append-only |
| `sale_payments` | Payment lines | `_id`, `saleId`, `method`, `amountMinor`, `tenderedMinor`, `changeMinor`, `reference`, `status`, `at` | `saleId` | Append-only |
| `refunds` | Reversals | `_id`, `saleId`, `lines[]`, `amountMinor`, `reason`, `approvedBy`, `at`, `journalId` | `saleId` | Append-only |
| `invoices` | A4 legal document | `_id`, `saleId`, `number`, `issuedAt`, `buyer`, `totals`, `templateVersion`, `pdfPath?` | `number` unique | Append-only |
| `customers` | Customer master | `_id`, `name`, `phoneNormalized`, `birthday`, `pointsBalance`, `creditLimitMinor`, `consent`, `active` | `phoneNormalized` unique | Versioned |
| `loyalty_ledger` | Points truth | `_id`, `customerId`, `deltaPoints`, `reason`, `refId`, `at` | `customerId+at` | Append-only |
| `credit_ledger` | Store credit truth | `_id`, `customerId`, `deltaMinor`, `reason`, `refId`, `at` | `customerId+at` | Append-only |

### 3.6 Cash

| Collection | Purpose | Key fields | Indexes | Mutability |
|---|---|---|---|---|
| `shifts` | Cash session | `_id`, `terminalId`, `openedBy`, `openedAt`, `openingFloatMinor`, `closedBy`, `closedAt`, `countedCashMinor`, `expectedCashMinor`, `varianceMinor`, `status` | `terminalId+status`, `openedAt` | Mutable until closed |
| `cash_movements` | Cash truth | `_id`, `shiftId`, `type`, `amountMinor`, `reason`, `actorId`, `at` | `shiftId+at` | Append-only |
| `z_reports` | Shift close snapshot | `_id`, `shiftId`, `summary`, `paymentBreakdown`, `tax`, `voids`, `refunds`, `cashVarianceMinor`, `generatedAt`, `hash` | `shiftId` unique | Append-only |

### 3.7 Finance

| Collection | Purpose | Key fields | Indexes | Mutability |
|---|---|---|---|---|
| `accounts` | Chart of accounts | `_id`, `code`, `name`, `type`, `parentCode`, `active` | `code` unique | Versioned |
| `journal_entries` | Balanced postings | `_id`, `number`, `date`, `businessDate`, `sourceType`, `sourceId`, `memo`, `lines[{accountCode, debitMinor, creditMinor}]`, `periodId`, `reversalOf?`, `postedAt` | `number` unique, `periodId`, `sourceType+sourceId` | Append-only |
| `periods` | Accounting periods | `_id` = `YYYY-MM`, `status`, `closedAt`, `closedBy` | `_id` | Mutable until closed |

### 3.8 Reporting projections (rebuildable)

| Collection | Purpose | Rebuild source |
|---|---|---|
| `report_daily_sales` | Daily totals by terminal/channel/payment | `sales`, `sale_payments`, `refunds` |
| `report_product_sales` | Product/category/hour aggregates | `sales` lines |
| `report_stock_valuation` | Stock value by store/category | `stock_balances` + `items` |
| `report_cogs` | COGS and margin by period/product | `sales` + `stock_movements` |
| `report_cash_variance` | Shift variance trend | `z_reports` |
| `projection_state` | Last rebuilt position, source watermark, checksum | — |

Projections are **never** the source of truth. They are rebuilt by a command and reconciled to zero difference at every gate that touches them.

---

## 4. Key invariants (executable)

| # | Invariant | Enforced by | Test |
|---|---|---|---|
| I-01 | Sum of `stock_movements.qtyMilli` per item/store equals `stock_balances.qtyMilli`. | Application + reconciliation job | Replay all movements, compare |
| I-02 | Sum of debits equals sum of credits in every journal entry. | Domain constructor + DB check | Property test |
| I-03 | Every sale has payments summing exactly to `grandTotalMinor`. | Domain + transaction | Property + integration |
| I-04 | A sale's tax lines sum to `taxMinor`; net + tax + service + delivery + tip = grand total. | Domain | Property test |
| I-05 | A refund never exceeds the refundable amount of the original sale. | Domain + unique reversal link | Integration |
| I-06 | Document numbers are unique per type/terminal/period and never reused. | `sequences` in transaction + unique index | Concurrency test |
| I-07 | A posted sale, movement, journal or audit event cannot be updated or deleted. | DB role + application | Attempted update test |
| I-08 | Audit `hash = SHA256(prevHash || canonical(payload))`; chain verifies from genesis. | Application + verification job | Tamper fixture |
| I-09 | An order cannot be paid twice or by two terminals. | Optimistic `version` + status check | Concurrency test |
| I-10 | A shift has one open instance per terminal. | Partial unique index | Integration |
| I-11 | Stock never goes negative unless an approved override movement exists. | Domain + policy | Integration |
| I-12 | Every `*Minor`, `*Milli`, `*Bp`, `*Micro` is an integer within safe range. | Zod + domain value objects | Property test |
| I-13 | Recipe version used by a sale is the version snapshotted on the sale line. | Snapshot at posting | Historical cost test |
| I-14 | FEFO consumes the earliest-expiring lot first. | Domain | Fixture test |
| I-15 | An idempotency key maps to exactly one result. | Unique index | Duplicate test |
| I-16 | A closed period rejects new postings. | Domain + period check | Integration |
| I-17 | Customer PII is not present in logs or hardware diagnostics. | Redaction + tests | Log scan |
| I-18 | Projections rebuild to zero difference. | Rebuild command + checksum | Reconciliation test |

---

## 5. Transaction boundaries

Each of these is **one** Mongo transaction:

1. **Post sale:** order status + sale + sale lines + payments + stock movements + balances + journal + print jobs + audit + idempotency + sequence.
2. **Refund:** refund doc + reversal movements + balance update + reversal journal + audit + print job.
3. **Goods receipt:** receipt + lots + movements + balances + payable journal + PO status + audit.
4. **Stock count post:** count status + adjustment movements + balances + loss journal + audit.
5. **Transfer dispatch/receive:** transfer status + movements + balances + audit.
6. **Shift close:** shift + Z-report + cash variance journal + audit.
7. **Period close:** period status + audit (no postings after).
8. **User/role change:** user + audit (+ session revocation where relevant).

**Not** in a transaction: printing, file writes, device scans, report projection refresh (async, idempotent).

Mongo transactions are retried on `TransientTransactionError` and `UnknownTransactionCommitResult` with a bounded retry policy and a stable idempotency key.

---

## 6. Projections and rebuild

### 6.1 Rebuild contract

```text
rebuild --projection=<name> [--from=<businessDate>] [--verify-only]
```

- Reads truth collections in a deterministic order.
- Writes to a shadow collection or uses a rebuild marker.
- Swaps atomically when complete.
- Writes `projection_state` with source watermark, checksum, duration and row count.
- `--verify-only` compares projection to a recomputation and reports differences without writing.

### 6.2 Reconciliation

At every gate that touches money, stock or reports:

1. Rebuild the projection.
2. Compare to the live projection.
3. Require zero difference.
4. Record the result in the slice report.

### 6.3 Projection failure

If a projection is stale or corrupt, the UI shows a warning with the last good timestamp. Reports never silently show wrong numbers; they show a stale/rebuild banner.

---

## 7. Migrations

### 7.1 Rules

- Forward-only. No down migrations in production; rollback is restore-from-backup.
- Every migration has a unique name `YYYYMMDDHHMM_<slug>` and a checksum.
- A migration that has been applied is **never edited**. A correction is a new migration.
- A verified backup is taken before any migration that can change data.
- Migrations run on Store Node startup, under an advisory lock, before serving requests.
- Each migration is tested from **empty** and from the **previous release fixture**.
- Destructive steps require an explicit plan (copy → verify → switch → delete in a later release).

### 7.2 Migration test fixtures

- `fixtures/db/empty`
- `fixtures/db/v1.0.0`
- `fixtures/db/v1.1.0` (added each release)
- A "dirty but valid" fixture with realistic Arabic data, lots, sales and closed periods.

### 7.3 Schema validation

- Zod schemas in `packages/contracts` for API and IPC.
- Mongo `$jsonSchema` validators for every collection, with `additionalProperties: false` where practical.
- Validators are created/updated by migrations, not by ad-hoc code.
- A startup check compares expected validator versions to actual; mismatch blocks startup.

---

## 8. Retention and deletion (provisional)

| Data | Retention | Deletion path |
|---|---|---|
| Sales, payments, refunds, journals, Z-reports | 7 years (provisional, legal review required) | Not deletable; archive only |
| Stock movements, receipts, counts | 7 years | Not deletable; archive only |
| Audit log | 7 years | Not deletable; archive only |
| Customer PII | Active + 2 years after last activity, except data tied to financial records | Anonymize PII, keep financial link |
| Loyalty/credit ledger | 7 years | Not deletable |
| Application logs | 90 days (configurable) | Rotate and delete |
| Backups | 30 daily + 12 monthly (provisional) | Retention policy |
| Hardware identifiers | Only hashed components stored; raw never persisted | Delete on license deactivation request |
| License records | Life of license + 7 years | Vendor-side policy |

**Customer deletion:** financial documents keep a pseudonymous reference; name, phone, birthday and consent are removed/anonymized. The system must be able to explain this to a customer without claiming full erasure of legally retained records.

---

## 9. Backup and restore (data view)

- **Backup:** `mongodump` of the application database + a manifest (schema version, counts, checksums, app version, store ID, timestamp).
- **Encryption:** archive encrypted with a key held outside the database (OS keychain or principal-supplied passphrase). Wrong key must fail loudly.
- **Restore:** restore to a different machine; run migrations; verify counts and checksums; run reconciliation; record duration.
- **Backup is not trusted until restored.** A green backup job is not evidence.
- **Pre-migration backup** is mandatory and verified before the migration proceeds.

---

## 10. Hardware discovery data (from the principal's module)

The principal supplied `UniversalHardware.js`. It is **not** adopted as code. See `10-INTEGRATIONS-AND-DEVICES.md` §10 for the classification and `07-DECISIONS.md` ADR-021.

What is stored:

| Collection | Stored | Not stored |
|---|---|---|
| `device_bindings` | Explicit role → stable device key + transport config + profile | No raw device scan history |
| `machine_identity` | `fingerprint`, hashed component identifiers, algorithm/version, first/last seen, match state | No raw serial numbers, no MAC addresses, no PnP instance strings |
| `licenses` | License ID, licensee, fingerprint, features, dates, status, signature hash | No private keys |

**Fingerprint design (required):**

```text
componentHash(x) = HMAC-SHA256("cafe-erp:machine-component:v1", normalized(x))
fingerprint      = SHA256(canonicalJson({ v: 1, platform, componentHashes }))
```

- Identifiers used: system UUID, motherboard serial, disk serials (sorted), and the MAC address as an **optional hashed component**.
- Normalize blanks and known junk values (`To be filled by O.E.M.`, `Default string`, `None`, `0`).
- MAC addresses are never stored, logged or transmitted raw. They are hashed like every other component and are **not** the sole key; the match policy tolerates a missing or changed MAC (adapters, VMs, Windows randomization). See ADR-012.
- Raw identifiers are never logged, never sent to the renderer, never included in telemetry.
- Match policy is defined in `11-SECURITY-AND-OPERATIONS.md` §9 and tested in LIC-005.

---

## 11. Seed data

A new store is seeded with:

- chart of accounts (retail café baseline);
- tax rates (default 14% VAT, inclusive — provisional);
- stores: Dry, Chiller, Freezer, Bar, Front;
- units: piece, gram, millilitre, litre, kilogram;
- roles and permissions;
- reason codes: waste, void, refund, cash in/out, stock adjustment;
- document sequences for receipt, invoice, PO, GRN;
- default settings (timezone `Africa/Cairo`, business day boundary `04:00`, locale `ar-EG` — provisional).

Seed data is versioned and idempotent. Re-running it never duplicates records.
