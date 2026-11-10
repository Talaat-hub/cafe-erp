# Change Request — CR-004 Gate 1 Principal confirmations (backup-key custody, device identity, single owner)

**Requested by:** Technical Director, following the Principal's Gate 1 confirmations
**Date:** 2026-11-10
**Type:** security (R-031), licensing and identity (ADR-012 / ADR-021), scope (single owner)
**Status:** **Accepted by the Principal 2026-11-10.** Recorded by the TD. Branch changes are listed in §2.

> A change to an approved document requires this request unless it is a typo, a non-behavioral clarification, or a progress update (`00-INDEX.md` §6).

---

## 1. Decisions

### 1.1 R-031 — backup-key custody is **not** accepted; the kit must be passphrase-encrypted

The Principal rejected accepting the raw-key recovery kit. The replacement is a hard condition of Slice 1.3 acceptance:

- The recovery kit contains the backup key **encrypted under a passphrase** (Argon2id-derived key + AES-256-GCM). The raw key is never written to the kit.
- The passphrase is set at install, is **never stored on the machine**, and is required to restore.
- A wrong passphrase fails with a typed error and writes nothing.
- The scheduled-backup key remains in the ACL-protected config file (SYSTEM/Administrators); the kit is the portable, passphrase-protected copy.
- Residual: a lost passphrase means an unrecoverable backup. The passphrase is kept in the owner's safe, and the kit instructions say so. This is a custody/discipline risk, not a data-exposure risk.
- This replaces **CR-002 item 3**. R-031 is **closed**, not accepted.

### 1.2 Identity and licensing — local only, one device, one owner

The Principal confirmed the v1 model:

- **Local only.** One store = one device = one local MongoDB. Users, roles, sessions, audit trail and the owner account live in that store's database. No cloud account and no global user directory.
- **One device, one owner account per store.** Exactly one active owner account. No second owner. Ownership transfer is a controlled operation (see §1.3).
- **License binding.** The license is hardware-bound and renewed by a signed lease (ADR-012). The vendor-side **license panel** locks and unlocks a device by its **device fingerprint**, not by the raw MAC address alone.
- **Fingerprint composition.** The fingerprint includes the MAC address as a **hashed component** together with other stable identifiers, uses the 2-of-N match policy and allows a manual override from the panel (ADR-012, ADR-021, D-016). A raw MAC is spoofable and changes with USB adapters, VMs and Windows randomization, so it is never the sole identity.
- **Panel separation.** The license panel is a separate vendor-side application. It holds the Ed25519 private key, runs offline, and is never installed at the café. The app ships only the public key and verifies the signed lease. No telemetry and no remote kill. This is the anti-fraud separation the Principal requires.
- **Program theft vs backup theft.** The passphrase-encrypted kit protects the backup data. The license and device binding protect the program. They are separate controls; neither substitutes for the other.
- Multi-terminal (one store, several devices) remains deferred (ADR-014). If introduced, identities move to the store server and stay local to that store, never a global cloud account.

### 1.3 Single owner — break-glass recovery

One owner account plus owner-only resets creates a lockout risk if the owner loses the password. Gate 1 therefore requires a **break-glass owner recovery code**:

- Generated at owner setup, shown once, and stored offline in the recovery kit (encrypted under the same passphrase as §1.1).
- It can reset the owner password or transfer ownership; every use is audited.
- It is not a second owner account and does not create a second role.
- If the Principal prefers no local recovery, the alternative is a vendor-signed recovery code from the license panel in Phase 9; Gate 1 would then carry a known owner-lockout risk.

### 1.4 Gate 1

The Principal directed **“proceed with caution.”** The TD proceeds with the 1.2–1.4 review, the CR-002/CR-003 decisions and the merge sequence. The Principal signs Gate 1 only after the TD presents the evidence pack. Gate 1 is **not** signed by this record.

---

## 2. Required branch changes

| PR | Change | Evidence required |
|---|---|---|
| #8 (1.2) | Rebase on `main` and reconcile the five docs conflicts to ADR-026 / C-008 / D-022 / R-030. No code change for CR-004. | CI on the rebased head; no conflicting docs; report cites ADR-026. |
| #10 (1.3) | Passphrase-encrypted recovery kit; remove the raw key from the kit; update CR-002 item 3 and R-031. | Wrong passphrase fails and writes nothing; kit contains no raw key; restore requires the passphrase; CI green. |
| #11 (1.4) | Owner-only peer-manager reset (CR-003 item 10); enforce exactly one active owner account; add the break-glass owner recovery code and audit its use. | Owner-only reset test; single-owner test; recovery-code test; CI green. |
| All | Re-run CI on the exact head and request TD review. | CI link on that SHA. |

Merge order remains **#8 → #10 → #11**, each retargeted to `main` and re-run on its head.

---

## 3. Risks and residuals

| Risk | Impact | Mitigation | Owner |
|---|---|---|---|
| Lost recovery-kit passphrase → unrecoverable backup | H | Passphrase kept in the owner's safe; kit instructions; restore drill includes it | Principal + TD |
| Device fingerprint changes (NIC/adapter/VM) → false lockout | M | 2-of-N match, hashed MAC component, manual override from the panel | TD |
| Sole owner loses the password | M | Break-glass recovery code in the kit; vendor recovery in Phase 9 | TD + Builder |
| Raw MAC-only binding would be spoofable and unstable | H | Rejected; use the multi-component fingerprint (ADR-012/ADR-021) | TD |

---

## 4. Decision record

**Decided by:** Principal (2026-11-10), recorded by the TD.
**Outcome:** R-031 closed by the passphrase-encrypted kit; local single-device/single-owner identity confirmed; device lock/unlock by fingerprint including a hashed MAC; Gate 1 proceeds with caution pending the evidence pack.
**Recorded in:** this CR; to be reflected in ADR-012/ADR-021, `11-SECURITY-AND-OPERATIONS.md` §6 and §11, and the Slice 1.3/1.4 reports when the branches merge.
