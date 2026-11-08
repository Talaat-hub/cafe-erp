# 05 — Domain Rules

**Status:** Approved; Gate 0 signed 2026-11-09
**Owner:** Technical Director
**Last review:** 2026-11-09

These rules are **executable contracts**. Every rule here must have a unit, property or integration test. If a rule cannot be tested, it is not a rule.

---

## 1. Money representation and rounding

### 1.1 Representation

| Value | Stored as | Example |
|---|---|---|
| Money | integer **minor units** | 1250 = 12.50 EGP |
| Quantity | integer **thousandths** of the base unit | 250000 = 250.000 ml |
| Rate | integer **basis points** | 1400 = 14.00% |
| Unit cost | integer **micro-minor** per base unit | 45000 = 0.045 EGP per ml |

Rules:

- No floating point is persisted, compared or summed for money or quantity.
- JavaScript `number` is used only within the safe integer range (`Number.MAX_SAFE_INTEGER`). A domain guard rejects values outside it.
- Currency has a fixed number of decimals per store (EGP = 2). It cannot be changed after the first sale.
- Display formatting is a presentation concern in `packages/format`; it never feeds back into calculations.

### 1.2 Rounding

`roundHalfAwayFromZero(x)` is the only rounding function:

```text
round(x) = sign(x) * floor(abs(x) + 0.5)
```

Rounding is allowed **only** at these points:

1. Tax per sale line.
2. Discount allocation remainder.
3. Service charge and delivery fee tax.
4. COGS per sale line.
5. Moving-average unit cost update.
6. Loyalty point earn (floor, not half-up).
7. Presentation only.

No other intermediate rounding is allowed. If a calculation needs more precision, keep it in integers (micro-minor, milli-units) until a defined rounding point.

---

## 2. Tax

### 2.1 Modes

- **Tax-inclusive** (default, provisional): menu prices include VAT. The customer pays the menu price.
- **Tax-exclusive**: menu prices exclude VAT; tax is added at the total line level.

A store chooses one mode at setup. Changing it after the first sale is blocked.

### 2.2 Formulas

Let `r` = `taxRateBp` (1400 = 14%), `G` = line amount after discount, tax-inclusive.

**Inclusive:**

```text
tax   = round(G * r / (10000 + r))
net   = G - tax
```

**Exclusive:**

```text
tax   = round(N * r / 10000)
total = N + tax
```

**Tax is computed per sale line**, using the line's snapshotted rate, then summed. It is never computed on the order total, because that produces cross-line rounding differences.

### 2.3 Tax categories

- Standard rate (default 14%).
- Zero-rated (0%, reported separately).
- Exempt (0%, reported separately).
- Out-of-scope (e.g., tips).

Each product maps to a tax category. The category and rate are snapshotted on the sale line.

### 2.4 Service charge, delivery fee, tips

| Item | Tax treatment (provisional) | Ledger |
|---|---|---|
| Service charge | Taxed at the store default rate | Service Revenue + VAT |
| Delivery fee | Configurable; default taxed | Delivery Revenue + VAT |
| Tip | Not taxed, not revenue | Tips Payable |

Changing these defaults requires a principal decision and an ADR.

---

## 3. Pricing

### 3.1 Price resolution

```text
unitPriceMinor = activePriceListPrice(variant, channel, businessDate)
               + sum(modifierOption.priceDeltaMinor)
```

- The active price list is selected by channel and effective date.
- Combo price overrides the sum of components; components are still tracked for stock.
- A price can never be negative.
- The resolved price is snapshotted on the order line.
- Re-pricing an existing line requires an explicit action and permission; it is audited with before/after.

### 3.2 Price override

- A manager may override a line price within a configured floor (e.g., not below cost).
- Override requires a reason and is audited.
- The sale stores both the list price and the override.

---

## 4. Discounts and allocation

### 4.1 Line discount

- Amount (`discountMinor`) or percentage (`discountBp`).
- Percentage is computed on line gross, rounded half-up.
- `0 <= discount <= lineGross`. A discount equal to gross is allowed only with manager approval.
- The line stores `grossMinor`, `discountMinor`, `netMinor`, `taxMinor`, `netExTaxMinor`.

### 4.2 Order-level discount

Allocate to lines **before** tax, proportionally to line gross:

```text
raw_i    = D * gross_i / sum(gross)
floor_i  = floor(raw_i)
remainder = D - sum(floor_i)
```

Distribute the `remainder` one minor unit at a time to the lines with the largest fractional part (tie: lowest line index). This guarantees:

```text
sum(allocated_i) == D
```

Then:

```text
lineNet_i = gross_i - allocated_i
tax_i     = round(lineNet_i * r / (10000 + r))   // inclusive
netEx_i   = lineNet_i - tax_i
```

### 4.3 Discount ledger treatment

Discounts are recorded **net of tax** in the contra-revenue account:

```text
grossEx_i    = gross_i - round(gross_i * r / (10000 + r))
discountEx_i = grossEx_i - netEx_i
```

The tax portion of the discount reduces the VAT liability. This keeps the journal balanced:

```text
Dr Cash/Card/AR      = grandTotal
Dr Discounts         = sum(discountEx)
Cr Sales Revenue     = sum(grossEx)
Cr VAT Payable       = sum(tax)
```

### 4.4 Thresholds and approvals

| Action | Default threshold | Approval |
|---|---|---|
| Cashier discount | ≤ 5% or ≤ 50 EGP | None |
| Manager discount | ≤ 20% | Manager |
| Owner discount | any | Owner |
| 100% discount | any | Owner + reason |
| Price override below cost | any | Owner + reason |

Thresholds are configuration, not hard-coded. The approval actor is recorded on the sale and in the audit log.

### 4.5 Refund allocation

A refund uses the **original sale's allocation snapshot**. It never recomputes the discount from current prices. Partial refunds allocate proportionally by quantity, with the remainder handled by the same largest-remainder rule.

---

## 5. Payments

### 5.1 Totals

```text
subtotalNetEx = sum(netEx_i)
taxTotal      = sum(tax_i)
service       = round(serviceBase * serviceBp / 10000)
delivery      = configured fee
tip           = entered amount
grandTotal    = subtotalNetEx + taxTotal + service + taxOnService
              + delivery + taxOnDelivery + tip
```

`serviceBase` and tax treatment are configuration. The receipt shows each component separately.

### 5.2 Payment rules

- Payment methods: cash, card (manual), wallet, credit (customer account).
- `sum(payments.amountMinor) == grandTotalMinor` exactly.
- Cash: `tendered >= due`; `change = tendered - due`. Change is not revenue.
- Non-cash: overpayment is rejected (`PAYMENT_OVERPAY_NOT_ALLOWED`).
- Split payments are multiple rows; each has its own method and reference.
- A credit payment requires an active customer with sufficient credit limit.
- A payment is never edited. A wrong payment is corrected by refund/reversal.

### 5.3 Tips

- Tips are entered after or during payment.
- Tips are posted to `Tips Payable`, not revenue.
- Tip payout is a separate cash movement with approval.

---

## 6. Order lifecycle

```text
open ──▶ held ──▶ sent ──▶ paid ──▶ (partially_refunded | refunded)
  │        │        │
  └────────┴────────┴──▶ voided (only before payment)
```

Rules:

- `paid` is terminal for the order; the sale document is immutable.
- An order cannot be paid twice.
- An order cannot be sent after payment.
- A void after kitchen send requires manager approval.
- A paid sale is never voided; it is refunded.
- Table status is derived from open orders, not manually set to "free" while an order is open.

---

## 7. Void vs refund

| | Void | Refund |
|---|---|---|
| When | Before payment | After payment |
| Document | Order status change + audit | New `refunds` document linked to sale |
| Money | None posted | Reversal journal |
| Stock | Reverse only if deduction happened on send | Return stock per policy |
| Original | Mutable order | Immutable sale |
| Approval | Manager if sent | Manager/owner per threshold |
| Receipt | None | Refund receipt, optionally |

**Never edit a posted sale.** A correction is a refund or a reversal.

---

## 8. Document numbering

| Document | Format | Reset | Scope |
|---|---|---|---|
| Receipt | `RCP-{terminalCode}-{YYYYMMDD}-{seq:04}` | Daily | Terminal |
| Invoice | `INV-{YYYY}-{seq:06}` | Yearly | Store |
| Purchase order | `PO-{YYYY}-{seq:05}` | Yearly | Store |
| Goods receipt | `GRN-{YYYY}-{seq:05}` | Yearly | Store |
| Journal | `JE-{YYYY}-{seq:06}` | Yearly | Store |
| Refund | `REF-{YYYY}-{seq:06}` | Yearly | Store |

Rules:

- The sequence is allocated **inside** the transaction that creates the document.
- `findOneAndUpdate({_id}, {$inc:{value:1}}, {upsert:true, returnDocument:'after'})`.
- A failed transaction rolls back the increment, so no gap is consumed.
- A gap in production is an incident: investigate, do not renumber.
- Numbers are never reused, even after deletion (deletion is not allowed).

---

## 9. Business day, time and periods

### 9.1 Time

- All timestamps are stored in UTC.
- All display uses the store timezone (default `Africa/Cairo`, provisional).
- IANA timezone data is used; DST is handled by the library, not by manual offsets.
- A user's locale never changes the stored timestamp.

### 9.2 Business date

```text
businessDate = localDate(at - businessDayBoundary)
```

Default boundary: **04:00** local. A sale at 02:30 on 2026-11-10 belongs to business date **2026-11-09**.

- `businessDate` is computed once at posting and stored on sales, movements, journals and Z-reports.
- It is never recomputed.
- Reports group by `businessDate`, not by UTC date.
- The boundary is configurable before the first sale; changing it later requires an ADR and an explicit cut-over.

### 9.3 Periods

- Accounting periods are monthly by business date.
- Closing a period locks all postings with `businessDate <= period end`.
- Reopening requires owner approval, a reason and an audit event.
- A closed period cannot be reopened silently by a migration.

---

## 10. Quantities and units

### 10.1 Units

Each item has:

- `baseUnit` (piece, g, ml, etc.);
- optional `purchaseUnit` (carton, sack, bottle);
- `conversionFactorMilli` = base-unit-thousandths per purchase unit;
- `precision` (0–3 decimals) for display and validation.

```text
baseQtyMilli = purchaseQty * conversionFactorMilli
```

Example: 1 carton = 12 L = 12,000 ml = 12,000,000 milli-ml. `conversionFactorMilli = 12,000,000`.

### 10.2 Validation

- Quantities must be integers.
- Quantities must respect the item's precision (e.g., a piece item cannot be 1.5 pieces).
- Negative quantities are allowed only on reversal/return movements, never on a sale line.

---

## 11. Lots, expiry and FEFO

### 11.1 Lot rules

- Lot-tracked items require a lot code on receipt.
- Expiry-tracked items require an expiry date.
- A lot's `qtyRemainingMilli` is updated only by movements.
- Expired lots are **not consumable**. They must be wasted or adjusted out with approval.

### 11.2 FEFO

Consume lots in this order:

1. `expiryDate` ascending (nulls last);
2. `receivedAt` ascending;
3. `lotCode` ascending.

For each lot, consume `min(remaining, needed)` and create one movement. If the lot total is less than the needed quantity but the item balance is sufficient, stop with `INVENTORY_LOT_MISMATCH` and require reconciliation. Do not silently consume from nowhere.

### 11.3 Non-lot items

A single movement per item/store, no lot reference. If a non-lot item is later switched to lot-tracked, a migration must create an opening lot with the current balance and a reason.

---

## 12. Recipes and modifier effects

### 12.1 Recipe version

- A recipe belongs to a variant and has a version.
- Only one version is active per variant at a time.
- A sale snapshots the recipe version and the resolved consumption.
- Changing a recipe never changes historical cost.

### 12.2 Consumption formula

```text
consumedMilli = round(recipeQtyMilli * soldQtyMilli / 1000
                      * (10000 + wastageBp) / 10000)
```

`soldQtyMilli = 1000` per unit. Wastage is an additive yield-loss allowance.

### 12.3 Modifier effects

A modifier option can:

- `add` an ingredient (`+qty`);
- `replace` an ingredient (`-oldQty`, `+newQty`);
- `remove` an ingredient (`-qty`).

Apply effects to the recipe lines, aggregate by `itemId`, then deduct. A `replace` whose target is not in the recipe is a configuration error and must be rejected at menu save time.

### 12.4 Missing recipe / unknown cost

- If a product is `inventoryMode = recipe` and has no active recipe, the sale is allowed but flagged `costUnavailable`; no stock is deducted; a manager alert is created.
- If `strictInventory` is enabled, the sale is blocked with `RECIPE_MISSING`.
- Unknown-cost lines are flagged in COGS reports, never silently valued at zero.

### 12.5 Insufficient stock

- Default: block the sale with `INVENTORY_INSUFFICIENT_STOCK` and a supervisor override path.
- Override requires permission, reason and an audit event; it creates a negative balance.
- A negative balance must be resolved by a count or receipt; the report shows it prominently.

---

## 13. Costing and COGS

### 13.1 Moving weighted average

Per item/store, maintain `avgCostMicro` (micro-minor per base unit) and `valueMinor`.

On receipt of `Q` milli at unit cost `C` micro:

```text
newValueMinor = oldValueMinor + round(Q * C / 1_000_000_000)
newQtyMilli   = oldQtyMilli + Q
newAvgMicro   = round((oldQtyMilli * oldAvgMicro + Q * C) / newQtyMilli)
```

On issue of `Q` milli:

```text
issueValueMinor = round(Q * avgCostMicro / 1_000_000_000)
newValueMinor   = oldValueMinor - issueValueMinor
newQtyMilli     = oldQtyMilli - Q
```

If `newQtyMilli == 0`, `newValueMinor` must be `0`; any residual is posted as a rounding adjustment (audited) so valuation does not drift.

`valueMinor` is authoritative for valuation; `avgCostMicro` is derived and used for issues.

### 13.2 COGS

```text
lineCogsMinor = sum over consumed items of
                round(consumedMilli * avgCostMicro / 1_000_000_000)
```

The COGS is snapshotted on the sale line and posted to the ledger in the same transaction.

### 13.3 Negative stock

If stock is negative, issues use the last known average and the valuation report shows a warning. Negative stock is an exception, not a normal state.

---

## 14. Stock movements and balances

### 14.1 Movement types

| Type | Sign | Source |
|---|---|---|
| `opening` | + | Initial migration/seed |
| `receipt` | + | Goods receipt |
| `sale` | − | Sale posting |
| `refund_return` | + | Refund with stock return |
| `transfer_out` | − | Transfer dispatch |
| `transfer_in` | + | Transfer receipt |
| `transfer_cancel` | + | Transfer cancellation |
| `waste` | − | Waste log |
| `adjustment` | ± | Manual adjustment |
| `count_adjustment` | ± | Count posting |
| `return_to_supplier` | − | Purchase return |
| `production_in` | + | Assembly output |
| `production_out` | − | Assembly input |

### 14.2 Rules

- Movements are append-only and carry `refType`/`refId`, `reasonCode`, `actorId`, `terminalId`, `businessDate` and `idempotencyKey`.
- A movement's `valueMinor` uses the average at the time of posting.
- The balance projection is updated in the same transaction.
- A movement without a reference is allowed only for `opening` and `adjustment`, and both require approval.
- Movement replay must reproduce the balance exactly (I-01).

---

## 15. Stock counts

- A count has a scope (full store or selected items/lots).
- Blind count: the counter does not see the system quantity.
- `varianceMilli = countedMilli - systemMilliAtStart`.
- A variance above the configured threshold requires manager approval.
- Posting creates one `count_adjustment` movement per line, with the average cost at posting time.
- A count cannot be posted into a closed period.
- A count is immutable after posting; a correction is a new count.

---

## 16. Transfers

- Dispatch: `transfer_out` at source; status `in_transit`.
- Receive: `transfer_in` at destination with the same lot, expiry and cost; status `received`.
- Cancel before receive: `transfer_cancel` restores the source; status `cancelled`.
- In-transit stock is visible in a virtual "in transit" report.
- A transfer cannot make the source negative without an approved override.
- Transfers between stores in the same installation only in v1.

---

## 17. Waste

- Waste requires item, store, quantity, reason code and actor.
- Optional lot and photo.
- Posting creates a `waste` movement and a loss journal entry at average cost.
- Reason codes: `expired`, `spoiled`, `spilled`, `quality`, `staff`, `other`.
- Waste is reported by reason, value and item; it is never netted against sales.

---

## 18. Purchasing and payables

### 18.1 Purchase order

- Draft → approved → partially received → received → closed/cancelled.
- Approval threshold by total value (configuration).
- Over-receipt requires approval.
- A PO can be cancelled before any receipt; after receipt, it is closed, not deleted.

### 18.2 Goods receipt

- Partial receipts are allowed.
- Each line creates/updates a lot (if lot-tracked) and a `receipt` movement.
- The moving average is updated.
- Payable is recorded at the invoice/receipt value (see below).
- Receipt, stock, lot and payable post in one transaction.

### 18.3 Supplier invoice matching

- Match invoice lines to receipt lines.
- Tolerance (provisional): quantity 0%, price ±2%.
- Outside tolerance requires approval and a reason.
- Match status: `unmatched`, `matched`, `exception`, `approved_exception`.

### 18.4 Payments and aging

- Partial payments allowed.
- A payment cannot exceed the outstanding balance without owner approval.
- Aging buckets: current, 1–30, 31–60, 61–90, 90+.

### 18.5 Returns

- A return references a receipt and a lot.
- It creates a negative movement at the original lot cost and reduces the payable.
- The original receipt is not edited.

---

## 19. Ledger postings

### 19.1 Chart of accounts (seed)

| Code | Account | Type |
|---|---|---|
| 1000 | Cash on Hand | Asset |
| 1010 | Card Clearing | Asset |
| 1100 | Accounts Receivable | Asset |
| 1200 | Inventory | Asset |
| 2000 | Accounts Payable | Liability |
| 2100 | VAT Payable (output) | Liability |
| 2110 | VAT Receivable (input) | Asset |
| 2200 | Tips Payable | Liability |
| 2300 | Customer Credit / Loyalty | Liability |
| 3000 | Owner's Equity | Equity |
| 4000 | Sales Revenue | Revenue |
| 4100 | Service Revenue | Revenue |
| 4200 | Delivery Revenue | Revenue |
| 4900 | Discounts | Contra-revenue |
| 4910 | Loyalty Redemption | Contra-revenue |
| 5000 | COGS | Expense |
| 5100 | Inventory Loss / Waste | Expense |
| 5200 | Cash Short / Over | Expense/Income |

### 19.2 Posting table

| Event | Debit | Credit |
|---|---|---|
| Sale | Cash/Card/AR = grand; Discounts = discountEx; COGS = cost | Sales Revenue = grossEx; VAT Payable = tax; Service/Delivery Revenue; Tips Payable; Inventory = cost |
| Refund | Sales Revenue = grossEx refunded; VAT Payable = tax refunded; Inventory = cost returned | Discounts = discountEx refunded; Cash/Card/AR = refund; COGS = cost returned |
| Goods receipt | Inventory = net; VAT Receivable = input tax | Accounts Payable = total |
| Supplier payment | Accounts Payable | Cash/Bank |
| Purchase return | Accounts Payable | Inventory; VAT Receivable |
| Waste | Inventory Loss | Inventory |
| Count gain | Inventory | Inventory Loss |
| Count loss | Inventory Loss | Inventory |
| Cash short | Cash Short/Over | Cash |
| Cash over | Cash | Cash Short/Over |
| Tip payout | Tips Payable | Cash |
| Credit sale | Accounts Receivable | Sales Revenue; VAT Payable |
| Credit payment | Cash | Accounts Receivable |

**Every journal entry must balance.** The domain constructor rejects an unbalanced entry. There is no override.

---

## 20. Cash shifts and Z-reports

### 20.1 Shift

- One open shift per terminal.
- Opening float is a `cash_movement` of type `float`.
- Cash in/out, drops and payouts require a reason and actor.

### 20.2 Expected cash

```text
expectedCash = openingFloat
             + cashSales
             - cashRefunds
             + cashIn
             - cashOut
             - drops
```

- `variance = countedCash - expectedCash`.
- Variance is posted to `Cash Short/Over` in the shift-close transaction.

### 20.3 Z-report

- Generated once per shift at close.
- Contains: sales by method, tax, discounts, voids, refunds, cash movements, expected, counted, variance, hash.
- Append-only.
- A shift cannot close twice.
- X-reports are read-only snapshots and do not close the shift.

---

## 21. Loyalty and credit

### 21.1 Loyalty

- Earn: `points = floor(eligibleNetExTax / earnRateMinor)`, configuration per store.
- Redeem: `valueMinor = points * redeemRateMinor`, cannot exceed balance.
- The points ledger is append-only.
- Redemption is posted as `4910 Loyalty Redemption` (contra-revenue) in v1.
- Points expiry is deferred to a later phase.

### 21.2 Customer credit

- A customer has a credit limit.
- A credit sale increases the receivable and the credit ledger.
- A payment reduces both.
- A credit sale above the limit requires manager approval.
- Write-off requires owner approval and is audited.

---

## 22. Idempotency

- Every mutating financial/stock request carries an `Idempotency-Key` (ULID).
- Scope: endpoint + store + terminal.
- `requestHash` is a canonical hash of the validated payload.
- Duplicate key + same hash → return the original result.
- Duplicate key + different hash → `IDEMPOTENCY_CONFLICT`.
- Records expire after 7 days (TTL), except those linked to financial documents (kept with the document).

---

## 23. Worked examples

### 23.1 Sale with discount, tax and recipe

**Order:** 2 × Large Latte with oat milk. Menu price 60.00 + oat 10.00 = 70.00 each. Order discount 10%. VAT 14% inclusive. Cash tendered 150.00.

| Step | Calculation | Result |
|---|---|---|
| Line gross | (6000 + 1000) × 2 | 14000 minor (140.00) |
| Discount 10% | 1400 | 1400 minor |
| Line net incl. tax | 14000 − 1400 | 12600 minor (126.00) |
| Tax | round(12600 × 1400 / 11400) | 1547 minor |
| Net ex-tax | 12600 − 1547 | 11053 minor |
| Gross ex-tax | 14000 − round(14000 × 1400 / 11400) | 12281 minor |
| Discount ex-tax | 12281 − 11053 | 1228 minor |
| Grand total | 12600 | 126.00 |
| Change | 15000 − 12600 | 2400 minor (24.00) |

**Recipe consumption (2 units, with wastage):**

| Item | Per unit | Wastage | Consumed |
|---|---|---|---|
| Espresso beans | 18 g | 5% | 37.800 g |
| Oat milk (replaces milk) | 200 ml | 2% | 408.000 ml |
| Cup | 1 pc | 0% | 2 pc |
| Lid | 1 pc | 0% | 2 pc |

**COGS** (illustrative unit costs):

| Item | Consumed | Unit cost | COGS |
|---|---|---|---|
| Beans | 37.800 g | 0.80 EGP/g | 30.24 |
| Oat milk | 408.000 ml | 0.05 EGP/ml | 20.40 |
| Cups | 2 | 1.50 EGP | 3.00 |
| Lids | 2 | 0.30 EGP | 0.60 |
| **Total** | | | **54.24** |

**Posting:**

```text
Dr Cash                 126.00
Dr Discounts             12.28
   Cr Sales Revenue             122.81
   Cr VAT Payable                15.47

Dr COGS                  54.24
   Cr Inventory                  54.24
```

Debits = 126.00 + 12.28 = 138.28; credits = 122.81 + 15.47 = 138.28. Balanced.

### 23.2 Refund of one latte

Refund one of the two units, proportional allocation:

| Step | Calculation | Result |
|---|---|---|
| Gross incl. | 14000 / 2 | 7000 |
| Discount incl. | 1400 / 2 | 700 |
| Net incl. | 7000 − 700 | 6300 |
| Tax | round(6300 × 1400 / 11400) | 774 |
| Net ex-tax | 6300 − 774 | 5526 |
| Gross ex-tax | 7000 − round(7000 × 1400 / 11400) | 6140 |
| Discount ex-tax | 6140 − 5526 | 614 |

**Posting:**

```text
Dr Sales Revenue         61.40
Dr VAT Payable            7.74
   Cr Discounts                  6.14
   Cr Cash                      63.00

Dr Inventory             27.12
   Cr COGS                      27.12
```

Debits = 61.40 + 7.74 = 69.14; credits = 6.14 + 63.00 = 69.14. Balanced.

### 23.3 Goods receipt and moving average

Existing: 5,000 ml at 0.50 EGP/ml (avg 500,000 micro), value 2,500 minor.
Receive: 12,000 ml at 0.50 EGP/ml (unit cost 500,000 micro).

```text
newValue = 2500 + round(12,000,000 × 500,000 / 1e9) = 2500 + 6000 = 8500
newQty   = 17,000 ml
newAvg   = round((5000 × 500,000 + 12,000,000 × 500,000) / 17,000,000)
         = round(8,500,000,000 / 17,000,000)
         = 500,000 micro
```

### 23.4 Stock count variance

System 17,000 ml, counted 16,500 ml, variance −500 ml, avg 570,588 micro.

```text
value = round(-500,000 × 570,588 / 1e9) = -285 minor
```

```text
Dr Inventory Loss        2.85
   Cr Inventory                 2.85
```

---

## 24. Invariant test list (minimum)

1. `sum(payments) == grandTotal` for 10,000 generated orders.
2. `netEx + tax == netIncl` per line, within the defined rounding.
3. `sum(allocated discounts) == order discount`.
4. Journal debits == credits for every generated event.
5. `sum(movements) == balance` after replay.
6. FEFO order is stable and correct across ties.
7. Recipe consumption is deterministic and snapshotted.
8. COGS equals the sum of movement values for a sale.
9. Refund never exceeds the refundable amount.
10. Sequence numbers are unique under concurrency.
11. Idempotency returns one result.
12. Closed periods reject postings.
13. No float in persisted money/quantity (static check + runtime guard).
14. Business date is correct around the 04:00 boundary and DST.
15. Negative stock is impossible without an override movement.
16. Z-report expected cash matches cash movements.
17. Moving average never drifts when quantity returns to zero.
18. Projections rebuild to zero difference.
