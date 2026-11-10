# 02 — Requirements

**Status:** Approved; Gate 0 signed 2026-11-09
**Owner:** Technical Director
**Last review:** 2026-11-09

---

## 1. How to read this document

- **ID:** stable identifier `AREA-NNN`. IDs are never reused.
- **Behavior:** an observable rule, not an implementation.
- **Acceptance / rejection:** how a tester proves it, including the failure path.
- **Priority:** `M` must (v1 release blocker), `S` should (v1 unless traded), `C` could (deferred by default).

A requirement is not "done" because code exists. It is done when the acceptance is demonstrated on the exact commit and the rejection path is tested.

**Traceability:** every slice brief cites requirement IDs; every slice report maps delivered behavior back to them. A requirement with no slice is either deferred explicitly or a planning defect.

**Changing a requirement** requires a change request (`templates/CHANGE-REQUEST.md`) and, if it affects scope, a principal decision.

---

## 2. Global requirements

| ID | Behavior | Acceptance / rejection | Pri |
|---|---|---|---|
| GLB-001 | All core journeys work with no internet connection. | Airplane-mode E2E: open shift → order → pay → print (fake or local printer) → report → close shift. No blocking network call. | M |
| GLB-002 | There is one source of truth per fact; balances and reports are derived and rebuildable. | Rebuild command reproduces every balance and report projection with zero difference. | M |
| GLB-003 | Every multi-part write is atomic. | Kill the process between steps; on restart either the whole sale exists or none of it does. No orphan payment, movement or journal. | M |
| GLB-004 | Submitting the same operation twice produces one result. | Double-click and retry after timeout produce one sale, one payment, one receipt job. Duplicate returns the original result. | M |
| GLB-005 | Financial entries, stock movements, audit events and sent messages are append-only. | Attempted update/delete is rejected by the application and by the DB role. Corrections are reversals. | M |
| GLB-006 | Every boundary input is parsed and validated; unknown fields are rejected. | API/IPC/device/file tests with malformed, extra, oversized and wrong-type payloads return typed errors. | M |
| GLB-007 | Authorization is computed once and enforced where the data lives. | A cashier calling a manager-only API directly is denied; UI hiding alone is not accepted. | M |
| GLB-008 | Errors are typed, stable and actionable. | Every error has a code, a user message, and a correlation ID; no stack traces in the UI. | M |
| GLB-009 | Sensitive actions are audited. | Every void, refund, discount override, price change, stock adjustment, period close, login failure and license change produces an audit event. | M |
| GLB-010 | Performance budgets are met on the reference machine. | M-1..M-3 in the charter measured on a named dataset and machine. | M |
| GLB-011 | Secrets never appear in source, logs, errors, bundles or the renderer. | Secret scan, bundle scan, log inspection; no token, key or password in output. | M |
| GLB-012 | UI and printed documents support Arabic and English, including RTL. | Full journey in both locales with real Arabic content; no clipped text or reversed layout. | M |
| GLB-013 | Core flows are keyboard-operable and meet contrast/label basics. | Keyboard-only journey; automated axe scan; manual contrast check. | S |
| GLB-014 | The store can export all its data in a documented format. | Full export produces a readable archive and a manifest; re-import is tested or explicitly documented as unsupported. | M |
| GLB-015 | Power loss or crash does not corrupt committed data. | Repeated hard-kill during sales and receipts; integrity check passes on restart. | M |
| GLB-016 | Retention and deletion rules are defined and enforced. | Financial records retained per policy; customer PII deletion path respects legal retention; evidence in tests. | M |

---

## 3. Foundation

| ID | Behavior | Acceptance / rejection | Pri |
|---|---|---|---|
| FND-001 | A clean Windows machine can install and launch the app. | Installer on a fresh VM; app reaches the POS login without manual steps beyond documented prerequisites. | M |
| FND-002 | The app shows a health state for store service, database, disk and printers. | Stop the DB → blocking maintenance screen with support code; restore → recovers without reinstall. | M |
| FND-003 | Schema migrations run on startup, forward-only, with a recorded version. | Empty DB and previous-release fixture both migrate; checksum mismatch blocks startup with a typed error. | M |
| FND-004 | A verified backup is taken before any migration. | Migration test asserts backup exists and restore succeeds before schema change. Delivered in **Slice 1.3**. Slice 1.2 runs migration 0001 on an empty database only, so there is no data to back up yet. | M |
| FND-005 | Only one desktop instance controls the store service. | Launching twice focuses the first instance; no duplicate writers. | M |
| FND-006 | A support bundle can be produced locally. | Bundle contains redacted logs, version, migration state, health and config summary; no secrets or raw PII. | M |
| FND-007 | Update checks are optional and never block operation. | Offline → no error; online → check runs in background with user-visible result. | S |
| FND-008 | Crash recovery is visible and safe. | Simulated crash mid-sale → restart shows recovery result; no partial documents. | M |

---

## 4. Point of sale (POS)

| ID | Behavior | Acceptance / rejection | Pri |
|---|---|---|---|
| POS-001 | A user can open an order for dine-in (with table), takeaway, delivery or pickup. | Each type creates an order with the right fields; dine-in requires a free table or explicit override. | M |
| POS-002 | A user can add products, variants, modifiers, quantities and notes. | Cart totals update correctly; modifier min/max enforced; rejection names the violated rule. | M |
| POS-003 | Price is resolved from the active price list, variant, modifier deltas and channel. | Test matrix of channel × time × variant; no price is read from the UI. | M |
| POS-004 | Line and order discounts are supported with permission thresholds. | Discount above threshold requires supervisor approval; totals and tax recalculate correctly. | M |
| POS-005 | An order can be sent to the kitchen with routing by category. | Kitchen job is created once, routed to the configured printer/KDS, and marked sent. Failure is visible and retryable. | M |
| POS-006 | An order can be held and resumed. | Hold persists across app restart; resume restores lines, customer and table. | M |
| POS-007 | Tables can be transferred, merged and split; a bill can be split by item or amount. | Each operation preserves a single audit trail; no item is charged twice or lost. | S |
| POS-008 | Payments support cash, card (manual), wallet, credit and split payments. | Sum of payments equals grand total; cash change is correct; overpayment on non-cash is rejected. | M |
| POS-009 | A receipt prints after payment and can be reprinted. | First print is automatic; reprint requires permission and is audited with a reason. | M |
| POS-010 | Items and orders can be voided before payment with a reason and approval. | Void after kitchen send requires manager approval; audit records actor, reason, before/after. | M |
| POS-011 | A paid sale can be refunded fully or partially, linked to the original. | Refund creates a reversal ledger and stock return; original sale is unchanged; totals reconcile. | M |
| POS-012 | A product can be marked unavailable (86) and restored. | 86 hides/blocks the product at POS; restore is audited; in-flight orders are handled per rule. | M |
| POS-013 | A customer can be attached; loyalty points can be earned and redeemed. | Points ledger is append-only; redemption cannot exceed balance; phone is normalized and unique. | S |
| POS-014 | Tips, service charge and delivery fee are supported and posted separately. | Each appears on the receipt and in the ledger under its own account. | S |
| POS-015 | Order submission is idempotent. | Double-click, retry and duplicate network/IPC delivery produce one order and one payment. | M |
| POS-016 | Order and line notes are printed and visible to the kitchen. | Arabic and English notes render correctly; notes are length-limited and sanitized. | M |
| POS-017 | The POS works keyboard-first with configurable shortcuts. | A 3-item order can be completed without a mouse; shortcuts documented in-app. | S |
| POS-018 | Table status (free, occupied, reserved, dirty) is visible and auditable. | Status changes are timestamped; no order can be opened on an occupied table without merge/override. | S |

---

## 5. Menu and recipes

| ID | Behavior | Acceptance / rejection | Pri |
|---|---|---|---|
| MEN-001 | Categories, products and variants can be created, edited, archived and ordered. | Archived items disappear from POS but remain on historical sales; ordering persists. | M |
| MEN-002 | Modifier groups define min/max/required and per-option price deltas. | POS enforces min/max; invalid selection is rejected with the group name. | M |
| MEN-003 | Each sellable variant can have a recipe (BOM) of ingredients and quantities. | Recipe version is snapshotted on sale; changing a recipe never changes historical cost. | M |
| MEN-004 | Modifier options can add, replace or remove ingredients. | Oat-milk substitution consumes oat milk instead of milk; test proves both directions. | M |
| MEN-005 | Combos/bundles can be sold as one price with component tracking. | Combo price is used; component stock is deducted; combo cannot be edited into a negative price. | S |
| MEN-006 | Products can be available by time window, day and sales channel. | Breakfast item is blocked at 18:00; channel rules apply at POS and delivery. | S |
| MEN-007 | Price lists support channels (dine-in, takeaway, delivery) with effective dates. | Price change is versioned; historical sales keep their snapshot. | S |
| MEN-008 | Each product maps to a tax category. | Tax report ties to sales by category; changing a category does not alter history. | M |
| MEN-009 | Menu can be imported/exported as a documented file. | Round-trip preserves IDs, prices and recipes; invalid file is rejected with row-level errors. | C |
| MEN-010 | Product images are optional and local. | Missing image shows a placeholder; oversized/invalid file is rejected. | C |

---

## 6. Inventory

| ID | Behavior | Acceptance / rejection | Pri |
|---|---|---|---|
| INV-001 | Items have a base unit, optional purchase unit, conversion factor and fixed precision. | 1 L milk = 1000 ml; quantities persist as integer thousandths; invalid conversion is rejected. | M |
| INV-002 | Stock is tracked per item, store and lot. | Dry, chiller, freezer, bar and front stores are separate; transfers and counts use the same model. | M |
| INV-003 | Lot-tracked items record lot code, received date, expiry and supplier. | Expired lot is blocked or warned per policy; expiry is visible on stock screens. | M |
| INV-004 | Consumption uses FEFO (first-expiry, first-out) within the store. | Sale consumes the earliest-expiring lot first; ties break by received date; test proves order. | M |
| INV-005 | Sales deduct ingredients through the recipe at the configured posting point. | Posting on payment (default) deducts once; reprint does not deduct again. | M |
| INV-006 | Manual movements are supported: receipt, issue, transfer, waste, adjustment, return, production. | Each movement requires a reason code where applicable and is append-only. | M |
| INV-007 | Stock counts can be full or partial and blind. | Counter does not see system quantity; variance requires approval; posting creates one adjustment movement per line. | M |
| INV-008 | Transfers move stock between stores with an in-transit state. | Dispatch reduces source; receipt increases destination; cancellation restores source; no stock is lost. | M |
| INV-009 | Waste is logged with item, lot, quantity, reason and optional photo. | Waste reduces stock and posts a loss; report groups by reason and value. | M |
| INV-010 | Par levels and reorder points produce a reorder list. | List includes suggested quantity and last cost; no automatic purchase order without approval. | S |
| INV-011 | Expiry alerts list lots by days-to-expiry. | Configurable window; expired items are visually distinct; alerts are exportable. | S |
| INV-012 | Inventory valuation uses moving weighted average per item/store. | Receipts update average; issues use current average; valuation report ties to movement replay. | M |
| INV-013 | Negative stock is blocked by default with a supervisor override. | Sale with insufficient stock is rejected; override requires permission, reason and audit. | M |
| INV-014 | A stock card shows every movement for an item/store with running balance. | Running balance equals sum of movements at every row; export matches screen. | M |
| INV-015 | Simple production/assembly can consume ingredients into a semi-finished item. | Output lot is created; inputs are consumed atomically; cost rolls up. | C |

---

## 7. Purchasing

| ID | Behavior | Acceptance / rejection | Pri |
|---|---|---|---|
| PUR-001 | Suppliers have contact, tax ID, payment terms and active status. | Duplicate tax ID is warned; inactive supplier cannot receive new POs. | M |
| PUR-002 | Purchase orders are created, approved and partially or fully received. | Approval threshold enforced; over-receipt requires approval; status transitions are audited. | M |
| PUR-003 | Goods receipt creates lots, updates stock and records the payable. | Receipt with expiry and lot code; stock and AP post in one transaction. | M |
| PUR-004 | Supplier invoices can be matched to receipts within a tolerance. | Price/quantity mismatch outside tolerance requires approval; match status is visible. | S |
| PUR-005 | Supplier payments and aging are tracked. | Partial payments allowed; aging buckets correct; payment cannot exceed balance without approval. | S |
| PUR-006 | Purchase returns/credit notes reverse stock and payable. | Return references the receipt; original documents unchanged; ledger balances. | S |
| PUR-007 | Item price history is visible per supplier. | Last cost and trend; receiving updates history without rewriting it. | S |

---

## 8. Cash and shifts

| ID | Behavior | Acceptance / rejection | Pri |
|---|---|---|---|
| CSH-001 | A shift opens with a counted float per terminal and user. | Only one open shift per terminal; float is recorded as a cash movement. | M |
| CSH-002 | Cash in/out (payout, drop, float adjustment) requires a reason. | Every movement appears in the shift and Z-report; no untyped cash change. | M |
| CSH-003 | An X-report can be produced mid-shift without closing. | Report is read-only; repeated X-reports are allowed and logged. | S |
| CSH-004 | A Z-report closes the shift with counted cash and variance. | Expected cash = float + cash sales − cash refunds + in − out − drops; variance is explicit. | M |
| CSH-005 | Opening the drawer without a sale is audited. | No-sale open requires permission and reason; event is in the audit log. | M |
| CSH-006 | Shift handover records the outgoing and incoming user. | Handover requires counted cash or explicit acceptance of variance. | S |

---

## 9. Finance

| ID | Behavior | Acceptance / rejection | Pri |
|---|---|---|---|
| FIN-001 | A seeded chart of accounts exists and can be extended by the owner. | Every posting maps to an account; deleting an account with postings is blocked. | M |
| FIN-002 | Sales, refunds, receipts, purchases, payments, waste and adjustments post automatically. | Each event produces a balanced journal entry; mapping is documented and tested. | M |
| FIN-003 | Manual journals require balanced debits/credits and approval. | Unbalanced entry is rejected; approval and reason are audited. | S |
| FIN-004 | A trial balance can be produced for any period. | Debits = credits; drill-down to source document. | M |
| FIN-005 | A lightweight P&L and balance sheet can be produced. | Figures tie to the ledger; unsupported accounting areas are labelled, not faked. | S |
| FIN-006 | Output and input tax reports are produced per period. | Ties to sales/purchases; rate changes are versioned. | M |
| FIN-007 | Periods can be closed and locked; reopening requires owner approval. | Posting into a closed period is rejected; reopen is audited with reason. | M |
| FIN-008 | Customer receivables and supplier payables are tracked. | Aging and balances tie to ledgers; write-off requires approval. | S |
| FIN-009 | Posted entries are never edited or deleted; corrections are reversals. | Attempted edit is rejected; reversal creates a linked opposite entry. | M |
| FIN-010 | Financial reports export to CSV/XLSX and PDF. | Export matches screen totals; file opens in standard tools. | M |

---

## 10. Reporting

| ID | Behavior | Acceptance / rejection | Pri |
|---|---|---|---|
| RPT-001 | A dashboard shows today's sales, orders, average ticket, cash position and low-stock alerts. | Figures tie to detail reports; refresh is explicit and timestamped. | S |
| RPT-002 | Sales reports cover day, shift, terminal, user, channel and payment method. | Totals tie to Z-reports and ledger. | M |
| RPT-003 | Product, category and hour-of-day reports are available. | Quantities and revenue tie to sale lines; timezone is the store's. | M |
| RPT-004 | Discounts, voids and refunds are reported with actor and reason. | Every row links to an audit event; totals tie to ledger. | M |
| RPT-005 | Inventory consumption and waste reports are available. | Quantities tie to movements; cost uses the posting-time average. | M |
| RPT-006 | COGS and gross margin are reported per product/category/period. | Margin = net revenue − COGS; unknown-cost lines are flagged, not zeroed. | S |
| RPT-007 | Cash variance is reported per shift and user. | Ties to Z-reports; trend visible. | S |
| RPT-008 | The audit trail is searchable by actor, action, entity and date. | Results are read-only and exportable; hash verification status is shown. | M |
| RPT-009 | All reports support filters and export. | Date range, store, terminal and user filters; export matches on-screen totals. | M |

---

## 11. Printing

| ID | Behavior | Acceptance / rejection | Pri |
|---|---|---|---|
| PRN-001 | Receipts print on 58 mm and 80 mm ESC/POS printers in Arabic and English. | Golden byte fixtures for both widths and both languages; logo and QR render; cut works. | M |
| PRN-002 | Kitchen tickets route by category to one or more printers. | Item routing matrix tested; a failed route is visible and retryable. | M |
| PRN-003 | A4 invoices print with legal fields and a store-unique number. | Number is allocated in the sale transaction; Arabic shaping is correct; PDF is reproducible. No tax-authority submission in v1 (ADR-023). | M |
| PRN-004 | Print jobs are queued, retried and reprintable without blocking the sale. | Printer offline → sale succeeds, job queued, retry succeeds; reprint is audited. | M |
| PRN-005 | Printers can be configured and tested from settings. | Test page prints on the selected printer; wrong selection produces a typed error. | M |
| PRN-006 | The cash drawer can be opened via the printer kick command. | Drawer opens on cash sale and on authorized no-sale; event is audited. | M |
| PRN-007 | Expiry/cup labels can be printed (optional). | Label content is configurable; unsupported printer fails safely. | C |

---

## 12. Devices and hardware discovery

| ID | Behavior | Acceptance / rejection | Pri |
|---|---|---|---|
| DEV-001 | Device I/O is behind typed adapters with deterministic fakes. | Tests run with fake printer, drawer, scanner, scale and payment; no real device required in CI. | M |
| DEV-002 | A barcode scanner can populate search/cart as a keyboard wedge. | Scan of a known SKU adds the item once; unknown code shows a typed error; rapid scans do not duplicate. | S |
| DEV-003 | A weighing scale can provide a stable weight over a supported protocol. | Fake scale fixture returns weight; timeout and unstable reading produce typed errors. **v1 default: disabled (D-021); enable per café only after a tested protocol.** | C |
| DEV-004 | Card payment is recorded through a manual confirmation adapter in v1. | Cashier confirms terminal result; reference is stored; void/refund links to the original payment. | M |
| DEV-005 | A customer display can be added later behind an adapter. | Interface defined; no v1 implementation required. | C |
| DEV-006 | A kitchen display (KDS) can be added later behind an adapter. | Interface defined; no v1 implementation required. | C |
| DEV-007 | The app can scan connected hardware on demand and return a normalized inventory. | Scan returns system, USB, serial/COM, printer and PnP devices with stable keys, warnings and duration; no UI block. | S |
| DEV-008 | Device roles are bound explicitly by the user, not by auto-classification. | User selects receipt printer, kitchen printer, scale and scanner; binding persists across restart. | M |
| DEV-009 | Discovered device keys are stable across scans and reboots. | Shuffled enumeration order produces the same keys; no index-based IDs. | M |
| DEV-010 | The app computes a privacy-preserving machine fingerprint from multiple hardware identifiers. | Same machine → same fingerprint; raw serials/MACs are never logged or sent to the renderer. | M |
| DEV-011 | Fingerprint matching tolerates a single component change but detects a different machine. | Disk-only change → allowed with audit; board + disk change → reactivation required; 0 matches → read-only. | M |
| DEV-012 | Device-change watching runs only while the setup screen is open. | Close screen → polling stops; failures back off; no idle CPU burn. | S |
| DEV-013 | Hardware scan results are redacted for the renderer and logs. | Payload contains no raw serial, MAC or PnP instance string; diagnostics require explicit export. | M |

---

## 13. Users, roles and approvals

| ID | Behavior | Acceptance / rejection | Pri |
|---|---|---|---|
| USR-001 | Users have a unique username, display name, role set and active flag. | Duplicate username rejected; deactivated user cannot log in; history keeps the name. | M |
| USR-002 | Roles are permission sets; permissions are checked in the application layer. | Role matrix test: owner, manager, cashier, barista, storekeeper, accountant, auditor. | M |
| USR-003 | Login supports password and POS PIN, with lockout after repeated failures. | Lockout threshold and duration configured; failure is audited; no user enumeration. | M |
| USR-004 | Sensitive actions can require a supervisor approval. | Approval modal requires a permitted user's PIN/password; the approver is recorded. | M |
| USR-005 | Staff can clock in/out and shifts record attendance. | Time entries are append-only with correction workflow; totals exportable. | C |
| USR-006 | An idle session locks without losing the open order. | Lock after configured idle time; unlock restores the cart; wrong PIN does not clear it. | S |
| USR-007 | Password/PIN policy is configurable and enforced. | Minimum length/entropy; PIN uniqueness where required; hashes use Argon2id. | M |

---

## 14. Settings

| ID | Behavior | Acceptance / rejection | Pri |
|---|---|---|---|
| SET-001 | Store profile, currency, tax, locale, timezone and business-day boundary are configurable. | Changing currency is blocked after the first sale; tax changes are versioned and dated. | M |
| SET-002 | Legal receipt/invoice fields are configurable. | Store name, address, tax registration, phone, logo and footer appear on printouts. | M |
| SET-003 | Document numbering is configurable per document type and terminal. | Prefix, padding and reset rule; sequence gaps are impossible in normal operation. | M |
| SET-004 | Backup schedule, destination and retention are configurable. | Invalid destination rejected; schedule runs; retention prunes only expired backups. | M |
| SET-005 | Device bindings and printer profiles are configurable. | Test print per device; bad config is rejected with a typed error. | M |
| SET-006 | License status and activation are visible. | Shows licensee, store, lease expiry, fingerprint match state and support code. | M |
| SET-007 | Feature flags are local, explicit and audited. | Enabling a flag is audited; flags cannot silently change money behavior. | S |
| SET-008 | Data import is limited to documented formats with dry-run and validation. | Dry-run reports row errors; commit is atomic; no partial import. | C |

---

## 15. Audit

| ID | Behavior | Acceptance / rejection | Pri |
|---|---|---|---|
| AUD-001 | The audit log is append-only and hash-chained. | Each entry links to the previous hash; verification detects any edit, deletion or reorder. | M |
| AUD-002 | Sensitive actions are covered by audit events. | Coverage test enumerates actions and asserts an event; missing coverage fails CI. | M |
| AUD-003 | Chain verification runs on demand and at startup. | Tamper fixture is detected with the first bad entry identified. | M |
| AUD-004 | Audit events can be filtered and exported. | Export is read-only and includes verification status. | S |

---

## 16. Licensing

| ID | Behavior | Acceptance / rejection | Pri |
|---|---|---|---|
| LIC-001 | A signed license file can be activated offline. | Valid signature + matching fingerprint activates; invalid signature is rejected with a typed error. | M |
| LIC-002 | License verification uses an embedded public key only. | No private key or symmetric secret ships in the app; bundle scan confirms. | M |
| LIC-003 | A 30-day lease expires visibly and locks new sales without data loss. | Countdown and warnings before expiry; on expiry new sales are blocked and the app is read-only; grace days are configurable and default to 0; every state is audited. | M |
| LIC-004 | Expiry never blocks access to existing data, backup or export. | Read-only mode allows viewing, printing and export; new sales blocked. | M |
| LIC-005 | Activation is bound to a machine fingerprint with a documented match policy. | Exact match, partial match and mismatch behave per policy; each is audited. | M |
| LIC-006 | A license can be transferred to a new machine through support. | Old activation is revoked; new license is bound; no data loss. | S |
| LIC-007 | Clock tampering is detected without punishing honest clock drift. | Backward jump beyond tolerance warns and limits; NTP drift is tolerated. | S |
| LIC-008 | Feature entitlements are enforced in the application layer. | A feature not in the license is denied even if the UI is bypassed. | S |

---

## 17. Operations

| ID | Behavior | Acceptance / rejection | Pri |
|---|---|---|---|
| OPS-001 | A clean-machine installer exists and is documented. | Install, launch, uninstall on a fresh Windows VM; prerequisites checked. | M |
| OPS-002 | Upgrade from the previous release preserves data and can roll back. | Upgrade fixture; rollback to previous installer with a pre-upgrade backup. | M |
| OPS-003 | Backups are encrypted, scheduled and access-controlled. | Encryption verified; wrong key fails; retention works. | M |
| OPS-004 | A restore is performed on a different machine and timed. | Restore drill evidence: duration, row counts, reconciliation, sign-off. | M |
| OPS-005 | Health and diagnostics are visible and exportable. | Service, DB, disk, printer, license and migration states; support bundle. | M |
| OPS-006 | Full data export is available without the app. | Documented archive and manifest; restore/import path tested or documented. | M |
| OPS-007 | Logs are structured, rotated and redacted. | No PII/secrets; correlation ID; retention configurable. | M |
| OPS-008 | Low disk space is detected before it corrupts writes. | Threshold warning and safe stop; no partial write; recovery documented. | M |

---

## 18. Localization and accessibility

| ID | Behavior | Acceptance / rejection | Pri |
|---|---|---|---|
| L10N-001 | The UI supports Arabic and English with full RTL mirroring. | Both locales on every core screen; icons/directional controls mirror; no clipping. | M |
| L10N-002 | Printed documents support Arabic and English. | Receipt/invoice golden fixtures in both languages; Arabic shaping and alignment correct. | M |
| L10N-003 | Numbers, dates, currency and business dates are formatted per locale. | Arabic-Indic vs Latin digits configurable; dates unambiguous; currency symbol correct. | M |
| L10N-004 | Core flows meet basic accessibility. | Keyboard-only, visible focus, labels, 4.5:1 contrast, no color-only meaning. | S |

---

## 19. Requirement-to-phase map (summary)

| Phase | Requirement areas |
|---|---|
| 1 | FND, GLB-001/003/005/006/011, OPS-001/003/005, USR-001/002/003 |
| 2 | POS-001/002/003/008/009/015, MEN-001/002/008, RPT-002, AUD-001/002 |
| 3 | INV-001..005/012/013, MEN-003/004 |
| 4 | INV-006..011/014, PUR-001..007 |
| 5 | CSH-001..006, POS-010/011, FIN-009, RPT-004/007 |
| 6 | PRN-001..006, DEV-001..004/007..013 |
| 7 | FIN-001..010, RPT-001..003/005/006/009 |
| 8 | POS-013/014/017/018, USR-004..007, RPT-008 |
| 9 | LIC-001..008, OPS-002/004/006, L10N-001..004 |
| 10 | Release criteria, pilot, manuals |

`C`-priority requirements are not scheduled unless promoted by a change request.
