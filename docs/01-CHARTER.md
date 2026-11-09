# 01 — Project Charter

**Project:** Cafe ERP (working title)
**Version:** 1.0
**Status:** Approved; Gate 0 signed 2026-11-09
**Owner:** Mahmoud Talaat (principal)
**Technical Director:** AI TD session
**Date:** 2026-11-09

---

## 1. Purpose

Cafe ERP is an **offline-first desktop system** for cafés, coffee shops, bakeries and small restaurants. It replaces the combination of a cash-register app, a spreadsheet, a paper stock book and a shoebox of supplier invoices with one coherent system that:

- takes orders and payments quickly at the counter;
- deducts ingredients through recipes, including lots and expiry;
- controls purchasing, receiving and supplier balances;
- closes each cash shift with an honest variance;
- posts every financial event to a balanced ledger;
- prints customer receipts, kitchen tickets and A4 invoices;
- gives the owner a daily picture of sales, stock, waste, cost and margin;
- keeps an append-only audit trail of who did what.

The product is **sold per store** as a licensed desktop application. It must run on a modest Windows machine with no reliable internet, survive power cuts, and be supportable by a small team.

---

## 2. Intake status

The principal delegated domain design ("think of everything a café could have and apply your ideas"). Intake is therefore **partial and explicit**:

- The principal supplied the business context, stack, repository, and an integration module.
- Domain policy that would normally require the principal (tax rate, currency, licensing terms, payment integration, e-invoicing) was recorded as a **provisional, reversible default** in `07-DECISIONS.md` §4 and confirmed or deferred at Gate 0 on 2026-11-09.
- The builder must not treat an unconfirmed default as a signed requirement.

**Gate 0 status:** approved on 2026-11-09 (5.1=A, 5.2=A, 5.3=A, 5.4=C, 5.5=C custom). See `16-GATE-0-REPORT.md` §5 and §8.

---

## 3. Users, devices, environment

| User | Device | Environment | Primary jobs |
|---|---|---|---|
| Cashier | Counter PC / touchscreen, receipt printer, cash drawer, scanner | Noisy, fast, interruptions, shared login | Open shift, take order, take payment, print receipt, reprint, void with approval |
| Barista / kitchen | Kitchen printer or KDS screen | Heat, steam, hands busy | Read tickets, mark done, 86 items |
| Storekeeper | Back-office PC or same counter PC | Stockroom, chiller, freezer | Receive goods, count stock, transfer, log waste |
| Manager | Back-office PC | Office | Menu, prices, staff, discounts, shift close, reports, purchasing |
| Owner | Laptop, occasionally the store PC | Off-site | Daily sales, margin, stock value, tax, audit, exports |
| Support engineer | Remote / on-site | Customer machine | Diagnose, backup, restore, upgrade, license transfer |

**Platform:** Windows 10/11 x64 (primary). macOS and Linux are **out of scope for v1** (see ADR-013).
**Connectivity:** core journeys must work with no internet. Internet is optional for updates and support.
**Language:** Arabic and English, full RTL support. Default locale is configurable per store.
**Store topology:** one store per installation in v1. Multi-terminal LAN is deferred but the architecture reserves the boundary (ADR-014).

---

## 4. Smallest sellable journey

> A cashier opens a shift with a counted float, takes a dine-in order (two drinks, one with an oat-milk substitution), applies no discount, takes cash, prints a receipt, and the system deducts the milk, coffee and cup from the correct store. The owner opens the daily report and sees the sale, the tax, the cost and the stock movement. The cashier closes the shift, counts the drawer, and the Z-report explains every piaster.

This journey is the acceptance target for **Phase 2** and must remain working at every later gate. If it breaks, the release is not shippable regardless of new features.

---

## 5. Success metrics

| # | Metric | Target | Measured by |
|---|---|---|---|
| M-1 | Order entry time, 3-item order, trained cashier | median ≤ 20 s | E2E timing + pilot observation |
| M-2 | Sale commit latency (payment → receipt job queued) | p95 ≤ 300 ms | integration benchmark |
| M-3 | App cold start to usable POS | ≤ 8 s | startup benchmark |
| M-4 | Lost or duplicated sales under 1,000 simulated interruptions | 0 | fault-injection suite |
| M-5 | Stock balance vs movement replay | 0 difference | reconciliation test |
| M-6 | Ledger debits vs credits | 0 difference, every posting | property test + DB check |
| M-7 | Backup restore on a different machine | ≤ 30 min, verified row counts | restore drill |
| M-8 | Pilot operation without data loss | 2 consecutive weeks, 1–2 cafés | pilot log |
| M-9 | Receipt print success on supported printers | ≥ 99.5% of jobs, retry included | outbox metrics |
| M-10 | Critical/high security findings at release | 0 open | security review |
| M-11 | Arabic receipt/invoice rendering defects | 0 blocking defects in pilot | pilot log |

---

## 6. Non-goals for v1

Explicitly **not** in v1, even if requested later:

- cloud multi-branch consolidation, HQ dashboards, franchise royalties;
- native iOS/Android apps and online ordering / delivery-aggregator integration;
- full statutory accounting (complete double-entry ERP, payroll, fixed assets, bank reconciliation);
- direct e-invoicing submission to the Egyptian Tax Authority (fields reserved, integration deferred);
- direct card-terminal SDK integration (manual confirmation adapter only in v1);
- AI demand forecasting, dynamic pricing, recommendation engines;
- multi-currency, multi-company, consolidation;
- macOS/Linux builds;
- KDS hardware and customer-display hardware (interfaces reserved, implementations deferred);
- RFID, fingerprint, biometric, and camera-based features;
- e-commerce, loyalty marketplace, gift cards across stores;
- custom report builder (fixed reports + CSV/XLSX export in v1).

Any of these requires a change request and a new ADR. "While we are here" is not authority.

---

## 7. Profile statement

**Primary profile:** Offline desktop tool
**Additional profiles:** Financial / records system; Licensed commercial app

**Risk packs applied:**

| Pack | Why | Core rule |
|---|---|---|
| Money | Prices, tax, payments, ledger, payables | Integer minor units; defined rounding points; reconciliation |
| Identity | Staff, roles, approvals, audit | Deny by default; one authorization computation; enforced at data layer |
| Offline | No internet at the counter | Local store service; idempotency keys; single-writer per store; visible sync state |
| Devices / files | Printers, drawer, scanner, scale, backups, imports | Adapters + fakes; validate type/size/content; device I/O only in main process |
| Licensing | Sold per store | Verify before data access; public keys only; graceful read-only expiry |

**Gate evidence must cite these profiles and packs.** A reviewer must be able to see which checks applied.

---

## 8. Constraints

| Constraint | Value | Consequence |
|---|---|---|
| Stack | Electron + TypeScript + React; Node service; MongoDB | No alternative database without ADR |
| Platform | Windows 10/11 x64 | Installer, services, PowerShell provisioning |
| Connectivity | Offline-first | Local MongoDB; no hard cloud dependency |
| Language | Arabic + English, RTL | Every screen and printed document |
| Default market | Egypt (provisional) | EGP, VAT 14%, Africa/Cairo timezone, Arabic receipts |
| Topology | Single store per install (v1) | No tenant isolation in v1; boundary reserved for LAN |
| Team | Small (1–2 builders + TD + principal) | Slice-based plan; no parallel architecture work |
| Budget | Not stated | Escalate before any paid service, certificate or hardware purchase |
| Deadline | Not stated | Slice estimates only; calendar confirmed at Gate 0 |

---

## 9. Commercial model (provisional)

| Item | Default | Status / confirm by |
|---|---|---|
| Unit of sale | Per store / per machine | Gate 8 |
| License | 30-day renewable lease; principal-issued signed unlock | Decided (Gate 0, ADR-012) |
| Activation | Offline signed license file bound to a hashed hardware fingerprint (MAC included, never stored raw) | Decided (Gate 0) |
| Expiry behaviour | New transactions blocked; **read-only** (data always exportable) | Decided (Gate 0) |
| Price | Not set by TD; principal decision | Gate 8 |
| Trial | Optional; must not weaken data safety | Gate 8 |

---

## 10. Assumptions (and what would falsify each)

| # | Assumption | Falsified if | Impact if false |
|---|---|---|---|
| A-1 | One store per installation is acceptable for v1 | Pilot needs two simultaneous terminals at launch | Multi-terminal moves into Phase 1–2; architecture change |
| A-2 | Windows-only is acceptable for v1 | A paying customer requires macOS | Packaging and device layer change |
| A-3 | EGP, VAT 14%, prices tax-inclusive | Principal or pilot confirms otherwise | Tax engine configuration; receipt wording |
| A-4 | Arabic + English are both required at launch | Pilot is English-only | RTL and Arabic printing can be deferred, not removed |
| A-5 | No internet is required for core operation | Cloud backup or e-invoicing becomes mandatory | Offline sync design moves earlier |
| A-6 | Manual card-terminal confirmation is acceptable | Customer demands integrated card payments | Payment integration phase and vendor dependency |
| A-7 | E-invoicing is not legally required at launch | Legal requirement applies to a café | That café needs a separate solution; v1 is unchanged and discloses this (ADR-023) |
| A-8 | Catalogue ≤ 500 products and ≤ 300 ingredients per store | Larger catalogue | Index and UI performance work |
| A-9 | One currency per store | Multi-currency required | Data model and reporting change |
| A-10 | Owner maintains recipes, or accepts manual stock mode | Recipes are not maintained | Stock/COGS unreliable; must sell manual mode honestly |
| A-11 | A single-node MongoDB replica set can be installed and supported on customer machines | Installer cannot provision it reliably | Atomicity design must change (major) |
| A-12 | The principal's "universal code" is a discovery/fingerprint helper, not a certified driver | It is required as-is for a specific device | Adapter scope changes; see `10-INTEGRATIONS-AND-DEVICES.md` §10 |

---

## 11. Gate ownership

| Gate | Decision | Signer | Reviewer |
|---|---|---|---|
| Gate 0 | Scope, non-goals, defaults, Phase 1 authorization | Principal | Fresh session or human |
| Gate 1 | Walking skeleton accepted | Principal | Fresh session |
| Gate 2 | First complete journey accepted | Principal | Fresh session |
| Gate 3–9 | One slice each | Principal | Fresh session |
| Release | Ship / do not ship | Principal | Fresh session + human pilot owner |

The builder **never** signs its own gate. Silence is rejection.

---

## 12. Definition of project success

The project succeeds when a real café runs its counter, stock and daily cash on this system for two consecutive weeks, with:

- no lost or duplicated sales;
- stock and ledger reconciliation at zero difference;
- a restore performed successfully on a different machine;
- a manager who can close the day without calling support;
- an owner who trusts the numbers enough to make a purchasing decision from them.

Feature count is not success. Trust is.
