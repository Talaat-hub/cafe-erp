# 03 — Architecture

**Status:** Approved; Gate 0 signed 2026-11-09
**Owner:** Technical Director
**Last review:** 2026-11-09
**Profiles:** Offline desktop tool + Financial/records + Licensed commercial app

---

## 1. Architecture in one page

Cafe ERP is split into three deployable parts:

1. **Store Node** — a headless Node/TypeScript service that owns all business rules, all writes, and MongoDB. It is the only component that talks to the database.
2. **Desktop Client** — an Electron application. Its renderer is a sandboxed React UI; its main process is the only place that touches the filesystem, devices, OS keychain and updates. The renderer talks to the Store Node through a typed RPC bridge.
3. **MongoDB** — a single-node replica set on the store machine, so multi-document transactions are available.

Devices (printers, cash drawer, scanner, scale) attach to the **client machine**, not to the Store Node. The Store Node emits **print jobs** addressed to a terminal; the client prints them and acknowledges. This is what allows the same architecture to grow from one machine to several terminals without rewriting the domain.

```text
┌──────────────────────────── Store machine (v1: one PC) ────────────────────────────┐
│                                                                                    │
│  ┌──────────────────────────────┐        HTTP/JSON + WS        ┌─────────────────┐  │
│  │        Desktop Client        │  ──────────────────────────▶ │   Store Node    │  │
│  │                              │                              │   (Fastify)     │  │
│  │  ┌────────────────────────┐  │  ◀────────────────────────── │                 │  │
│  │  │ Renderer (sandboxed)   │  │        events / print jobs   │  domain         │  │
│  │  │ React + TS + Vite      │  │                              │  application    │  │
│  │  └───────────┬────────────┘  │                              │  infrastructure │  │
│  │              │ typed RPC     │                              │  api            │  │
│  │  ┌───────────▼────────────┐  │                              └────────┬────────┘  │
│  │  │ Preload (allowlist)    │  │                                       │           │
│  │  └───────────┬────────────┘  │                                       │ driver    │
│  │  ┌───────────▼────────────┐  │                              ┌────────▼────────┐  │
│  │  │ Main process           │  │                              │    MongoDB      │  │
│  │  │ RPC proxy, auth token  │  │                              │ single-node RS  │  │
│  │  │ device adapters,       │  │                              │ transactions    │  │
│  │  │ updater, license, logs │  │                              └─────────────────┘  │
│  │  └───────┬────────────────┘  │                                                   │
│  └──────────┼───────────────────┘                                                   │
│             │ USB / serial / TCP / spooler                                          │
│  ┌──────────▼────────────────────────────────────────────────────────────────────┐  │
│  │ Receipt printer · Kitchen printer · Cash drawer · Scanner · Scale · A4 printer│  │
│  └───────────────────────────────────────────────────────────────────────────────┘  │
└────────────────────────────────────────────────────────────────────────────────────┘

Future (deferred): additional terminals ── LAN/HTTPS ──▶ same Store Node
Future (deferred): off-site backup ── encrypted archive ──▶ principal-controlled storage
```

---

## 2. Why this shape

| Force | Decision |
|---|---|
| Offline-first | Everything critical is local. No cloud call is on the sale path. |
| Atomic money + stock + ledger | MongoDB transactions require a replica set, so the installer provisions a single-node replica set. |
| Device variety | Device I/O lives in the Electron main process, behind adapters with fakes. The domain never imports a printer library. |
| Future multi-terminal | The renderer already talks to a service boundary. Moving that boundary to the LAN is a transport change, not a domain rewrite. |
| Testability | Domain is pure TypeScript; infrastructure is replaceable; devices have deterministic fakes. |
| Supportability | One health endpoint, one support bundle, one migration state, one backup/restore path. |
| Commercial licensing | License verification is a client concern but entitlement checks are enforced in the application layer. |

---

## 3. Processes and responsibilities

### 3.1 Store Node

| Layer | Contains | May import |
|---|---|---|
| `domain/` | Entities, value objects (`Money`, `Quantity`, `TaxRate`, `BusinessDate`), rules, typed errors | Nothing outside `domain` |
| `application/` | Use cases (commands/queries), transaction boundaries, authorization, idempotency, audit, outbox | `domain`, `contracts`, repository interfaces |
| `infrastructure/` | Mongo repositories, migrations, crypto, clock, ULID, logging, config, backup | `domain`, `application`, drivers |
| `api/` | Fastify routes, Zod validation, auth, error mapping, WebSocket events | `application`, `contracts` |
| `workers/` | Outbox dispatcher, report projections, expiry alerts, backup scheduler | `application`, `infrastructure` |

**Rules:**

- The domain never imports Mongo, Fastify, Electron, or a device library.
- Every write goes through one application use case and one transaction.
- The API layer contains no business rules; it validates, authorizes, calls a use case, maps errors.
- Repositories return domain objects, not raw Mongo documents, at the application boundary.

### 3.2 Desktop client

| Part | Responsibility | Must never |
|---|---|---|
| Renderer | UI, forms, local UI state, presentation | Access Node APIs, Mongo, filesystem, secrets, or the network directly |
| Preload | Narrow, typed RPC allowlist; no dynamic channel names | Expose `ipcRenderer`, `require`, or a generic `invoke` |
| Main | Window lifecycle, RPC proxy, token custody, device adapters, print runner, updater, license, logs, support bundle | Contain business rules that belong in the domain |

### 3.3 MongoDB

- Single-node replica set `rs0`, bound to `127.0.0.1`.
- Dedicated application user with least privilege.
- Schema validators on collections as defense in depth.
- Indexes created by migrations, not by ad-hoc code.
- Backups via `mongodump` plus a manifest, encrypted at rest.

---

## 4. Trust boundaries

| # | Boundary | Untrusted side | Control |
|---|---|---|---|
| TB-1 | Renderer ↔ preload/main | Renderer (XSS, compromised dependency) | `contextIsolation`, `sandbox`, no `nodeIntegration`, CSP, typed RPC allowlist, Zod validation, no remote content |
| TB-2 | Main ↔ Store Node | Loopback network | Per-install bearer token, bind `127.0.0.1`, origin check, rate limit, no CORS wildcard |
| TB-3 | Store Node ↔ MongoDB | Local network | Auth user/password, bind loopback, role separation, validators |
| TB-4 | Main ↔ devices | Device byte streams, drivers, PowerShell output | Adapters, timeouts, size caps, schema validation, no eval, fixed scripts |
| TB-5 | Store Node ↔ filesystem | Imported files, backup paths | Path allowlist, no traversal, size/type checks, atomic write + fsync |
| TB-6 | Future LAN clients | Other machines | TLS, per-user auth, device enrollment, rate limit (ADR-014) |
| TB-7 | Update feed | Internet | Signed updates, signature verification, staged rollout, rollback (ADR-015) |
| TB-8 | License file | Customer machine | Ed25519 signature, embedded public key, fingerprint match policy |

**Rule:** privilege is enforced where the data lives. Hiding a button is not a control.

---

## 5. API surface

Base: `http://127.0.0.1:<port>/api/v1` (v1, loopback only). All payloads are JSON, validated by Zod. All errors use the typed envelope.

| Group | Routes (indicative) | Notes |
|---|---|---|
| Auth | `POST /auth/login`, `/auth/refresh`, `/auth/logout`, `/auth/pin` | JWT access (short) + refresh (stored in OS keychain by main) |
| Health | `GET /health`, `/health/deep` | Service, DB, disk, migration, license |
| Catalog | `/categories`, `/products`, `/variants`, `/modifier-groups`, `/combos`, `/price-lists` | Reads for POS; writes for managers |
| Orders | `/orders`, `/orders/:id/send`, `/hold`, `/void`, `/split`, `/merge`, `/transfer` | Operational documents |
| Sales | `POST /sales`, `/sales/:id/refund`, `/sales/:id/receipt` | Immutable posted documents |
| Payments | `/payments`, `/payments/:id/void` | Split and mixed payments |
| Inventory | `/items`, `/stores`, `/lots`, `/movements`, `/counts`, `/transfers`, `/waste` | Append-only movements |
| Purchasing | `/suppliers`, `/purchase-orders`, `/goods-receipts`, `/supplier-invoices`, `/supplier-payments`, `/purchase-returns` | Approval thresholds |
| Cash | `/shifts`, `/shifts/:id/x-report`, `/shifts/:id/z-report`, `/cash-movements` | One open shift per terminal |
| Finance | `/accounts`, `/journals`, `/periods`, `/reports/trial-balance`, `/reports/tax` | Balanced postings only |
| Reports | `/reports/*` | Read-only projections + reconciliation status |
| Users | `/users`, `/roles`, `/permissions` | RBAC |
| Settings | `/settings`, `/settings/devices`, `/settings/numbering` | Device bindings, not discovery |
| License | `/license/status`, `/license/activate` | Activation verifies signature |
| Audit | `/audit`, `/audit/verify` | Read-only, hash chain |
| Print jobs | `GET /print-jobs?terminalId=`, `POST /print-jobs/:id/ack`, `/fail` | Client pulls/streams its own jobs |
| Events | `WS /events` | Order updates, print jobs, health |

### 5.1 Error envelope

```json
{
  "error": {
    "code": "INVENTORY_INSUFFICIENT_STOCK",
    "message": "Not enough Milk (need 250 ml, available 100 ml).",
    "details": { "itemId": "...", "requiredMilli": 250000, "availableMilli": 100000 },
    "correlationId": "01J...",
    "retryable": false
  }
}
```

Codes are stable and documented. Messages are localized in the client from `code` + `details`; the server message is a safe English fallback.

### 5.2 Idempotency

Every mutating request that creates a financial or stock effect requires an `Idempotency-Key` header (ULID). The application stores `{key, scope, requestHash, resultRef}` with a unique index. A duplicate returns the original result; a reused key with a different request hash is rejected.

---

## 6. Client ↔ service transport

### 6.1 v1: RPC through preload

```ts
// Renderer
const sale = await window.api.rpc('sales.create', payload);

// Preload (conceptual)
contextBridge.exposeInMainWorld('api', {
  rpc: (method: string, params: unknown) => ipcRenderer.invoke('rpc', { method, params }),
  onEvent: (handler: (event: AppEvent) => void) => { /* validated subscription */ }
});
```

Main:

1. Validates `method` against the generated allowlist.
2. Validates `params` with the method's Zod schema.
3. Checks the local session and permission.
4. Calls the Store Node with the service token.
5. Returns the parsed result or a typed error.
6. Never returns raw stack traces, tokens, or unredacted hardware identifiers.

### 6.2 Future: direct HTTP for LAN terminals

The renderer depends on an `ApiClient` interface with two implementations: `RpcApiClient` (v1) and `HttpApiClient` (future). UI code never knows which one is active. This is the boundary that makes multi-terminal a transport change (ADR-014).

---

## 7. Sale transaction (the critical path)

```text
Renderer                Main                    Store Node                  MongoDB
   │  sales.create         │                          │                         │
   ├──────────────────────▶│  POST /sales             │                         │
   │                       ├─────────────────────────▶│  validate + authorize   │
   │                       │                          │  load order + shift     │
   │                       │                          │  resolve prices/tax     │
   │                       │                          │  explode recipes        │
   │                       │                          │  allocate sequence      │
   │                       │                          │  BEGIN TRANSACTION ────▶│
   │                       │                          │   sale + sale lines     │
   │                       │                          │   payments              │
   │                       │                          │   stock movements       │
   │                       │                          │   stock balance update  │
   │                       │                          │   journal entry         │
   │                       │                          │   order status          │
   │                       │                          │   print jobs (outbox)   │
   │                       │                          │   audit event           │
   │                       │                          │   idempotency record    │
   │                       │                          │  COMMIT ───────────────▶│
   │                       │◀─────────────────────────┤  sale + job ids         │
   │◀──────────────────────┤                          │                         │
   │  receipt job          │  WS event: print job     │                         │
   │                       │◀─────────────────────────┤                         │
   │                       │  print via adapter       │                         │
   │                       │  ack / fail + retry      │                         │
   │                       │─────────────────────────▶│                         │
```

**Invariants:**

- Either all of sale, lines, payments, movements, balance, journal, status, print jobs and audit exist, or none.
- The sequence is allocated **inside** the transaction, so a failed sale does not consume a number.
- A duplicate submit returns the original sale; it does not print twice or deduct twice.
- A printer failure never rolls back the sale; it fails the print job and retries.
- The receipt is rendered from an immutable snapshot, not from live menu data.

---

## 8. Print job routing

Print jobs are created by the Store Node in the same transaction as the sale, with:

- `targetTerminalId` (the terminal that owns the device);
- `role` (`receipt`, `kitchen`, `invoice`, `label`);
- `payload` (a versioned render model, not raw bytes);
- `status` (`queued`, `printing`, `printed`, `failed`, `cancelled`);
- `attempts`, `lastError`, `idempotencyKey`.

The client fetches or receives its jobs, renders them with the local template and printer profile, sends bytes through the adapter, and acknowledges. A reprint creates a **new** job referencing the original, with a reason and an audit event.

Why not print inside the Store Node? Because in a multi-terminal future the printer is attached to a terminal, not the server. Doing it right now avoids a rewrite.

---

## 9. Authentication and authorization

- **Users** are local to the store. Passwords and PINs are hashed with Argon2id.
- **Login** returns a short-lived access token (JWT) and a refresh token. The main process stores the refresh token in the OS keychain (`safeStorage`); the renderer never sees either token.
- **POS PIN** unlocks the current session for a user with POS permission. It is not a replacement for a password on administrative actions.
- **Authorization** is computed once per request in the application layer from the user's role permissions, then enforced by the use case. Repositories do not decide permissions; they receive an already-authorized scope.
- **Supervisor approval** is a second authenticated actor recorded on the action (void, refund, discount override, stock adjustment, period reopen).
- **Single-store v1:** every record carries `storeId`; every query is scoped to the configured store. This is not multi-tenancy, but it keeps the door open and prevents cross-store accidents in future.

### Role matrix (summary)

| Permission | Owner | Manager | Cashier | Barista | Storekeeper | Accountant | Auditor |
|---|---|---|---|---|---|---|---|
| Sell / take payment | ✓ | ✓ | ✓ | — | — | — | — |
| Void before send | ✓ | ✓ | ✓ | — | — | — | — |
| Void after send / refund | ✓ | ✓ | approval | — | — | — | — |
| Discount within limit | ✓ | ✓ | ✓ | — | — | — | — |
| Discount above limit | ✓ | ✓ | — | — | — | — | — |
| Price/menu change | ✓ | ✓ | — | — | — | — | — |
| Stock adjustment / count approval | ✓ | ✓ | — | — | ✓ | — | — |
| Purchasing / GRN | ✓ | ✓ | — | — | ✓ | — | — |
| Journal / period close | ✓ | — | — | — | — | ✓ | — |
| User management | ✓ | ✓ | — | — | — | — | — |
| Reports | ✓ | ✓ | own shift | — | stock | finance | read-only |
| Audit | ✓ | ✓ | — | — | — | — | ✓ |
| License / backup / settings | ✓ | — | — | — | — | — | — |

The executable matrix lives in `packages/contracts` and is tested in USR-002.

---

### 9.1 Phase 2 roles (Principal 2026-11-17, Slice 2.1)

- **Admin** (the single `owner` role, shown as "Admin") holds every permission, including the Admin-only ones: `admin.license`, `admin.backup`, `admin.settings`, `data.transfer` (any import or export), `database.manage`.
- **Manager** holds everything except the Admin-only permissions. A Manager never sees the Admin in the user or role lists, never creates or grants a role with Manager-level rights (`users.manage`, `roles.manage`), and so can never create another Manager.
- **Seller** and **Delivery** (new built-in roles) see POS and inventory only (`sale.sell`, `catalog.view`, `stock.view`; Seller also `discount.withinLimit`). Like every user, they may change their own password.
- **Custom roles:** Admin and Manager (`roles.manage`) create them. A role may hold only permissions its creator holds. Built-in roles cannot be changed. A custom role is archived, never deleted, and only once no active user holds it. Changing a role's rights ends its holders' sessions. Migration 0004 relaxes the `roles` validator to shape checks; Zod checks names and permissions against the contracts.
- New permissions: `roles.manage`, `data.transfer`, `database.manage`, `catalog.view`, `stock.view`, `customers.manage`, `attendance.manage`, `dashboard.view`.

## 10. Data and money conventions

| Concept | Representation | Example |
|---|---|---|
| Money | integer minor units (`Int32`/safe `Number`) | 1250 = 12.50 EGP |
| Quantity | integer thousandths (`Int64`/safe `Number`) | 250000 = 250.000 ml |
| Rate | integer basis points | 1400 = 14% |
| Unit cost | integer micro-minor per base unit | 45000 = 0.045 EGP per ml |
| ID | ULID string, generated by the application | `01J8Z...` |
| Timestamp | UTC ISO-8601 in storage | `2026-11-09T14:03:00.000Z` |
| Business date | `YYYY-MM-DD` in store timezone | `2026-11-09` |

No floating point is persisted for money or quantity. See `05-DOMAIN-RULES.md` for rounding.

---

## 11. Deployment topology

### v1 (single machine)

```text
Windows 10/11 x64
├─ Cafe ERP Desktop (Electron, per-user install)
├─ Cafe ERP Store Node (Windows service, LocalSystem or dedicated account)
├─ MongoDB 7.x Community (Windows service, single-node replica set rs0)
├─ Data:   C:\ProgramData\CafeERP\db
├─ Logs:   C:\ProgramData\CafeERP\logs
├─ Backup: C:\ProgramData\CafeERP\backups  (encrypted; destination configurable)
└─ Ports:  4780 (Store Node, loopback), 27018 (Cafe ERP MongoDB rs0, loopback)
```

The installer provisions the replica set, creates the app DB user, applies migrations, and writes a machine-readable config. It must be idempotent and re-runnable.

Cafe ERP owns its MongoDB instance and binds it to loopback on port **27018** (D-022). Port 27017 is left to any customer-installed MongoDB service; the provisioner must refuse to adopt a foreign listener rather than stop or reconfigure it.

### Future (multi-terminal, deferred)

Store Node and MongoDB move to a store server; terminals run the Desktop Client and connect over TLS. No domain change; transport and enrollment only (ADR-014).

---

## 12. Repository layout

```text
cafe-erp/
├─ apps/
│  ├─ store-node/
│  │  └─ src/{domain,application,infrastructure,api,workers}/
│  └─ desktop/
│     └─ src/{main,preload,renderer}/
├─ packages/
│  ├─ contracts/      # Zod schemas, DTOs, RPC allowlist, error codes
│  ├─ ui/             # shared React components, tokens, icons
│  ├─ format/         # money/quantity/date formatting (pure)
│  └─ testing/        # fakes, fixtures, builders, test DB helpers
├─ resources/
│  ├─ print/          # receipt/invoice templates
│  ├─ scripts/        # fixed PowerShell scripts (no interpolation)
│  └─ icons/
├─ scripts/           # provision, backup, restore, release, drill
├─ docs/
└─ .github/
```

**Dependency direction:** `apps/* → packages/*`; `packages/*` never import from `apps/*`. Renderer never imports `apps/store-node`. `contracts` has no runtime dependency on Node or Electron.

---

## 13. Approved stack (baseline)

| Concern | Choice | Notes |
|---|---|---|
| Language | TypeScript, `strict: true` | No `any` in application/domain code |
| Runtime | Node 24 LTS (Store Node), Electron-bundled Node (main) | Versions pinned in lockfile |
| Desktop shell | Electron (current stable) | Security settings in §14 |
| UI | React + Vite + React Router | No server-side rendering |
| Server state | TanStack Query | Cache invalidation on WS events |
| Local UI state | Zustand | No business state duplicated |
| Forms | react-hook-form + Zod | Shared schemas from `contracts` |
| Styling | Tailwind + Radix primitives | Tokens in `packages/ui` |
| i18n | i18next + ICU messages | AR/EN, RTL |
| API | Fastify + Zod | JSON, typed errors |
| DB | MongoDB 7.x + official driver | Single-node replica set |
| Logging | Pino | JSON, redacted, correlation ID |
| IDs | ULID | Client- and server-generatable |
| Auth | `jose` JWT + Argon2id (`@noble/hashes`, ADR-027) | Tokens held by main |
| Printing | Internal ESC/POS encoder + adapter | Golden byte tests |
| Packaging | electron-builder (NSIS) | Per-user install |
| Updates | electron-updater | Signed, staged, rollback |
| Unit tests | Vitest | Domain and application |
| Property tests | fast-check | Money, quantities, allocations |
| E2E | Playwright (Electron) | Journeys, print fakes |
| Lint/format | ESLint + Prettier | CI-enforced |
| Hardware discovery | `systeminformation` + fixed PowerShell scripts | Pinned; see ADR-021 |

**Dependency policy:** any new runtime dependency requires an ADR stating license, maintenance, security history, exit path, and what happens if it disappears. No dependency with an unvetted `postinstall` script. Lockfile committed; CI uses `npm ci`.

---

## 14. Electron security baseline

Non-negotiable settings:

```ts
new BrowserWindow({
  webPreferences: {
    contextIsolation: true,
    sandbox: true,
    nodeIntegration: false,
    nodeIntegrationInWorker: false,
    webviewTag: false,
    preload: path.join(__dirname, 'preload.js')
  }
});
```

Plus:

- Content-Security-Policy: no `unsafe-eval`; `connect-src` limited to the Store Node and nothing else.
- Block `will-navigate` and `setWindowOpenHandler` except an explicit allowlist.
- Deny all permission requests (camera, mic, geolocation) by default.
- No remote module, no `enableRemoteModule`.
- No `shell.openExternal` with unvalidated input.
- Validate every IPC payload; reject unknown fields.
- Never expose `ipcRenderer`, `require`, `process`, or `fs` to the renderer.
- Disable devtools in production builds.
- Code signing and update signature verification (ADR-015).

Full checklist: `11-SECURITY-AND-OPERATIONS.md` §3.

---

## 15. Failure modes

| Failure | Expected behavior | Evidence |
|---|---|---|
| Store Node down | Blocking maintenance screen with support code; no data entry; auto-retry | E2E kill service |
| MongoDB down | Same, plus health detail; writes fail cleanly | Integration test |
| Migration fails | Auto-restore pre-migration backup; block startup; support code | Migration test |
| Disk full | Pre-flight check; warn at threshold; safe stop before write | Fault injection |
| Power loss mid-sale | Transaction rollback; integrity check on restart; no partial docs | Hard-kill test |
| Printer offline | Sale commits; job queued; retry with backoff; visible status | Fake printer test |
| Drawer fails | Payment still recorded; drawer event flagged; manual open path | Fake drawer test |
| Duplicate submit | One sale; duplicate returns original | Idempotency test |
| Clock changed | Business date from server; license tamper check; warning | Clock fixture |
| License expired | Read-only; export/backup still allowed | License tests |
| Config corrupt | Safe defaults + diagnostic; block only unsafe actions | Config fixture |
| Hardware scan hangs | Per-source timeout; partial result + warnings | Fake timeout |
| PowerShell blocked by AV | Scan degrades gracefully; manual device binding still works | Manual + fixture |
| Replica set not initialized | Installer repairs; health shows actionable error | Provisioning test |
| Port conflict | Configurable port; typed startup error | Provisioning test |
| Backup destination unavailable | Backup fails loudly; sales continue; alert | Backup test |

---

## 16. Observability

- Structured JSON logs (Pino) with `correlationId`, `storeId`, `terminalId`, `userId`, `useCase`, `durationMs`.
- Redaction of tokens, passwords, PINs, raw hardware serials, MAC addresses, customer phone numbers in logs.
- Log rotation by size and age; retention configurable.
- Health endpoint: service, DB, replica set, disk, migration version, license state, printer bindings.
- Counters: sales, failed sales, print jobs by status, outbox lag, backup age, audit chain status.
- Support bundle: version, migrations, health, redacted logs, config summary, last 200 audit events (no PII), disk info.

---

## 17. Performance budgets

| Operation | Target | Dataset |
|---|---|---|
| Cold start to POS login | ≤ 8 s | reference machine, 20k sales |
| Sale commit (payment → committed) | p95 ≤ 300 ms | 50k sales, 500 products |
| Product search keystroke → results | ≤ 100 ms | 5k products |
| Daily sales report | ≤ 2 s | 50k sales |
| Stock valuation report | ≤ 3 s | 2k items, 200k movements |
| Hardware quick scan | ≤ 1.5 s cached, ≤ 5 s uncached | typical POS PC |
| Print job render + send | ≤ 1 s | 80 mm receipt |

A performance claim is accepted only with metric, value, dataset and target named.

---

## 18. Architecture invariants (must never break)

1. The renderer never imports Node, Electron, MongoDB, `fs`, or a device library.
2. The domain never imports infrastructure.
3. All writes go through one application use case and one transaction.
4. Money and quantity are never floating point in storage or domain logic.
5. Financial and stock history is append-only; corrections are reversals.
6. A sale never fails because a printer, drawer, scale or license check failed.
7. No device I/O outside the Electron main process.
8. Every external input is validated against a schema; unknown fields are rejected.
9. Authorization is enforced in the application layer, not only in the UI.
10. Every print job is idempotent and addressed to a terminal.
11. No secret is ever shipped to or readable by the renderer.
12. The store service binds to loopback in v1.
13. Migrations are forward-only and tested from empty and from the previous release.
14. A backup is not trusted until it has been restored elsewhere.
