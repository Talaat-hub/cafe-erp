---
name: react-typescript-development
description: Procedure for React + TypeScript renderer work in Cafe ERP, including strict typing, state boundaries, forms, and RTL-safe components. Adds no authority.
---

# React + TypeScript Development

## When to use

Any renderer slice: screens, components, forms, local state, data fetching, i18n/RTL.

## Governing documents (authoritative)

- `docs/12-UI-UX-GUIDELINES.md`
- `docs/03-ARCHITECTURE.md` §3.2, §13
- `docs/02-REQUIREMENTS.md` (cited IDs)
- `docs/13-TEST-STRATEGY.md` §2.5

If this skill conflicts with a document, the document wins.

## Procedure

1. TypeScript `strict: true`. No `any`; parse at boundaries with Zod.
2. Keep business state out of components. Server state via TanStack Query; local UI state via Zustand; forms via react-hook-form + shared Zod schemas.
3. Call the service only through the typed RPC client. No `fetch` to arbitrary hosts, no Node APIs.
4. Model all states: loading, empty, error, permission, offline, maintenance, stale, license grace/read-only.
5. Format money/quantity/date with `packages/format`. Never compute money in the UI.
6. Use logical CSS properties (`margin-inline-start`). Mirror directional icons. Test with real Arabic content.
7. Ensure keyboard paths and visible focus for every action.
8. Prevent double submit with a pending state; the server enforces idempotency too.
9. Add component tests for states and RTL; add an E2E step if the slice touches a journey.

## Verification

```text
npm run lint && npm run typecheck && npm test -- --run
```

- No `any`/`@ts-ignore` hiding a defect.
- States covered by tests.
- Arabic/RTL reviewed with real strings.

## Forbidden

- Business logic or money math in components.
- Direct DB/file/device/secret access.
- Remote content or `dangerouslySetInnerHTML` with untrusted input.
- Hiding the cart to show a full-screen menu.
- Color-only status; icon-only destructive buttons.

## Output

Return components changed, state matrix, RTL/accessibility notes, and tests added.
