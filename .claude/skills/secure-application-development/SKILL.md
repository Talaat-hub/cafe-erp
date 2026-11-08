---
name: secure-application-development
description: Procedure for threat modeling, boundary validation, authorization, secrets, audit, and Electron/DB hardening in Cafe ERP. Adds no authority.
---

# Secure Application Development

## When to use

Every slice, and especially auth, files, devices, licensing, IPC, and anything crossing a trust boundary.

## Governing documents (authoritative)

- `docs/11-SECURITY-AND-OPERATIONS.md`
- `docs/03-ARCHITECTURE.md` §4, §14
- `docs/09-DEVELOPER-PLAYBOOK.md` §10
- `docs/10-INTEGRATIONS-AND-DEVICES.md` §16–§17

If this skill conflicts with a document, the document wins.

## Procedure

1. Name the assets and the trust boundary the slice touches (`03-ARCHITECTURE` §4).
2. Validate every boundary input with Zod; reject unknown fields; cap size.
3. Enforce authorization in the use case; scope every query by `storeId`; deny by default.
4. Keep secrets in the OS keychain; never in source, logs, errors, bundles, or the renderer.
5. Redact tokens, passwords, PINs, raw serials, MACs, phone numbers, and card references in logs.
6. Harden Electron per the checklist: isolation, sandbox, CSP, allowlist, no remote content.
7. Harden the DB: loopback bind, least-privilege roles, immutable collections, validators.
8. Validate files: path allowlist, no traversal, type/size checks, atomic write.
9. Validate devices: adapters, timeouts, schema, no `eval`, fixed PowerShell.
10. Confirm sensitive actions write audit events; confirm the hash chain verifies.
11. Run secret scan, bundle scan, and dependency audit.
12. Report findings with severity, impact, reproduction, and options. Do not quietly patch.

## Verification

```text
npm run test:security
npm run scan:secrets
npm run scan:bundle
npm audit --audit-level=high
```

## Forbidden

- Secrets or raw hardware identifiers in any output.
- UI-only authorization.
- `eval`, `new Function`, dynamic `require`, unvalidated `shell.openExternal`.
- Remote content in the renderer.
- New dependency without an ADR.
- Silently accepting a critical/high finding.

## Output

Return boundary analysis, checklist verdict, findings with severity, tests added, and residual risks.
