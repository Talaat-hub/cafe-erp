# 11 — Security and Operations

**Status:** Approved; Gate 0 signed 2026-11-09
**Owner:** Technical Director
**Last review:** 2026-11-09

This document defines the security baseline, the data-protection rules, and the operational procedures that make the product supportable. A feature that cannot be operated, backed up and restored is not finished.

---

## 1. Security principles

1. **Least privilege.** The renderer, the service, the DB user and the OS account each get only what they need.
2. **Trust boundaries are explicit.** See `03-ARCHITECTURE.md` §4.
3. **Validate every boundary.** API, IPC, files, devices, PowerShell output, license files.
4. **Enforce where the data lives.** UI checks are affordances, not controls.
5. **Secrets have custody and rotation.** No secret in source, logs, errors, bundles or the renderer.
6. **Audit is append-only.** Sensitive actions are recorded and tamper-evident.
7. **Backups are restored before they are trusted.**
8. **Fail safe, not open.** On doubt, block the unsafe action and preserve data.
9. **Honest language.** Describe controls and limits; never claim impossibility.
10. **Report bad news early.** A vulnerability found at the gate is expensive.

---

## 2. Threat model (STRIDE-lite)

| Asset | Threat | Control | Residual risk |
|---|---|---|---|
| Sales and money | Tampering, duplicate, deletion | Transactions, append-only, hash chain, DB roles, reconciliation | Insider with DB access |
| Stock | Falsified counts/adjustments | Approval, reason, audit, reconciliation | Collusion |
| Customer PII | Disclosure, over-retention | Minimization, redaction, retention, anonymization | OS-level compromise |
| Staff credentials | Theft, brute force | Argon2id, lockout, short sessions, PIN scope | Shared POS machine |
| License | Bypass, cloning | Ed25519 signature, fingerprint, read-only expiry | Determined attacker with binary patching |
| Local DB | Unauthorized access | Loopback bind, auth, OS account, disk encryption guidance | Admin/root attacker |
| Backups | Theft, loss | Encryption, access control, offsite copy, restore drill | Lost passphrase |
| Devices | Malicious bytes, wrong device | Adapters, validation, timeouts, explicit binding | Driver-level compromise |
| Update channel | Supply-chain injection | Signed updates, checksum, staged rollout, rollback | Stolen signing key |
| PowerShell discovery | Command injection, AV flag | Fixed scripts, no interpolation, `execFile`, timeouts | OS policy blocks |
| Renderer | XSS, remote content, IPC abuse | Sandbox, contextIsolation, CSP, allowlist, validation | Compromised npm dependency |
| Audit | Repudiation | Hash chain, append-only, export | Full DB rewrite by admin |

---

## 3. Electron hardening checklist

Required for every build:

- [ ] `contextIsolation: true`
- [ ] `sandbox: true`
- [ ] `nodeIntegration: false`
- [ ] `nodeIntegrationInWorker: false`
- [ ] `webviewTag: false`
- [ ] `enableRemoteModule` absent/false
- [ ] Preload exposes a **narrow allowlist**, not `ipcRenderer` or a generic proxy
- [ ] Every IPC payload validated with Zod; unknown fields rejected
- [ ] CSP set; no `unsafe-eval`; `connect-src` limited to the Store Node
- [ ] `will-navigate` blocked except an explicit allowlist
- [ ] `setWindowOpenHandler` denies by default
- [ ] Permission requests denied by default
- [ ] `shell.openExternal` only with an allowlisted scheme/host
- [ ] DevTools disabled in production
- [ ] No remote module, no `eval`, no `new Function`, no dynamic `require`
- [ ] No secrets in renderer memory or bundle
- [ ] ASAR integrity / code signing (where available)
- [ ] Dependency audit clean of critical/high
- [ ] Bundle scan for private keys, tokens, test credentials

A failed checklist item blocks the gate.

---

## 4. Store Node security

- Bind to `127.0.0.1` in v1. No `0.0.0.0`.
- Per-install bearer token, rotated on reinstall; stored in OS keychain; never in the renderer.
- **Credential custody until Slice 1.3 (R-030):** `provision.json` and the migration credential file are owner-only ACL files readable by the interactive desktop user. They hold only provisioning and migration credentials, never appear in the renderer, logs or support bundles, and are a time-boxed residual for the Gate-1 skeleton.
- **Credential custody target (Slice 1.3):** the Store Node runs under a dedicated Windows service account; provisioning secrets move to the recovery kit; the desktop user can read only `client.json`.
- Origin check and request size limits.
- Zod validation on every route; unknown fields rejected.
- Rate limit on auth and sensitive endpoints.
- Typed error envelope; no stack traces.
- No CORS wildcard.
- Graceful shutdown with in-flight transaction completion.
- Health endpoint exposes no secrets.
- No directory listing, no static file serving outside the app.

---

## 5. MongoDB security

- Bind to `127.0.0.1`.
- Cafe ERP owns its MongoDB instance on loopback port **27018** (D-022). Port 27017 is left to any customer-installed service; the provisioner must refuse to adopt or stop a foreign listener.
- Authentication enabled; dedicated app user with least privilege.
- Separate roles:
  - app user: read/write on application collections, no admin;
  - migration user: schema/index changes, used only by migrations;
  - backup user: read + `mongodump`, no writes.
- Immutable collections: application user has no update/delete on `audit_log`, `stock_movements`, `sales`, `journal_entries`, `cash_movements`, `loyalty_ledger`, `credit_ledger`.
- `$jsonSchema` validators on collections; `additionalProperties: false` where practical.
- Disk encryption: BitLocker or equivalent recommended and documented; not assumed.
- No MongoDB exposed to the LAN in v1.
- Backups encrypted (see §8).

---

## 6. Authentication and sessions

| Control | Requirement |
|---|---|
| Password hash | Argon2id, tuned parameters, per-user salt |
| PIN | Argon2id, 4–8 digits, unique per active POS user where policy requires |
| Lockout | Configurable threshold and duration; audited |
| Access token | Short-lived JWT (e.g., 15 min), signed, audience/issuer checked |
| Refresh token | Random, hashed at rest, stored in OS keychain by main, rotated on use |
| Session lock | Idle lock; unlock restores the open order |
| Logout | Revokes refresh token; clears main-process memory |
| Failed login | Audited; no user enumeration |
| Admin actions | Password re-entry or fresh session for license, backup, period reopen |
| Peer resets | Only the owner resets the password or PIN of another user who holds `users.manage` (CR-004) |
| Owner | Exactly one active owner per store. The role is never granted by create or update; it moves only by an audited transfer (owner, password session, password re-entered). The old owner becomes a manager; the new owner may then change that role (TD 2026-11-17) |
| Re-entered passwords | A wrong password re-entered for a sensitive action (ownership transfer) counts toward the same sign-in lockout; there is no separate guessing path (TD 2026-11-17) |
| Owner recovery code | Break-glass, generated at owner setup and shown once. Stored offline in the recovery kit, encrypted under the same passphrase as the backup key (§11.2); only its Argon2id hash is on the machine. It resets the owner password or transfers ownership; it is not an account and opens no session. Every use, failed or not, is audited. Rate-limited like sign-in (CR-004). **Single use** (TD 2026-11-17): each use needs the recovery passphrase, replaces the code, and seals the new code into a new kit (a fresh kit if the old one is already off the machine); the new code is shown once with a prompt to move the kit off the machine |

The renderer never receives an access or refresh token. It shows the owner recovery code once, at setup, and does not keep it.

---

## 7. Authorization

- Deny by default.
- Permissions are data, not code branches scattered in the UI.
- One authorization computation per request; the use case receives an authorized scope.
- Store scoping on every query.
- Supervisor approval is a second authenticated actor, recorded.
- Tests must cover: no role, removed mid-session, privilege escalation, direct API call, store mismatch.

See the role matrix in `03-ARCHITECTURE.md` §9.

---

## 8. Audit immutability

- `audit_log` is append-only.
- Each entry: `prevHash`, `hash = SHA256(prevHash || canonical(payload))`.
- Chain is per store, starting from a genesis record.
- Verification runs on demand and at startup; the first bad entry is reported.
- Export includes the chain and verification status.
- DB role denies update/delete.
- An admin who rewrites the whole DB and chain is out of scope; the control is tamper evidence, not immutability against root.

---

## 9. Licensing security

- Model: **30-day renewable lease** (ADR-012), carried in an Ed25519-signed license file. Public key embedded; private key never ships.
- Verification is offline. No mandatory network call and no telemetry in v1.
- License blob is canonical and versioned; it contains the store, the fingerprint hash and the expiry date.
- Fingerprint: HMAC over hashed components (see `10-INTEGRATIONS-AND-DEVICES.md` §17). The MAC is one hashed input; raw MAC values are never stored, logged or transmitted.
- Match policy per D-016: exact → full; 2-of-N → allow with audit (N includes the optional hashed MAC); disk-only → allow; 1-of-N or 0-of-N → read-only and renewal required.
- Expiry: **new transactions are blocked and the app enters read-only mode**. Data remains readable, exportable and backup-able. Never data lock or data hostage.
- Renewal: the Principal generates a new signed license for the fingerprint; the customer applies it offline. Old lease ends at the new expiry.
- Clock tamper: monotonic `lastSeenAt`, backward-jump tolerance; a rollback beyond tolerance is treated as expiry.
- Transfer: vendor reissues, old activation revoked.
- Bundle scan confirms no private key or license-generator code.
- The license generator is a separate, access-controlled tool outside this repository.
- Deferred to a separate ADR: online activation, automatic payment detection and a remote kill switch.

**Honest limit:** a determined attacker with the binary can patch checks, and a MAC can be spoofed. The goal is to stop casual copying and support honest renewal, not to claim impossibility.

---

## 10. Data protection and privacy

### 10.1 Data classification

| Class | Examples | Handling |
|---|---|---|
| Financial | Sales, payments, journals, tax | Append-only, 7-year retention, encrypted backup |
| Operational | Stock, orders, shifts | Access-controlled, 7-year retention |
| Personal | Customer name, phone, birthday; staff name, PIN hash | Minimized, redacted in logs, retention policy |
| Device | Hashed hardware components | Never raw, never telemetry |
| Secrets | Tokens, keys, passwords | OS keychain, never logged |

### 10.2 Rules

- Collect only what a feature needs.
- Customer phone is normalized and used for lookup; it is not printed on receipts by default.
- Logs redact: tokens, passwords, PINs, raw serials, MACs, phone numbers, card references (partial only).
- Hardware identifiers are hashed before storage; raw values are never persisted.
- No telemetry leaves the machine in v1.
- Export includes a manifest; deletion/anonymization follows `04-DATA-MODEL.md` §8.
- A privacy notice is required before the pilot (principal/legal).

---

## 11. Backup and restore

### 11.1 Backup

- `mongodump` of the application database.
- Manifest: app version, schema version, store ID, timestamp, collection counts, SHA-256 of the archive.
- Encrypt the archive (AES-256 or age) with a key that is **not** stored in the database.
- Destination: local, network path, or removable drive (configurable).
- Schedule: nightly by default; pre-migration always.
- Retention: 30 daily + 12 monthly (provisional).
- A backup job failure is loud: UI alert, health state, log, support bundle.
- Sales continue if the backup destination is unavailable.

### 11.2 Key custody

- A random backup key is generated at install.
- The key is a 32-byte file in `config\backup.key`, readable by SYSTEM and Administrators only. It is not DPAPI-wrapped while the Store Node runs as SYSTEM (CR-002 item 2); revisit with the dedicated service account required before the first pilot install (CR-004).
- A **recovery kit** must be stored by the principal outside the machine. It holds the backup key **encrypted only**: AES-256-GCM under a key derived from the **recovery passphrase** with Argon2id (64 MiB, 3 passes, random salt). The raw backup key is never written to the kit (CR-002 item 3 as amended by CR-004).
- The recovery passphrase is chosen at install, is **never stored on the machine**, and is **required to restore**. A wrong passphrase fails with `RECOVERY_PASSPHRASE_WRONG` and writes nothing. The kit and the passphrase are kept apart.
- Without the recovery kit **and** its passphrase, offsite backups are unrecoverable. This is disclosed.
- Key rotation is documented and tested.

### 11.3 Restore drill (mandatory)

1. Provision a clean Windows VM.
2. Install the same app version.
3. Restore the latest backup to the VM.
4. Run migrations.
5. Verify counts and checksums from the manifest.
6. Run reconciliation (stock and ledger).
7. Record duration, operator, result and any differences.
8. Sign the drill in the slice/gate report.

**RPO:** ≤ 24 h (or ≤ 1 h if hourly backups are enabled).
**RTO:** ≤ 30 min for a single-store dataset.

A backup is not trusted until step 7 passes.

### 11.4 Restore procedure (outline)

```text
1. Stop Store Node and Desktop.
2. Preserve the current data directory (rename, do not delete).
3. Decrypt the archive with the recovery key.
4. Restore into a fresh database.
5. Start Store Node; migrations run.
6. Verify manifest counts and checksums.
7. Run reconciliation; compare to the pre-restore snapshot if available.
8. Start Desktop; run the smallest sellable journey.
9. Record the drill.
```

---

## 12. Install, upgrade, rollback

### 12.1 Install (clean machine)

- Check Windows version, architecture, RAM, disk.
- **Detect** an existing official MongoDB Community installation and verify a supported version (ADR-019). Never bundle, embed, auto-download or redistribute the server. If it is missing or too old, stop with typed `MONGO_PREREQUISITE_MISSING`, explain the prerequisite, and guide the user to MongoDB's official distribution.
- Provision single-node replica set idempotently.
- Create app DB user and roles.
- Install Store Node as a Windows service.
- Install Desktop.
- Apply migrations.
- Seed defaults.
- Health check.
- Create the recovery kit and require the principal to store it.

The installer must be re-runnable and must not duplicate data.

### 12.2 Upgrade

1. Verify a recent backup (and restore drill status).
2. Take a pre-upgrade backup.
3. Stop service and desktop.
4. Install the new version.
5. Run migrations.
6. Health check and smoke journey.
7. If any step fails: restore the backup and reinstall the previous version.

### 12.3 Rollback

- Rollback is restore + previous installer. There are no down migrations.
- The previous installer and its checksum are retained.
- A rollback drill is part of the release gate.

### 12.4 Code signing

- Windows code signing is required for a smooth install (SmartScreen).
- Until a certificate is purchased, pilots use checksum-verified manual installers and the risk is disclosed (R-008).
- Auto-update requires signed updates (ADR-016).

---

## 13. Logging, redaction and support bundle

### 13.1 Logging

- Pino JSON to rotating files under `C:\ProgramData\CafeERP\logs`.
- Fields: `ts`, `level`, `correlationId`, `storeId`, `terminalId`, `userId`, `useCase`, `durationMs`, `code`.
- Redaction list: authorization headers, tokens, passwords, PINs, raw serials, MACs, phone numbers, card data, license keys.
- No `console.log` in production code.
- Retention: 90 days (configurable).
- Log level configurable; debug only with a support code and time limit.

### 13.2 Support bundle

Contains:

- app and schema versions;
- OS and hardware summary (hashed/redacted);
- health state;
- migration state;
- last 200 audit events (no PII);
- redacted logs (last 7 days);
- device binding summary;
- license status;
- disk and backup status.

Never contains: secrets, raw serials, MACs, customer PII, card data, full database.

The bundle is generated locally and shared by the customer/support; it is not uploaded automatically.

---

## 14. Vulnerability management

- Lockfile committed; `npm ci` in CI.
- `npm audit` (or equivalent) in CI; critical/high blocks the gate unless accepted in writing.
- Dependabot/renovate for updates; upgrades require a slice or a note.
- Secret scanning in CI.
- No unvetted `postinstall` scripts.
- Native modules require an ADR and a rebuild strategy.
- Security review at Gate 1 and before release.
- A vulnerability report includes impact, affected versions, exploitability, mitigation and disclosure plan.

---

## 15. Incident response

| Severity | Example | Response |
|---|---|---|
| S1 | Data loss, wrong money at scale, breach | Stop rollout, notify principal immediately, preserve evidence, restore, postmortem |
| S2 | License bypass, auth bypass, persistent crash | Hotfix, workaround, notify affected customers |
| S3 | Single device failure, cosmetic data issue | Normal defect flow |

Steps:

1. Detect and record (time, symptom, affected stores).
2. Contain (stop the bleeding; preserve logs and DB snapshot).
3. Communicate (impact, cause, options, recommendation, deadline).
4. Fix forward; no history rewrite.
5. Postmortem with a corrective action and a date.

---

## 16. Compliance notes

- **VAT:** records and invoices must support the configured rate and legal fields. Tax advice remains the principal's responsibility.
- **E-invoicing:** final for v1 (ADR-023, accepted 2026-11-09); fields reserved; no tax-authority submission. The café-facing disclosure is mandatory: a café with a legal e-invoicing obligation needs a separate solution (R-010 accepted).
- **MongoDB SSPL:** option (a) final (ADR-019, accepted 2026-11-09). Never bundle, embed or redistribute the server; MongoDB Community from the official distribution is a documented prerequisite. The risk is lowered, not removed (R-018 accepted).
- **Privacy:** a customer-facing privacy notice is required before the pilot; retention and deletion follow `04-DATA-MODEL.md` §8.
- **Licensing terms:** the commercial terms are the principal's; the software must implement them honestly (30-day lease, expiry, read-only, transfer).

---

## 17. Operational runbooks (outline)

| Situation | Steps |
|---|---|
| Store Node down | Check service status, logs, port, DB; restart; if repeated, support bundle |
| MongoDB down | Check service, replica set status, disk, logs; restart; verify health; restore if corrupt |
| Replica set not initialized | Run provisioning repair; verify `rs.status()`; restart service |
| Disk low | Warn, stop new writes safely, free space, verify backup, resume |
| Printer offline | Check binding, cable/network, paper, spooler; retry job; reprint if needed |
| Drawer stuck | Use manual open; record event; do not block sales |
| Backup failed | Check destination, credentials, disk; retry; alert; do not assume protection |
| Restore needed | Follow §11.4; record the drill |
| License expired | Read-only; support code; renewal/transfer; data always exportable |
| Audit chain broken | Stop, preserve, identify first bad entry, restore from backup if tampering |
| Suspected fraud | Preserve audit, sales, shifts; restrict access; investigate; do not delete |

Detailed runbooks are produced in Phase 10; these outlines are the minimum.

---

## 18. Security acceptance checklist (gate)

- [ ] Electron checklist complete.
- [ ] IPC allowlist and validation tested.
- [ ] Store Node binds loopback; auth and rate limit tested.
- [ ] Mongo auth and roles verified; immutable collections protected.
- [ ] Auth lockout and session behavior tested.
- [ ] RBAC matrix tested, including escalation attempts.
- [ ] Audit chain verified; tamper fixture detected.
- [ ] Secrets scan and bundle scan clean.
- [ ] Backup encrypted; wrong key fails; restore drill passed.
- [ ] License states tested; no private key in bundle.
- [ ] Logs redacted; support bundle inspected.
- [ ] Dependency audit has no open critical/high.
- [ ] No raw hardware identifiers or PII in logs/exports.
- [ ] Incident contact and escalation documented.
