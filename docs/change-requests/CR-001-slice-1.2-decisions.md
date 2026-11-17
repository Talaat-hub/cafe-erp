# Change Request — CR-001 Slice 1.2 review decisions (test database, FND-004 timing, MongoDB port, credential custody)

**Requested by:** Lead Developer (Slice 1.2 report §8, Q1–Q4)
**Date:** 2026-11-09
**Type:** architecture (port), schedule (FND-004), test strategy (C-008), risk (credential custody)
**Status:** **Accepted — technical decision recorded as ADR-026 (TD, 2026-11-09).** The Principal's 2026-11-09 direction ("Proceed with the recommendations") authorized the builder to start applying these items early; it was not a technical approval of each item. The governing wording is the one merged on `main` under ADR-026, C-008, D-022 and R-030; where this request's "New text" differs, `main` wins.

> A change to an approved document requires this request unless it is a typo, a non-behavioral clarification, or a progress update (`00-INDEX.md` §6).

---

## 1. Change

### 1.1 Test replica set source (resolves C-008)

| Document | Current text | New text |
|---|---|---|
| `13-TEST-STRATEGY` §2.3 | "Use `mongodb-memory-server` with `replSet` (or a Docker replica set) so transactions are real." | "Use a single-node replica set started from the **installed official MongoDB** (ADR-019) so transactions are real. CI uses the MongoDB Community server preinstalled on the `windows-latest` image. Without MongoDB the integration suite fails with `MONGO_PREREQUISITE_MISSING`; it never skips. Never download MongoDB in tests." |
| `07` ADR-004 Consequences | "tests need a replica set (`mongodb-memory-server` with replSet)" | tests use a replica set started from the installed official MongoDB Community server; no test tool downloads MongoDB binaries (ADR-026) |
| `07` ADR-020 Decision | "`mongodb-memory-server` (replica set) for DB tests" | "an installed official MongoDB Community server (single-node replica set `rs0`) for DB tests" (ADR-026) |

### 1.2 FND-004 (verified backup before migration) moves to Slice 1.3

| Document | Current text | New text |
|---|---|---|
| `06-DELIVERY-PLAN` §3, Slice 1.3 row | `FND-006, OPS-001/003/004/005/007` | `FND-004, FND-006, OPS-001/003/004/005/007` |
| `06-DELIVERY-PLAN` §4.3 brief | `Requirement: FND-006, OPS-001/003/004/005/007` | `Requirement: FND-004, FND-006, OPS-001/003/004/005/007` (ADR-026 item 2) |

### 1.3 Default MongoDB port 27018

| Document | Current text | New text |
|---|---|---|
| `03-ARCHITECTURE` §11 | `Ports: 4780 (Store Node, loopback), 27017 (MongoDB, loopback)` | `Ports: 4780 (Store Node, loopback), 27018 (Cafe ERP MongoDB rs0, loopback)` (ADR-026 item 3, D-022) |
| Code | `DEFAULT_MONGO_PORT = 27017` | `DEFAULT_MONGO_PORT = 27018` |

### 1.4 Credential custody until Slice 1.3

Time-boxed residual risk **R-030** in `08-RISK-REGISTER` (ADR-026 item 4), closed by the Slice 1.3 service account.

## 2. Why now

- **1.1:** the documents name a tool that downloads MongoDB. The brief and ADR-019 forbid that, and Slice 1.2 already works without it. Leaving the text in place invites the next slice to add the forbidden download.
- **1.2:** there is nothing to back up before migration 0001, and backup/restore is the Slice 1.3 seam.
- **1.3:** the official MongoDB installer creates a Windows service on 27017 by default. With 27017 as our default, `npm run provision` refuses on most machines that follow the official install (correct but unfriendly), and the café demo would need a manual port flag. 27018 lets Cafe ERP run its own instance beside the customer's service, without touching it.
- **1.4:** the residual risk must be recorded before the PR merges, not discovered at Gate 1.

## 3. Cost

| Dimension | Estimate |
|---|---|
| Slices | 1.2 (docs, one constant, README); 1.3 absorbs FND-004 (already its seam) |
| Calendar | < 1 hour |
| Money | none |
| Ongoing support | Support documentation names port 27018 |

## 4. Risk

| New risk | Impact | Likelihood | Mitigation |
|---|---|---|---|
| Port 27018 is also taken on some machine | L | L | Provisioning detects it and fails with a typed error; `--mongo-port` overrides |
| FND-004 slips past 1.3 | M | L | It is now in the 1.3 brief; Gate 1 cannot pass without it |
| Credentials readable by the logged-in user until 1.3 (R-030) | M | M | Data root restricted to that user, SYSTEM and Administrators; fixed by the 1.3 service account |

## 5. What it displaces

Nothing. Slice 1.3 gains FND-004, which already depends on its backup work.

## 6. If deferred

The documents stay contradictory (C-008 open). Demo machines with a default MongoDB install need a manual port flag. The credential residual risk stays unrecorded.

## 7. Recommendation

Accept all four. These are the builder's recommendations in the Slice 1.2 report §8.

## 8. Decision

**Decided by:** Technical Director — **ADR-026** (Slice 1.2 review, 2026-11-09), confirmed in CR-004. The Principal's 2026-11-09 direction was the early-start authorization only.
**Date:** 2026-11-09
**Outcome:** Accepted as ADR-026 (all four items)
**Recorded in:** `07-DECISIONS.md` ADR-026, `00-INDEX.md` C-008, D-022, `08-RISK-REGISTER.md` R-030, `15-PROGRESS.md`
