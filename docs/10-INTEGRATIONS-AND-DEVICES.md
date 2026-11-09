# 10 — Integrations and Devices

**Status:** Approved; Gate 0 signed 2026-11-09
**Owner:** Technical Director
**Last review:** 2026-11-09

This document covers every physical and external integration: printers, cash drawer, scanner, scale, payment terminal, customer display, KDS, and the principal's hardware discovery module.

**Prime rule:** devices are untrusted. They are slow, disconnected, misconfigured, blocked by antivirus, or replaced mid-shift. A device failure must never fail a sale, corrupt data, or block the store.

---

## 1. Principles

1. **Adapters, not calls.** Every device sits behind a typed port with at least one deterministic fake.
2. **Main process only.** Renderer never touches USB, serial, TCP, spooler or PowerShell.
3. **Outbox for output.** Printing is asynchronous, retryable and idempotent.
4. **Explicit binding.** Auto-detection suggests; the user binds a role to a device.
5. **Validate bytes and metadata.** Timeouts, size caps, schema validation, typed errors.
6. **Degrade honestly.** If a device is unavailable, show it, queue the work, and continue.
7. **No secrets on devices.** No license key, token or password is written to a printer or file.
8. **Test with fixtures.** CI never needs a real printer, scale or drawer.

---

## 2. Port interfaces

```ts
// packages/contracts/src/devices.ts (conceptual)

export interface PrinterPort {
  print(job: RenderJob): Promise<PrintResult>;
  test(profile: PrinterProfile): Promise<PrintResult>;
  status(): Promise<PrinterStatus>;
}

export interface DrawerPort {
  open(input: { reason: string; actorId: string; terminalId: string }): Promise<void>;
}

export interface ScannerPort {
  onScan(handler: (scan: ScanEvent) => void): () => void;
}

export interface ScalePort {
  readStable(timeoutMs: number): Promise<WeightReading>;
}

export interface PaymentTerminalPort {
  authorize(input: PaymentRequest): Promise<PaymentResult>;
  void(input: VoidRequest): Promise<PaymentResult>;
  refund(input: RefundRequest): Promise<PaymentResult>;
  settle(input: SettleRequest): Promise<SettleResult>;
}

export type PrintResult =
  | { ok: true; jobId: string; durationMs: number }
  | { ok: false; code: PrintErrorCode; message: string; retryable: boolean };
```

Every port has:

- `Fake*` implementation in `packages/testing`;
- timeout and cancellation semantics;
- typed error codes;
- no business logic.

---

## 3. Print job lifecycle

```text
queued ──claim──▶ printing ──ok──▶ printed
  │                  │
  │                  └──error──▶ failed ──retry (backoff)──▶ printing
  │                                  │
  │                                  └──max attempts──▶ dead_letter
  └──cancel──▶ cancelled

reprint: new job ──▶ queued (references original job/sale, requires reason + audit)
```

Rules:

- The job is created **inside the sale transaction**.
- The payload is a versioned render model, not raw bytes.
- The terminal renders with its own profile (width, code page, logo, language).
- A job is claimed by exactly one terminal; claiming is atomic.
- Retries use exponential backoff with jitter and a cap.
- `dead_letter` is visible in the UI and support bundle.
- A reprint never re-posts money or stock.
- The receipt is rendered from the immutable sale snapshot.

---

## 4. ESC/POS

**Baseline (D-011 final, 2026-11-09):** generic ESC/POS on 80 mm and 58 mm paper, with the Epson TM-T20III as the reference model. Profiles are configurable and bound at setup so a café's own printer can be used. Arabic and 58 mm behaviour must still be proven with golden fixtures and real hardware in Phase 6 (R-002).

### 4.1 Encoder

Implement a small internal encoder with a command builder and golden byte tests. Do not couple the domain to it.

Minimum command set:

| Function | Command (indicative) |
|---|---|
| Initialize | `ESC @` |
| Align | `ESC a n` |
| Bold | `ESC E n` |
| Font size | `GS ! n` |
| Feed | `ESC d n` |
| Cut | `GS V m` |
| Drawer kick | `ESC p m t1 t2` |
| QR code | `GS ( k ...` |
| Raster image | `GS v 0 ...` |
| Code page | `ESC t n` |

### 4.2 Widths and characters

| Paper | Font A columns | Typical use |
|---|---|---|
| 58 mm | 32 | Small receipts, kitchen tickets |
| 80 mm | 48 | Main receipts, invoices |

### 4.3 Arabic

Arabic is the highest-risk print area. Strategy:

1. Prefer a printer profile with a known Arabic code page (e.g., CP864/CP1256) and verify with a real device.
2. If the printer does not shape Arabic correctly, render the Arabic block as a raster image at the correct width and send it as `GS v 0`.
3. Never assume a generic printer handles Arabic. The profile must declare its capability.
4. Golden fixtures must include real Arabic text (product names, modifiers, footer), not `???`.

### 4.4 Logo and QR

- Logo: monochrome raster, max width = paper width, max height configured.
- QR: receipt lookup URL or invoice verification payload; never a secret.
- Invalid image: skip with a warning, do not fail the receipt.

### 4.5 Golden fixtures

Commit byte fixtures for:

- 58 mm English receipt;
- 80 mm English receipt;
- 80 mm Arabic receipt (code page and raster variants);
- kitchen ticket;
- drawer kick;
- cut;
- QR;
- logo;
- a long receipt that spans multiple feeds.

Tests compare bytes exactly. A change to the encoder must update fixtures deliberately and explain why.

---

## 5. Receipt template

Required fields:

- store name, address, phone, tax registration, logo (optional);
- receipt number, business date, time, terminal, cashier;
- order type, table (if dine-in), customer (optional);
- lines: quantity, name, variant, modifiers, notes, unit price, line total;
- subtotal, discounts (with reason/approver if visible), service charge, delivery fee, tax (rate and amount), tip, grand total;
- payments: method, amount, reference, change;
- footer text, return policy, QR;
- `REPRINT` marker and original receipt reference on reprints;
- Arabic/English per locale, with correct shaping and alignment.

The template is versioned. A sale stores the template version used.

---

## 6. Kitchen tickets

- Routed by category → printer group.
- Content: order number, time, type/table, item, quantity, modifiers, notes.
- No prices, no payment information.
- One ticket per routing group; reprint allowed with audit.
- If a printer is down, the job queues and the expo screen shows the failure.
- KDS is deferred; the port is reserved.

---

## 7. A4 invoice

- Generated as PDF from an HTML template via Chromium `printToPDF` in a hidden window.
- Legal fields: seller name/address/tax ID, buyer (optional), invoice number, issue date, lines, tax breakdown, totals, QR, template version.
- Number allocated in the sale transaction (`INV-...`).
- Arabic shaping is handled by Chromium; verify with real content.
- PDF path is stored with a content hash; the invoice is reproducible from the snapshot.
- E-invoicing submission is out of scope and final for v1 (ADR-023, accepted 2026-11-09); fields are reserved and the café-facing disclosure is mandatory. A café with a legal e-invoicing obligation needs a separate solution.

---

## 8. Cash drawer

- Default: kick through the receipt printer (`ESC p 0 25 250`).
- Alternative: USB relay or serial drawer, behind `DrawerPort`.
- Opening on a cash sale is automatic.
- No-sale open requires permission and reason; audited.
- Drawer failure never fails the payment; it shows a manual-open instruction and records the event.

---

## 9. Barcode scanner

- Most scanners are HID keyboard wedges. They do **not** appear as a distinct USB category reliably.
- Integration is input timing and prefix/suffix parsing in the renderer:
  - characters arriving faster than a human typing threshold;
  - terminated by Enter/Tab;
  - optional prefix to distinguish scanner from keyboard.
- A scan resolves a SKU to a product/variant; unknown code shows a typed error.
- Rapid duplicate scans are debounced by code + time window.
- Serial scanners are supported through `ScannerPort` in main.
- Do not require device enumeration for a keyboard-wedge scanner.

---

## 10. Weighing scale

- **v1 default: disabled** (D-021, ADR-025). The `ScalePort` interface and fake remain, but no weighing is enabled at the counter.
- Enable per café only after a protocol is chosen and tested on real hardware; do not ship an untested protocol.
- Serial/COM with a configured protocol (baud, parity, data bits, stop bits).
- `readStable(timeoutMs)` returns a stable weight or a typed error (`SCALE_TIMEOUT`, `SCALE_UNSTABLE`, `SCALE_PROTOCOL_ERROR`).
- The weight is converted to the item's base unit with integer math.
- A fake scale with recorded frames is used in tests.
- Supported protocols are listed explicitly; unknown protocols are rejected at configuration time.

---

## 11. Payment terminal

### v1: manual adapter

- Cashier selects "Card", enters the amount, completes the payment on the provider terminal, then records:
  - amount;
  - reference/auth code (required);
  - terminal ID (optional).
- The sale is posted as card payment; the reference is stored.
- A card total reconciliation report compares recorded card sales to the provider settlement (manual entry of settlement total).
- Void/refund links to the original payment and records the provider reference.

### Future: provider adapter

Requires a new ADR covering:

- provider and country;
- SDK/API terms, certification and cost;
- timeout, retry, duplicate and offline behavior;
- settlement and reconciliation;
- PCI scope (never store card data).

**Never store card numbers, CVV or full track data.** Only a reference/auth code.

---

## 12. Customer display and KDS (deferred)

Ports are defined; no v1 implementation. They must not leak into the domain. When implemented, they consume events (order updated, payment complete) and never write.

---

## 13. Device configuration and test

- A settings screen lists roles: receipt printer, kitchen printer, invoice printer, cash drawer, scanner, scale, customer display.
- Each role binds to a device key + transport profile.
- "Test print" / "Test drawer" / "Test scan" / "Test weight" actions produce a typed result.
- Bindings persist in `device_bindings`, scoped by terminal.
- Changing a binding is audited.
- A missing binding blocks only the dependent action, not sales (except the receipt printer, which queues).

---

## 14. Error taxonomy

| Code | Meaning | Retryable | User action |
|---|---|---|---|
| `PRINTER_OFFLINE` | Device not reachable | Yes | Check cable/network/power |
| `PRINTER_NOT_FOUND` | Binding points to nothing | No | Rebind device |
| `PRINTER_BUSY` | Spooler/device busy | Yes | Wait/retry |
| `PRINTER_PAPER_OUT` | Paper sensor | Yes | Load paper |
| `PRINTER_COVER_OPEN` | Cover sensor | Yes | Close cover |
| `PRINTER_ENCODING_UNSUPPORTED` | Profile cannot render text | No | Change profile/language |
| `DRAWER_KICK_FAILED` | Kick command failed | Yes | Open manually, report |
| `SCALE_TIMEOUT` | No stable weight | Yes | Retry |
| `SCALE_UNSTABLE` | Weight fluctuating | Yes | Place item, retry |
| `SCALE_PROTOCOL_ERROR` | Bad frame | No | Check protocol |
| `SCANNER_UNKNOWN_CODE` | SKU not found | No | Search manually |
| `PAYMENT_REFERENCE_REQUIRED` | Missing card reference | No | Enter reference |
| `DEVICE_SCAN_TIMEOUT` | Hardware scan source timed out | Yes | Retry/partial results |
| `DEVICE_SCAN_BLOCKED` | OS/AV blocked enumeration | No | Manual binding / allowlist |
| `DEVICE_KEY_UNSTABLE` | Device identity changed | No | Rebind |

Errors are stable codes, localized in the client, with a correlation ID.

---

## 15. The principal's universal code — classification

**File received:** `UniversalHardware.js` (Arabic instructions, CommonJS, ~850 lines, requires `systeminformation`).
**Status:** **Classified; not adopted as code.**
**Decision:** ADR-021. **Do not import, execute, copy or paste it.**

### 15.1 What it does

| Capability | Implementation | Useful? |
|---|---|---|
| System/motherboard/BIOS/CPU/memory | `systeminformation` | Yes |
| Disks and filesystems | `systeminformation` | Yes |
| MAC addresses and IPs | `os.networkInterfaces()` | Partially (not identity) |
| USB devices | `systeminformation.usb()` | Yes |
| Serial/COM ports | `systeminformation.serial()` | Yes |
| Printers | `systeminformation.printer()` | Yes (enumeration only) |
| Windows PnP devices | PowerShell `Get-PnpDevice` | Yes, with constraints |
| Windows COM ports | PowerShell `Get-CimInstance Win32_PnPEntity` | Yes, with constraints |
| Device classification | Keyword matching | Hint only |
| Machine fingerprint | SHA-256 over UUID/board/disk serials | Yes, redesigned |
| Device change watch | 2.5 s polling | Setup screen only |
| CLI runner | `require.main === module` | No (not needed) |

### 15.2 Findings (why it is not adopted as-is)

| # | Finding | Risk | Correction |
|---|---|---|---|
| 1 | Polls every 2.5 s, spawning multiple `systeminformation` calls and PowerShell processes | CPU, disk, AV/EDR noise on a POS machine | On-demand scan + cache; watch only on setup screen with backoff |
| 2 | Uses `-ExecutionPolicy Bypass` | Security smell; may be blocked or flagged | Fixed, non-interpolated scripts; prefer `-NoProfile -NonInteractive`; document any bypass need |
| 3 | Fallback ID `${source}-${index}` | Unstable across scans; false change events | Stable keys from PnP ID / COM + PnP / printer name / VID:PID:serial |
| 4 | `safe()` swallows all errors and returns `[]` | Silent partial failures | Return `warnings[]`, per-source timings, typed partial results |
| 5 | Keyword classification treated as a device type | Wrong printer/scale selection | Classification is a hint; user binds roles explicitly |
| 6 | Plain SHA-256 over raw serials | Privacy/correlation risk | HMAC domain separation; store only hashed components |
| 7 | Includes raw MAC addresses in the identity result | Volatile; privacy | Hash the MAC as an optional component; never raw, never logged (ADR-012) |
| 8 | No schema validation of PowerShell JSON | Crash/misparse on unexpected output | Zod validation, size caps, defensive mapping |
| 9 | CommonJS, no types, no tests | Unmaintainable | TypeScript module, unit tests, fixtures |
| 10 | Enumeration is mistaken for integration | Printer discovered ≠ printer can print | Separate discovery from transport/printing |
| 11 | No cancellation of an in-flight scan | Shutdown/UI freeze | Abort signals and per-source timeouts |
| 12 | `systeminformation` not pinned/reviewed | Supply chain | Pin, audit, adapter boundary, fallback |

### 15.3 What we reimplement (narrow scope)

- `HardwareDiscoveryService` in Electron main.
- On-demand `scan({ scope: 'quick' | 'full', force?: boolean })`.
- Sources: system, usb, serial, printers, PnP, COM.
- Normalized `DiscoveredDevice[]` with stable keys and a `category` hint.
- `warnings[]`, `timings`, `cacheHit`, `durationMs`.
- `MachineIdentityService` with HMAC fingerprint.
- Optional `watch()` used only by the device-setup screen.

### 15.4 What we do not build

- CLI runner.
- Continuous background polling.
- Automatic device role assignment.
- MAC as the sole identity (a hashed MAC may be one optional component for licensing, per ADR-012).
- Raw serial/MAC persistence or telemetry.
- Any import of the supplied file.

---

## 16. Hardware discovery design

### 16.1 DTO

```ts
export type DeviceCategory =
  | 'printer'
  | 'serial-adapter'
  | 'barcode-scanner-hint'
  | 'scale-hint'
  | 'cash-drawer-hint'
  | 'card-reader-hint'
  | 'storage'
  | 'network-adapter'
  | 'audio'
  | 'camera'
  | 'keyboard'
  | 'mouse'
  | 'unknown-usb'
  | 'unknown';

export interface DiscoveredDevice {
  deviceKey: string;          // stable
  source: 'system' | 'usb' | 'serial' | 'printer' | 'pnp' | 'com';
  displayName: string;
  manufacturer?: string;
  category: DeviceCategory;   // hint only
  confidence: 'high' | 'low';
  transport: 'usb' | 'serial' | 'network' | 'hid' | 'virtual' | 'unknown';
  port?: string;              // COM3, 192.168.1.50:9100
  vendorId?: string;
  productId?: string;
  serialNumber?: string;      // redacted in renderer/logs
  status?: string;
  isDefault?: boolean;
}

export interface HardwareScanResult {
  scannedAt: string;
  durationMs: number;
  cacheHit: boolean;
  devices: DiscoveredDevice[];
  warnings: { source: string; code: string; message: string }[];
  timings: Record<string, number>;
}
```

### 16.2 Stable device keys

Priority order:

1. PnP instance ID (normalized).
2. COM port + PnP ID.
3. Windows printer name.
4. USB `VID:PID:serial` (serial required for stability).
5. Content hash of source + name + port (last resort, low confidence).

Never use an array index. A device with no stable key is shown with `confidence: 'low'` and cannot be bound without a test.

### 16.3 Scan rules

- Per-source timeout: 2 s system, 3 s USB/serial/printer, 5 s PowerShell; total budget 8 s.
- Cache: 5 minutes; `force` bypasses.
- Partial success is allowed and reported.
- The UI shows a progress state and a cancel button.
- No scan on app startup. Scan when the device screen opens or the user asks.
- Results are redacted for the renderer: no raw serial, no MAC, no full PnP instance string.
- Full detail is available only in an explicit local diagnostics export, and even then serials are truncated/hashed.

### 16.4 PowerShell rules

- Scripts are fixed files in `resources/scripts/`, never built from user input.
- `execFile` with an absolute path; no shell.
- `-NoProfile -NonInteractive -WindowStyle Hidden`.
- No `Invoke-Expression`, no downloaded scripts, no `Add-Type` from strings.
- Timeout, `maxBuffer`, `windowsHide`.
- JSON parsed and validated with Zod; arrays capped.
- Failures are warnings, not crashes.
- Antivirus/EDR guidance is documented for support.

### 16.5 Watching

- Only while the device-setup screen is open.
- Interval 10 s, not 2.5 s.
- Exponential backoff on failure (10 s → 20 s → 40 s → max 120 s).
- Stop on unmount, window close or app quit.
- No CPU burn when idle.

---

## 17. Machine fingerprint and license binding

### 17.1 Identifiers

| Identifier | Source | Weight |
|---|---|---|
| System UUID | `systeminformation.system().uuid` | High |
| Motherboard serial | `systeminformation.baseboard().serial` | High |
| Disk serials (sorted) | `systeminformation.diskLayout()` | Medium |
| BIOS serial | `systeminformation.bios().serial` | Low (optional) |

Excluded: MAC addresses, hostname, IP, username, installed software.

Normalize and discard junk: empty, `To be filled by O.E.M.`, `Default string`, `None`, `0`, `N/A`.

### 17.2 Computation

```text
componentHash(x) = HMAC-SHA256("cafe-erp:machine-component:v1", normalize(x))
fingerprint      = SHA-256(canonicalJson({ v: 1, platform, componentHashes }))
```

- Store `fingerprint` and `componentHashes` only.
- Never store or log raw identifiers.
- The domain separator is public; its purpose is cross-app separation, not secrecy.

### 17.3 Match policy

| Situation | Behaviour |
|---|---|
| Exact fingerprint | Full activation |
| 2 of 3 components match | Allow, audit `LICENSE_HARDWARE_PARTIAL_MATCH`, warn |
| Disk-only change | Allow, audit, no reactivation |
| 1 of 3 components match | 7-day grace, prompt support |
| 0 of 3 components match | Read-only, support code |
| 3 changes in 30 days | Require reactivation |
| Cloned fingerprint seen on another activation | Vendor-side conflict, manual transfer |

### 17.4 License integration

- The license is an Ed25519-signed blob containing: license ID, licensee, store, fingerprint, features, issuedAt, expiresAt, graceDays, maxActivations.
- The app verifies with an embedded public key.
- The fingerprint is an **input** to the license, not the protection itself.
- The private key never leaves the vendor.
- Expiry → read-only (grace days default to 0 and are set only by the principal); data is always exportable and backup-able.
- Transfer: vendor reissues; old activation revoked.

### 17.5 Clock tamper

- Store `lastSeenAt` monotonically.
- Backward jump beyond tolerance (e.g., 24 h) → warning and limited mode.
- NTP drift within tolerance is accepted.
- Never destroy data or lock out an honest user because of a clock glitch.

---

## 18. External inputs — resolved by default

No further external inputs will arrive (ADR-025). The table records the final default or best fit; each is resolved once with its residual risk.

| Input | Needed for | Status | Default / decision |
|---|---|---|---|
| Exact receipt printer model(s) | Profile and golden tests | **Resolved by default** | D-011 final: generic ESC/POS 80/58; Epson TM-T20III reference; configurable profiles |
| Kitchen printer model | Routing tests | **Resolved by default** | Same as receipt (D-011) |
| Scale model and protocol | `ScalePort` | **Resolved by default** | Weighing disabled in v1 (D-021); enable per café after a tested protocol |
| Barcode scanner model | Input timing | **Resolved by default** | HID keyboard wedge |
| Card provider and terminal | Payment integration | Pending, non-blocking | Manual adapter (Gate 0 5.3=A) |
| Invoice legal fields / e-invoice requirement | A4 invoice | **Resolved by default** | Reserved fields, no submission (ADR-023); disclosure |
| Principal's universal code | Discovery/fingerprint | **Received and classified** | Reimplemented narrowly (ADR-021) |
| Device-specific SDKs (if any) | Future adapters | Not received | Not integrated |

---

## 19. Test fixtures

Commit:

- sanitized `systeminformation` JSON for a typical POS PC;
- Windows PnP and COM JSON samples;
- printer byte fixtures (§4.5);
- Arabic receipt raster fixture;
- scale frames (stable, unstable, timeout);
- drawer kick bytes;
- scanner sequences (fast, slow, unknown SKU, duplicate);
- a fake clock for license tests;
- fingerprint fixtures for exact, partial, disk-only, zero-match.

No real customer data, serial numbers or MAC addresses in fixtures. Use synthetic values.

---

## 20. Acceptance criteria for Slice 6.4

1. Scan returns system, USB, serial, printer and PnP devices with stable keys and timings.
2. Shuffled enumeration order produces identical keys.
3. A printer and a COM scale are discovered; categories are hints.
4. Binding a printer by name persists across restart and a test print succeeds (or fails with a typed error).
5. Hardware scan never blocks the UI; cancel works.
6. No continuous polling when the setup screen is closed.
7. PowerShell failure degrades to a warning; manual binding still works.
8. Fingerprint is stable across reboots.
9. Disk-only change is allowed with audit; board + disk change requires reactivation.
10. Zero matches → read-only with a support code.
11. No raw serial, MAC or PnP string in renderer payloads or logs.
12. All fixtures and fake-runner tests pass in CI.
13. The supplied `UniversalHardware.js` is not present in the repository.
