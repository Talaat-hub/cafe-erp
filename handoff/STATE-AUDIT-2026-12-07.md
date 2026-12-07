# State Audit — 2026-12-07

**Scope:** read-only audit of the local checkout and GitHub state before the documentation
reconciliation and the Slice 2.6 / 2.7 stabilization work. Facts below were verified against the
live remote and the local tree on this date. They supersede the stale statements in `README.md`,
`CLAUDE.md`, `docs/15-PROGRESS.md` and `handoff/DEVELOPER-START-MESSAGE.md`, but they do **not**
change any signed requirement or accepted ADR.

**Verdict:** the project has advanced well past Slice 1.2. `main` holds Slices 1.1–2.5. Slices 2.6
and 2.7 exist only as the two open PRs (#19, #20). Do not restart at Slice 1.2.

---

## 1. Local and remote Git state

| Item | Verified value |
|---|---|
| Working directory | `G:\Mahmoud\Under Deployment\Cafe ERP` |
| Audit branch | `slice/2.6-dashboard`, clean except the untracked root `AGENTS.md` |
| `origin/main` | `f88210558edf7700b634ff804cba1b4679541ba6` — "Merge PR #18: Slice 2.5 CRM and personal-data encryption" |
| Local `main` | `7d3f85e` — 67 commits behind `origin/main` (not checked out) |
| `origin/slice/2.6-dashboard` | `36bd8767b023040df64099131de82a8e16496e52` — merge commit `origin/main` into the slice |
| `origin/slice/2.7-attendance` | `1e8a2e836f7509c2e8d6a80637d95bdd0679cbe2` — top commit "docs: PROGRESS.md after 2.7 (CI minutes exhausted)" |
| Other local worktree | `G:/Mahmoud/Under Deployment/cafe-erp-td-docs` on `docs/gate-1-principal-confirmations` (unrelated, untouched) |

## 2. Open pull requests

| PR | Branch → base | Head | Mergeable | Diff | Self-reported evidence |
|---|---|---|---|---|---|
| [#19](https://github.com/Talaat-hub/cafe-erp/pull/19) | `slice/2.6-dashboard` → `main` | `36bd876` | MERGEABLE | 12 files, +514 / −1 | 290 unit, 68 integration |
| [#20](https://github.com/Talaat-hub/cafe-erp/pull/20) | `slice/2.7-attendance` → `slice/2.6-dashboard` | `1e8a2e8` | **CONFLICTING** | 16 files, +846 / −14 | 294 unit, 69 integration, 15 E2E |
| [#2](https://github.com/Talaat-hub/cafe-erp/pull/2) | `chore/ponytail-plugin` → `main` | `1c50218` | MERGEABLE | separate | Principal tooling decision |

PR #20 is intentionally stacked on PR #19. It shows `CONFLICTING` because #19 merged `main` after
#20 branched. The correct resolution is a normal merge of the accepted #19 / `main` into
`slice/2.7-attendance`, then a retarget to `main` — never a rebase or force-push.

The reported test counts are PR-description claims. They are **not** current verification. On the
2.6 head this audit ran `npm test` and observed **22 files / 291 tests passed**, which differs from
the "290" in the PR description; the difference is not yet explained.

## 3. GitHub Actions / ADR-028

- The 2026-11-18 runs failed with the annotation: *"The job was not started because recent account
  payments have failed or your spending limit needs to be increased."* No test step ran.
- Actions is available again. A manual dispatch of `ci.yml` on `main` (`f882105`) started run
  [47917812359](https://github.com/Talaat-hub/cafe-erp/actions/runs/47917812359); its jobs
  (`verify (windows-latest)`, `installer (windows-latest)`, `restore drill - backup (machine A)`)
  started and were running when this audit closed. **This proves CI can run; it is not a green
  result.**
- Consequence: ADR-028 (local `npm run gate`) is no longer forced by a billing block, but no run has
  yet gone green on the exact 2.6 / 2.7 heads. Neither PR may be called "CI green" until such a run
  exists.

## 4. Repository visibility

- GitHub reports the repository as **PUBLIC** (`isPrivate: false`, `visibility: PUBLIC`), Actions
  permissions `enabled: true`, `allowed_actions: all`.
- README, ADR-028, `docs/15-PROGRESS.md` (N-001: "private repo on a free personal account, HTTP
  403") and the handoff still describe it as private. This is a recorded discrepancy, not a decision
  to change visibility. Visibility is unchanged.

## 5. Environment

| Item | Value |
|---|---|
| Node | v24.19.0 (matches `>=24 <25`) |
| npm | 11.17.0 |
| MongoDB Community | 9.0.8 at `C:\Program Files\MongoDB\Server\9.0\bin\mongod.exe` (not on `PATH`) |
| `npm run check:env` | exit 0 |
| `npm test` on 2.6 head | 22 files, 291 tests passed, exit 0 |

## 6. Documentation drift (what is stale)

| File | Stale content | Correct state |
|---|---|---|
| `PROGRESS.md` | "Last completed step" 2026-11-17; slice table ends at 2.4; "Next: Slice 2.5"; completed list ends at 1.4 | 1.1–2.5 merged; 2.6 (#19) and 2.7 (#20) open and stacked; Actions available but no green exact-head run yet |
| `docs/15-PROGRESS.md` | Header and §1 say 1.2–1.4 await review and "Gate 1 not signed"; §4 next actions are 1.2–1.4; §7 says "Slice 1.2 is authorized" | Gate 1 approved 2026-11-17; 2.0–2.5 merged; 2.6/2.7 open |
| `README.md` | Status "Slice 1.2 authorized"; "Repository: private"; §2 current state stops at 1.2; §5 "Start Slice 1.2"; §8 branch-protection premise "private repo HTTP 403" | 1.1–2.5 merged; public repo; 2.6/2.7 open |
| `CLAUDE.md` | §2 "Slice 1.2 is authorized. No application code beyond Slice 1.2."; §10 "First assignment: Slice 1.2 only" | Continue 2.6/2.7; read `PROGRESS.md` |
| `handoff/DEVELOPER-START-MESSAGE.md` | Historical Slice 1.2 first message; "Slice 1.2 authorized"; "Repository private" | Historical only; needs a warning banner pointing to `PROGRESS.md` |
| `docs/07-DECISIONS.md` ADR-028 | Context says "repository is private on GitHub's free plan" | Add a dated update note: repo is public and Actions is enabled again; ADR-028 stays accepted and reversible |
| `docs/08-RISK-REGISTER.md` R-035 | "Actions minutes exhausted … CI down" | Update: Actions available again (dispatch run started); keep R-035 open until exact-head runs are green |
| `docs/15-PROGRESS.md` N-001 / external inputs | "private repo" | Record the observed public visibility without changing it |

## 7. Slice 2.6 audit — findings

Classified as **confirmed defect**, **test gap**, or **question**. No suspicion is labelled a bug
without a reproduction path.

### Confirmed defects

1. **UTC date defaults in the Dashboard UI.** `DashboardPage.tsx` builds the KPI `from`/`to` and
   "today" labels with `new Date().toISOString().slice(0, 10)`. Around Cairo midnight (UTC+2) the
   UI default is the previous UTC day, so the employee-KPI range and the displayed "today" can be
   off by one. Business dates must be computed in `Africa/Cairo` (D-004), as `localDay()` already
   does server-side.
2. **`KpiQuery` accepts impossible and unbounded ranges.** `packages/contracts/src/dashboard.ts`
   only regex-checks `YYYY-MM-DD`. It accepts reversed ranges (`from > to`), non-calendar dates
   (`2026-02-31`) and arbitrarily long spans, so a query can scan the whole history. Validation and
   a maximum span belong at the contract boundary.
3. **`DashboardService.employees` throws on regex-passing invalid dates.** The `attendance.days`
   path constructs the day list from the range; an invalid calendar date can raise `RangeError`
   instead of a typed 400.

### Test gaps

- No tests for empty/zero-sales, zero-hours, reversed ranges, over-long ranges, non-calendar dates,
  or the Cairo-midnight day boundary.
- No explicit test that "returns today" and per-employee refund attribution match the documented
  domain rule. The current aggregation attributes refunds by `by` and `at`; the intended owner of a
  refund (the seller who made the sale, the user who processed the return, or both) is **not**
  written down for this slice.

### Questions requiring a decision (do not change behavior first)

- **Return attribution policy** for employee KPIs: processor, original seller, or both? The PR does
  not state it and no domain rule covers dashboard KPIs specifically.
- **Manager visibility of Admin attendance/metrics** is implemented as "a Manager does not see the
  Admin". Confirm this is the intended reading of item B (Managers never see Admin users) for
  attendance, not only the user list.

## 8. Slice 2.7 audit — findings

### Confirmed defects

1. **Clearing a machine-number link returns an invalid document.** Clearing writes `userNo: 0`, but
   `AttendanceLink` requires `min(1)` or `null`. Because `ops-routes.ts` validates output with
   `spec.output.parse`, the next `attendance.links` response fails validation and returns 500.
2. **`parseMachineTime` accepts impossible minutes/seconds when no date rollover is parsed.** Values
   such as `12:99:00` can pass when the parser does not normalise through a date, instead of being
   rejected.
3. **`link()` does not verify the target user exists, is active, or is eligible** before writing the
   machine-number link. A link can point at a removed or ineligible user.
4. **Imported machine times use the current PC offset for the whole file.** `offset()` reads
   `new Date().getTimezoneOffset()` now. A file spanning a DST change, or imported after a DST
   change, is converted with the wrong offset. Cairo has a DST transition; conversion must be
   explicit and tested.
5. **Re-linking a machine number retroactively reattributes history.** Existing punches are matched
   by `userNo`; after re-linking, old punches appear under the new user with no audit trail of the
   reassignment.

### Test gaps

- `attlog.dat` status-column index 3 is assumed; it is unverified against real ZKTeco output.
- CSV parsing lacks tests for quoted values, mixed delimiters, Arabic/English headers, blank rows,
  malformed rows, large files, encodings, duplicate imports across chunk boundaries, and partial
  chunk failure.
- No tests for invalid hours/minutes/seconds, ambiguous dates, overnight shifts, multiple breaks,
  missing clock-out, out-of-order punches, or double-click/duplicate in-app clocking.
- The UI advertises file formats; confirm it never claims native `.xlsx` when only text/CSV is
  parsed.

### Questions requiring a decision

- Should re-linking a machine number move historical punches or only future ones? The current
  behavior is silent reattribution; an audited, "future-only" policy may be preferable.
- Should out-of-order or invalid sequences be rejected or stored as anomalous open records? The
  domain policy is not written for this slice.

## 9. Recommended sequence

1. **Docs reconciliation (this change).** Write the audit, update `PROGRESS.md`,
   `docs/15-PROGRESS.md`, `README.md`, `CLAUDE.md`, the handoff warning, ADR-028 note, R-035 and the
   changelog. Docs only; no business logic.
2. **Stabilize PR #19.** Fix findings 7.1–7.3, add the missing tests, resolve the return-attribution
   question, then run the gate / CI on the exact head.
3. **Integrate PR #19** only with owner authorization, by merge commit.
4. **Rebase-equivalent reconcile PR #20** by merging the new `main` into `slice/2.7-attendance`,
   retarget to `main`, fix findings 8.1–8.5, add the parser/clock tests, run the gate / CI on the
   exact head, then integrate with owner authorization.
5. **Only then** consider Slice 2.8. Licensing remains blocked on the Anubis product code and
   Ed25519 public key; do not invent or ship a test key.

## 10. Blockers

- **2.8 licensing:** Anubis panel product code and Ed25519 public key are still missing inputs. Do
  not generate or ship a production test key. Report the blocker; build only against the accepted
  ANB2/Ed25519 contract once the inputs arrive.
- **PR #20:** cannot merge before #19; must be reconciled by a normal merge, not a rebase.
- **Exact-head CI:** no green run exists yet on `36bd876` or `1e8a2e8`. Run `npm run gate` locally
  and dispatch CI on each branch before claiming green.
