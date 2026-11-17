---
name: desktop-packaging-and-release
description: Procedure for Windows installer, provisioning, code signing, upgrades, rollback, and release evidence in Cafe ERP. Adds no authority.
---

# Desktop Packaging and Release

## When to use

Slices touching the installer, provisioning, service setup, code signing, updates, upgrade, rollback, or release artifacts.

## Governing documents (authoritative)

- `docs/11-SECURITY-AND-OPERATIONS.md` §11–§12
- `docs/06-DELIVERY-PLAN.md` §8
- ADR-016, ADR-019
- `docs/13-TEST-STRATEGY.md` §2.8–§2.11

If this skill conflicts with a document, the document wins.

## Procedure

1. Confirm the target: Windows 10/11 x64, per-user install, offline-first.
2. Installer checks prerequisites (OS, arch, RAM, disk) with typed messages.
3. Detect an existing official MongoDB Community installation and verify a supported version. **Never bundle, embed, auto-download or redistribute the server (ADR-019, accepted 2026-11-09).** If missing or too old, stop with `MONGO_PREREQUISITE_MISSING` and guide the user to MongoDB's official distribution.
4. Provision the single-node replica set idempotently; create the app DB user and roles.
5. Install the Store Node as a Windows service; apply migrations; seed defaults; health check.
6. Create the passphrase-encrypted recovery kit (Argon2id + AES-256-GCM, no raw key; passphrase never stored) and require the principal to store it off-machine, apart from the passphrase.
7. Upgrade: verify backup, take pre-upgrade backup, install, migrate, health check, smoke journey.
8. Rollback: restore backup + previous installer; no down migrations.
9. Sign releases when a certificate exists; until then use checksum-verified manual installers and disclose the risk.
10. Prove install, upgrade, rollback, and restore on a clean VM; record duration and operator.

## Verification

```text
# on a clean Windows VM
installer.exe /S
curl http://127.0.0.1:4780/health
# restore drill
restore.ps1 -Archive <path> -Manifest <path>
```

- Install, upgrade, rollback, restore each recorded with evidence.
- No secret in the installer or bundle.
- Health green after each step.

## Forbidden

- Bundling MongoDB server binaries before legal clearance.
- Unsigned auto-update.
- Down migrations in production.
- Claiming a restore without performing it on a different machine.
- Shipping a build without a checksum.

## Output

Return install/upgrade/rollback/restore evidence, signing status, residual risks, and release checklist verdict.
