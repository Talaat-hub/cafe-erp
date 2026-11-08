---
name: desktop-ui-ux-design
description: Procedure for POS-grade desktop UI/UX in Cafe ERP: layout, keyboard/touch, states, RTL/Arabic, accessibility, and money display. Adds no authority.
---

# Desktop UI/UX Design

## When to use

Any screen, form, dialog, or interaction design in the desktop app.

## Governing documents (authoritative)

- `docs/12-UI-UX-GUIDELINES.md`
- `docs/02-REQUIREMENTS.md` (cited IDs)
- `docs/13-TEST-STRATEGY.md` §2.5

If this skill conflicts with a document, the document wins.

## Procedure

1. Write the user task and the speed target (e.g. 3-item order ≤ 20 s).
2. Lay out the POS: header state, categories, product grid, always-visible cart, fixed primary action.
3. Define keyboard and touch paths for every action; document shortcuts.
4. Enumerate states: loading, empty, error, permission, offline, maintenance, stale projection, license grace, read-only, printer offline.
5. Specify confirmations for destructive actions, with amount/quantity and consequence.
6. Specify supervisor approval modal: action, amount, reason, PIN field; never reveal who has permission.
7. Check RTL: logical properties, mirrored directional icons, Arabic font, real content.
8. Check accessibility: focus ring, labels, 4.5:1 contrast, 44 px targets, no color-only meaning.
9. Check money display: right-aligned, tabular, formatter only.
10. List component tests and any E2E step.

## Verification

- Keyboard-only walkthrough of the journey.
- Arabic and English with real strings.
- All states reachable in a test or story.
- No modal deeper than two levels.

## Forbidden

- Hiding the cart to show a full-screen menu.
- Hover-only affordances.
- Icon-only destructive buttons.
- Recomputing money in the UI.
- Infinite spinner without timeout/retry.

## Output

Return wireframe/state list, keyboard map, RTL and accessibility notes, and tests required.
