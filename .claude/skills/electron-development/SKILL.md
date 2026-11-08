---
name: electron-development
description: Procedure for Electron main/preload/renderer work, IPC allowlists, window lifecycle, and hardening in Cafe ERP. Use for any slice touching the desktop shell. Adds no authority.
---

# Electron Development

## When to use

Any slice touching the Electron main process, preload, window lifecycle, IPC, updater, or packaging.

## Governing documents (authoritative)

- `docs/03-ARCHITECTURE.md` §3.2, §6, §14
- `docs/11-SECURITY-AND-OPERATIONS.md` §3, §12
- `docs/10-INTEGRATIONS-AND-DEVICES.md` (if devices)
- ADR-009, ADR-015, ADR-016, ADR-021

If this skill conflicts with a document, the document wins.

## Procedure

1. Decide placement: privileged work in main; UI in renderer; nothing privileged in renderer.
2. Create `BrowserWindow` with `contextIsolation: true`, `sandbox: true`, `nodeIntegration: false`, `nodeIntegrationInWorker: false`, `webviewTag: false`.
3. Expose a **single typed allowlist** in preload. No `ipcRenderer`, no generic `invoke`, no dynamic channel names.
4. Validate every IPC payload with the shared Zod schema; reject unknown fields.
5. Set CSP: no `unsafe-eval`; `connect-src` limited to the Store Node.
6. Block `will-navigate` and `setWindowOpenHandler` except an explicit allowlist.
7. Deny permission requests by default. Disable DevTools in production.
8. Keep tokens in `safeStorage`; never return them to the renderer.
9. Add a test that an unknown IPC channel and a malformed payload are rejected.

## Verification

```text
npm run lint && npm run typecheck && npm test -- --run
```

- Security settings asserted in a test, not only in code.
- IPC rejection test present.
- No secret or raw hardware identifier in the renderer bundle.

## Forbidden

- `nodeIntegration`, `webviewTag`, remote module, `webSecurity: false`.
- `eval`, `new Function`, dynamic `require`.
- Device I/O or DB access in the renderer.
- Business rules in main.
- Importing `UniversalHardware.js`.

## Output

Return the IPC contract, security settings, tests added, and any packaging impact.
