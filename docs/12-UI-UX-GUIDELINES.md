# 12 — UI/UX Guidelines

**Status:** Approved; Gate 0 signed 2026-11-09
**Owner:** Technical Director
**Last review:** 2026-11-09

The UI is used by a cashier under pressure, with a queue, a noisy room, and a machine that may be slow. Speed and clarity beat decoration.

---

## 1. Principles

1. **Speed first.** A common order is completed in the fewest actions. Target: 3-item order in ≤ 20 s.
2. **Keyboard and touch.** Every core action works with both.
3. **Forgiving.** Destructive actions are confirmable; mistakes are reversible through void/refund, not silent edits.
4. **Visible state.** The user always knows the shift, terminal, user, connection, printer and license state.
5. **Honest.** Errors say what happened, what to do, and a support code. No vague "something went wrong".
6. **Bilingual by design.** Arabic and English are first-class; RTL is not an afterthought.
7. **No surprise money.** Totals, tax, discounts and change are always visible and explained.

---

## 2. Layout regions (POS)

```text
┌──────────────────────────────────────────────────────────────────────┐
│ Header: store · terminal · user · shift · health · language · lock    │
├───────────────┬──────────────────────────────────┬───────────────────┤
│ Categories /  │ Product grid / search results    │ Order panel       │
│ favorites     │                                  │ lines, qty, notes │
│               │                                  │ totals, actions   │
├───────────────┴──────────────────────────────────┴───────────────────┤
│ Footer: shortcuts · status messages · printer/queue indicators       │
└──────────────────────────────────────────────────────────────────────┘
```

- The order panel is always visible on desktop.
- The primary action (Pay) is the largest, fixed target.
- Search is focused by default when no order is active.
- Category navigation never hides the cart.

---

## 3. Keyboard map (default, configurable)

| Key | Action |
|---|---|
| `F2` / `Ctrl+K` | Focus search |
| `F3` | Attach customer |
| `F4` | Discount |
| `F5` | Hold order |
| `F6` | Pay |
| `F7` | Print / reprint |
| `F8` | Void line/order |
| `F9` | Shift menu |
| `F10` | Main menu |
| `Enter` | Confirm / add |
| `Esc` | Back / close modal |
| `+` / `-` | Quantity |
| `Delete` | Remove selected line (with confirmation if sent) |
| `Ctrl+P` | Print receipt |
| `Ctrl+Shift+L` | Lock session |

Shortcuts are shown in a help overlay (`F1`) and are remappable per terminal.

---

## 4. Touch targets and density

- Minimum target: 44 × 44 px.
- Primary actions: 56 px height.
- Product tiles: large enough for a finger; show name, price, availability.
- Avoid hover-only affordances.
- Avoid tiny icon-only buttons for destructive actions; use label + icon.
- Spacing scale: 4 / 8 / 12 / 16 / 24 / 32.

---

## 5. Required states

Every screen must define:

| State | Requirement |
|---|---|
| Loading | Skeleton or spinner with context; no layout jump |
| Empty | Explain what to do next, with a primary action |
| Error | Typed message, cause if safe, retry, support code |
| Permission | Explain the required role; offer supervisor approval where allowed |
| Offline | Core offline is normal; show only if the Store Node is unreachable |
| Maintenance | Blocking screen with support code and retry |
| Stale projection | Banner with last-good timestamp and rebuild action |
| License grace | Non-blocking banner with days left and renew action |
| License read-only | Persistent banner; new sales disabled; export/backup enabled |
| Printer offline | Queue indicator; retry; reprint; do not block payment |

---

## 6. Feedback and confirmations

- Show pending state on submit; disable the button; prevent double submit (idempotency is server-side too).
- Success: brief, specific toast (`Receipt queued`, `Payment recorded`).
- Failure: persistent, actionable, with a code.
- Destructive actions: confirmation with the consequence and the amount/quantity.
- Supervisor approval: modal with the action, amount, reason, and a PIN/password field. Never reveal which users have permission.
- Do not stack modals more than two deep.
- Auto-dismiss only non-critical toasts; errors stay until dismissed.

---

## 7. Money and quantity display

- Right-align amounts; use tabular numerals.
- Show currency once per column/header, not on every line, except totals.
- Negative amounts use a minus sign, not red alone.
- Show the tax breakdown on the payment/receipt screen: net, tax rate, tax, total.
- Show discounts with reason and approver where policy allows.
- Quantities show the unit and precision (e.g., `250 ml`, `2 pc`).
- Never round differently from the domain; display is a formatter over stored integers.

---

## 8. Arabic and RTL

- Use logical CSS properties (`margin-inline-start`, not `margin-left`).
- Mirror directional icons (back/forward, chevrons).
- Do not mirror numbers, clocks, or currency symbols incorrectly.
- Use an Arabic-capable font (e.g., IBM Plex Sans Arabic, Cairo) with Latin fallback.
- Test with real Arabic product names, modifiers and receipts, not `???`.
- Arabic-Indic digits are configurable per store/user; totals must remain unambiguous.
- Mixed Arabic/Latin text: isolate runs to avoid bidi surprises.
- Receipts and invoices have their own golden fixtures.

---

## 9. Accessibility

- Keyboard-only core journey.
- Visible focus ring.
- Labels for all inputs; no placeholder-only labels.
- Contrast ≥ 4.5:1 for text, ≥ 3:1 for large text/UI.
- No color-only meaning (pair with icon/text).
- Respect reduced motion.
- Screen-reader labels for icon buttons.
- Error messages associated with fields.

---

## 10. Receipt preview

- Before printing an invoice, show a preview.
- Receipts print automatically after payment; a preview is optional and configurable.
- Reprint shows a `REPRINT` marker and requires a reason.
- Preview uses the same render model as the printer, not a separate HTML mock.

---

## 11. Design tokens (baseline)

| Token | Value |
|---|---|
| Font | Latin: Inter/system; Arabic: IBM Plex Sans Arabic |
| Base size | 14 px UI, 16 px body, 24–32 px totals |
| Radius | 6 px controls, 10 px cards |
| Spacing | 4-based scale |
| Color | Neutral base + one primary + semantic success/warning/danger/info |
| Contrast | WCAG AA |
| Motion | ≤ 150 ms for state changes; none for money updates |

Exact tokens live in `packages/ui`. Changing a token is a two-way door unless it affects accessibility.

---

## 12. Screen inventory

| Screen | Key elements | Notes |
|---|---|---|
| Login / PIN | User list, PIN pad, password fallback, lockout message | Fast user switching |
| POS | Categories, products, search, cart, totals, pay | Default screen |
| Tables | Areas, table status, open orders | Transfer/merge/split |
| Held orders | List, resume, discard (with reason) | Survives restart |
| Payment | Methods, split, cash tendered, change, reference, tip | Sum must equal total |
| Receipt preview | Render model, print, reprint | Same model as printer |
| Shift open | Float count, terminal, user | One open shift |
| Shift close / Z | Expected vs counted, variance, breakdown | Irreversible |
| Menu admin | Categories, products, variants, modifiers, recipes, prices, availability | Validation heavy |
| Inventory | Items, stores, lots, stock card, counts, transfers, waste | Reason codes |
| Purchasing | Suppliers, POs, receipts, invoices, payments | Approval thresholds |
| Reports | Dashboard, sales, products, inventory, COGS, tax, cash, audit | Filters + export |
| Finance | Accounts, journals, periods, trial balance | Balanced only |
| Users / roles | Users, roles, permissions, approvals | Least privilege |
| Settings | Store, tax, locale, numbering, devices, backup, license | Dangerous changes guarded |
| Devices | Scan, bind, test print/drawer/scale | Hints, not auto-binding |
| License | Status, fingerprint state, activate, transfer | Read-only on expiry |
| Audit | Search, verify, export | Read-only |
| Support | Health, logs, support bundle | Redacted |

---

## 13. Anti-patterns (reject in review)

- A modal on top of a modal on top of a modal.
- Saving on blur without feedback.
- Hiding the cart to show a full-screen menu.
- Tiny icon-only destructive buttons.
- Auto-printing an invoice without preview when the customer is waiting.
- Blocking the sale because a printer is offline.
- Showing raw error stacks or English-only errors in Arabic UI.
- Color-only status.
- Recomputing money in the UI.
- A "quick fix" that changes a posted sale.
- Infinite spinners without a timeout or retry.

---

## 14. UI acceptance checklist

- [ ] Core journey works keyboard-only.
- [ ] Arabic and English with real content; RTL correct.
- [ ] Loading, empty, error, permission, offline, maintenance, stale, grace and read-only states exist.
- [ ] Money and quantity formatting matches the domain.
- [ ] Destructive actions confirm and explain.
- [ ] No double submit; pending state visible.
- [ ] Contrast and focus pass.
- [ ] Receipt preview matches printed output.
- [ ] No business logic in components.
- [ ] No secrets or raw hardware identifiers in the UI.
