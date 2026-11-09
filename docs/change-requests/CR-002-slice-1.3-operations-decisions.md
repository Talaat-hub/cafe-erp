# Change Request — CR-002 Slice 1.3 operations decisions (backup engine, key custody, service model, installer)

**Requested by:** Lead Developer (Slice 1.3)
**Date:** 2026-11-09
**Type:** architecture (backup engine, service model, install scope), operations defaults
**Status:** **Open: TD decision requested.** The Principal directed on 2026-11-09 that Slice 1.3 start before the TD accepted 1.2 ("Start 1.3 now") and that work proceed on defaults and best fits (ADR-025). Every item below is implemented on the unmerged branch `slice/1.3-backup-installer-support`, so nothing is authoritative until the TD accepts it.

> A change to an approved document requires this request unless it is a typo, a non-behavioral clarification, or a progress update (`00-INDEX.md` §6).

---

## 1. Changes

| # | Document and current text | What Slice 1.3 does instead | Why (best fit) |
|---|---|---|---|
| 1 | `11` §11.1 "`mongodump` of the application database"; `03` §3.3 "Backups via `mongodump` plus a manifest"; ADR-004 Consequences "backups use `mongodump`" | Backups go through the **official MongoDB driver**: one snapshot read across all collections, canonical EJSON (exact BSON types), gzip, AES-256-GCM, key check, SHA-256 manifest with per-collection counts. The archive is verified before the manifest is written. Restore verifies everything before writing anything | `mongodump` ships in the separate MongoDB Database Tools download, not with the server, so it would be a **second customer prerequisite**. A snapshot session gives one point in time across collections; `mongodump` without `--oplog` does not. Everything is testable in CI with no extra download (ADR-019 spirit) |
| 2 | `11` §11.2 "The key is wrapped with Windows DPAPI for the service account" | The key is a 32-byte file in `config\backup.key`. In installed mode the data root ACL allows SYSTEM and Administrators only. It is not DPAPI-wrapped | The Store Node runs as SYSTEM, where DPAPI LocalMachine scope adds no protection beyond this ACL; any process that can read the file can unwrap it. DPAPI would also need PowerShell, which antivirus can block (`03` §15). Revisit when a dedicated service account exists |
| 3 | `11` §11.2 "A recovery kit (encrypted key + instructions)" | The recovery kit holds the **raw** key plus instructions. Setup tells the installer to copy it off the machine and delete it | A passphrase-encrypted kit needs an interactive passphrase at install and a second secret to lose. The kit is a physical-custody object (USB/print), like a safe key. Residual risk R-031 |
| 4 | `03` §11 / `11` §12.1 "Store Node (Windows service)"; skill: "Install the Store Node as a Windows service" | **MongoDB** runs as a real Windows service (`mongod --install`, official mechanism). The **Store Node** runs as a Task Scheduler task under SYSTEM: starts at boot, no time limit, restart on failure | Node/Electron cannot answer the Service Control Manager without a wrapper binary (WinSW, nssm, node-windows), which would be a new third-party runtime dependency. The task gives the same boot start, SYSTEM identity and isolation from the desktop user |
| 5 | `03` §11 "Cafe ERP Desktop (Electron, per-user install)"; packaging skill "per-user install" | **Per-machine** installer (elevated) | Registering a service and a SYSTEM task needs administrator rights anyway. One installer, one elevation |
| 6 | (new) Store Node runtime on customer machines | The installed app's own Electron binary runs the Store Node as plain Node (`ELECTRON_RUN_AS_NODE`). Self-contained bundles, no `node_modules`, no separate Node install | No second runtime to install, patch or license. Same Node version (24) as development |
| 7 | `11` §11.1 "Schedule: nightly by default" | A backup is due when the newest backup is **older than 24 h**, checked every 10 minutes and once at startup. A failed backup is retried every 10 minutes | Same RPO (≤ 24 h) without timezone or business-day maths. A PC that is off at night still gets its backup at the next start |
| 8 | `11` §11.1 retention "30 daily + 12 monthly" | Implemented as the newest backup per **UTC** day and per UTC month. The newest backup is always kept | Simple and deterministic. Cairo is UTC+2/+3, so at most one backup shifts across a day boundary |
| 9 | (provisional default) DISK_LOW threshold | **1024 MB** free on the data drive: health turns to maintenance `DISK_LOW` (safe-stop), and backups refuse to start | No threshold was specified. 1 GB leaves room for MongoDB journaling and one backup at café scale |
| 10 | `11` §13.2 support bundle | Produced by a CLI run by an administrator (`support-bundle.cjs`). There is no UI button yet | Store-level support is done by the installer/owner. A UI entry point belongs with the settings screens (Phase 8) |
| 11 | `11` §12.2–12.3 upgrade and rollback drills | Not in this slice. Re-running setup over an installed version is tested (idempotent). The upgrade drill is a release-gate item | The 1.3 brief demo covers install, prerequisite refusal, backup, restore elsewhere, support bundle and uninstall |
| 13 | `03` §13 "Hardware discovery: fixed PowerShell scripts"; `11` §12.1 | Installed mode reads file owners with one fixed PowerShell command (`Get-Acl`, path passed in an environment variable, no interpolation) and refuses a data root whose secrets are not owned by SYSTEM or Administrators. It then gives the tree to Administrators and resets every explicit ACE | Security review H1: a standard user could pre-create the folder or a planted `provision.json` and keep access to the secrets |
| 14 | `11` §12.2 upgrade | Upgrade/re-install stops only the Store Node (task and SYSTEM process). The MongoDB service stays registered and running; setup re-registers the task. A custom running-app check (`customCheckAppRunning`) stops the SYSTEM Store Node before electron-builder's check, which cannot close SYSTEM processes | Proven in CI: re-running setup over a live install keeps data, token and health green |
| 12 | `11` §11.4 restore procedure | A `restore` CLI on a provisioned machine. It refuses a database holding data (`RESTORE_TARGET_NOT_EMPTY`) and refuses while the Store Node runs (`STORE_NODE_RUNNING`). Migrations run forward when the Store Node starts | Never overwrite data, never restore under a running writer |

## 2. Why now

Slice 1.3 cannot ship an installer, a scheduled backup or a restore drill without deciding these. Each choice removes a customer prerequisite or a third-party binary, or makes the behaviour testable in CI.

## 3. Cost

| Dimension | Estimate |
|---|---|
| Slices | 1.3 (done on the branch) |
| Calendar | none beyond 1.3 |
| Money | none |
| Ongoing support | Support guide must describe the task-based Store Node and the recovery kit |

## 4. Risk

| New risk | Impact | Likelihood | Mitigation |
|---|---|---|---|
| R-031: the recovery kit holds the raw backup key; anyone with the kit and a backup can read that backup | H | L | Setup tells the installer to move it off the machine and delete it. Backups are useless without it. A passphrase-protected kit can follow if the Principal wants one |
| A SYSTEM task is less visible to support than a service | L | M | `schtasks /Query /TN \CafeERP\StoreNode`; health on the desktop; support bundle |
| Driver-based backup of a very large store exceeds the snapshot window (default 5 min) | M | L | Café datasets are small. The CI drill restores 20k events in seconds. Revisit before multi-store |

## 5. What it displaces

Nothing in scope. DPAPI wrapping and an encrypted recovery kit move to "if requested".

## 6. If deferred

Slice 1.3 cannot be accepted: no installer, no scheduled encrypted backup, no restore drill.

## 7. Recommendation

Accept items 1–14. Amend `03` §3.3 and §11, `11` §11.1–§11.2 and §12.1, ADR-004 Consequences and the packaging skill to match, and record R-031.

## 8. Decision

**Decided by:** (TD)
**Date:**
**Outcome:**
**Recorded in:**
