# 14 — Glossary

**Status:** Approved; Gate 0 signed 2026-11-09
**Owner:** Technical Director
**Last review:** 2026-11-09

Use these terms consistently in code, UI, documents and tests. Do not invent synonyms.

| Term | Meaning |
|---|---|
| **ADR** | Architecture Decision Record. A one-page decision with context, alternatives, consequences and reversal cost. |
| **AR / AP** | Accounts Receivable (customers owe the store) / Accounts Payable (the store owes suppliers). |
| **Base unit** | The smallest unit in which an item's stock is stored and counted (piece, gram, millilitre). |
| **BOM** | Bill of Materials. The recipe: ingredients and quantities that make one sellable unit. |
| **Business date** | The `YYYY-MM-DD` date a transaction belongs to, computed from the store timezone and business-day boundary (default 04:00). |
| **Business day boundary** | The local time at which one business day rolls into the next (default 04:00). |
| **Cash drawer** | The physical money drawer, usually kicked open by the receipt printer. |
| **COGS** | Cost of Goods Sold. The inventory cost of what was sold, snapshotted at posting. |
| **Contra-revenue** | An account that reduces revenue (discounts, loyalty redemption), recorded separately from sales. |
| **Credit note** | A document that reduces a supplier payable or a customer receivable. |
| **ESC/POS** | The command language used by most thermal receipt printers. |
| **FEFO** | First-Expiry, First-Out. Consume the lot with the earliest expiry first. |
| **FIFO** | First-In, First-Out. Consume the oldest received lot first. v1 uses FEFO for perishables. |
| **GRN** | Goods Receipt Note. The document recording what was actually received from a supplier. |
| **HID** | Human Interface Device. A barcode scanner in keyboard-wedge mode appears as a keyboard. |
| **Idempotency key** | A unique key that makes a repeated request return the original result instead of creating a duplicate. |
| **Invoice** | The A4 legal document for a sale, with a store-unique number and tax fields. |
| **KDS** | Kitchen Display System. A screen that replaces or supplements kitchen tickets. Deferred. |
| **Lot** | A batch of an item with a received date, optional expiry and supplier. |
| **Micro-minor** | One millionth of a minor unit. Used for unit cost precision (`avgCostMicro`). |
| **Minor unit** | The smallest currency unit (piaster = 1/100 EGP). Money is stored as an integer count of minor units. |
| **Modifier** | An option added to a product (milk type, syrup, extra shot), with a price delta and optional ingredient effects. |
| **Moving weighted average** | Inventory valuation method: each receipt updates the average cost per base unit. |
| **Par level** | The desired stock level; used with reorder points to suggest purchases. |
| **PnP** | Windows Plug and Play. Device enumeration via `Get-PnpDevice` and related APIs. |
| **Projection** | A derived, rebuildable read model (daily sales, stock valuation, COGS). Never the source of truth. |
| **Receipt** | The customer's thermal printout for a sale. |
| **Reversal** | A new entry that exactly offsets a previous financial or stock entry. The original is never edited. |
| **Shift** | A cash session opened by a user on a terminal, with a float and a close (Z-report). |
| **SKU** | Stock Keeping Unit. A unique identifier for a sellable or stock item. |
| **SSPL** | Server Side Public License, the license of MongoDB Community Server. The server is never bundled or redistributed; MongoDB Community from the official distribution is a documented prerequisite (ADR-019). |
| **Store Node** | The headless Node service that owns domain rules, writes and MongoDB. |
| **Terminal** | A client machine with the Desktop app and its attached devices. |
| **ULID** | Universally Unique Lexicographically Sortable Identifier. Used for business document IDs. |
| **Variant** | A sellable form of a product (Small/Medium/Large, single/double). |
| **Void** | Cancelling an order or line **before** payment. |
| **Z-report** | The end-of-shift report that closes a shift and records expected vs counted cash and variance. |
| **X-report** | A mid-shift snapshot that does not close the shift. |
| **Wastage** | An allowance for loss in a recipe (spillage, trim), expressed in basis points. |
| **Basis point (bp)** | One hundredth of a percent. 1400 bp = 14%. |
| **Machine fingerprint** | A privacy-preserving hash derived from multiple hardware identifiers, used as an input to license binding. Not a security control by itself. |
| **Hardware discovery** | On-demand enumeration of connected devices (USB, serial, printers, PnP) for setup. Classification is a hint, not authority. |
| **Device binding** | An explicit mapping from a role (receipt printer, scale) to a stable device key and transport profile. |
| **Outbox** | A durable queue of side effects (print jobs, events) written in the same transaction as the business change. |
| **Idempotent print job** | A print job that can be retried or acknowledged twice without printing twice or changing money/stock. |
| **Grace period** | Optional days after lease expiry, default **0**, granted only by the principal. If granted, the app still works before read-only mode. |
| **Read-only mode** | The license-expired state where new sales are blocked but data can be viewed, printed, exported and backed up. |
| **Support bundle** | A redacted diagnostic archive produced locally for support. |
| **Reconciliation** | Proving that a derived value equals its source of truth (balance vs movements, projection vs truth, debits vs credits). |
