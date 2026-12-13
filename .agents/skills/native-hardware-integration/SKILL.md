---
name: native-hardware-integration
description: Use when integrating or debugging receipt printers (Bluetooth/USB, ESC/POS), cash drawers, scales, card terminals used only as reference capture, or external barcode scanners; when native modules or config plugins are required; when a hardware connection drops or a build fails because a native module is missing; or when behaviour must differ between Android and iOS. Triggers on "yazıcı", "fiş çıkmıyor", "ESC/POS", "bluetooth", "native module", "dev client", "izin", "connection lost".
license: Proprietary
---

# Native Hardware Integration

**Core principle:** hardware is unreliable and vendor-specific. Every device integration is an
*optional, replaceable adapter* behind a domain interface, with explicit failure states and a
documented supported-device list. **Never assume universal printer compatibility.**

## Architecture rule

- Hardware drivers live in `infrastructure/hardware/<device>` and implement a domain port
  (e.g. `ReceiptPrinter`, `BarcodeInput`). Domain and UI never import a vendor SDK.
- A failed device must degrade the app, never fail the sale: the sale commits, the receipt is queued
  and printable later (`pos-engine` atomicity).

## Receipt printers (ESC/POS)

- ESC/POS is a command-set family, not a guarantee: vendors differ in code pages, character sets,
  Turkish glyph coverage, paper width (58 mm = 32 chars, 80 mm = 48 chars at default font) and
  cut/drawer commands. Verify per model.
- Turkish characters: confirm the printer's code page covers `ç ğ ı İ ö ş ü`; if not, document a
  transliteration fallback rather than printing mojibake.
- Receipt layout is a **pure formatter** (data → command bytes) so it can be unit-tested without
  hardware; only the transport is mocked/abstracted.
- Job lifecycle: `queued → sending → printed | failed(retryable|terminal)`; persist jobs so a
  restart does not silently lose a receipt.
- Never print inside the sale DB transaction; print after commit.

## Transports (verify availability before promising support)

- Bluetooth (classic SPP vs BLE characteristics differ; many printers are SPP-only and iOS forbids
  unrestricted SPP), USB/OTG (Android), and network/LAN printers each need their own adapter.
- Because we use **Expo Development Builds**, confirm a compatible community/official module exists
  for the target transport *before* planning the feature; if none exists, the honest options are a
  custom native module (`expo-module`) or deferring the device class.
- Verify permission and manifest requirements per platform; an Android 12+ Bluetooth permission
  (`BLUETOOTH_CONNECT`, `BLUETOOTH_SCAN`) differs from iOS's MFi/`NSBluetoothAlwaysUsageDescription`
  model.

## Platform differences (must be stated in any plan)

| Concern | Android | iOS |
| --- | --- | --- |
| Bluetooth classic SPP | generally available | restricted/not available to arbitrary apps |
| USB/OTG serial | available | not applicable |
| Background BLE | constrained | stricter |
| Camera/HID input | works with keyboard-emulating scanners | same, but keyboard layout/`Return` handling differs |
| Permission prompts | runtime, revocable while backgrounded | mostly one-time, still re-check on resume |

Never claim "works on both platforms" without per-platform verification notes.

## Connection lifecycle and recovery

- Explicit state machine: `disconnected → connecting → ready → busy → error`; surface it in the UI.
- Reconnect with bounded exponential backoff; stop retrying on terminal errors (auth/pairing/model
  mismatch) and tell the user what to do.
- Detect silent death (printer out of paper, Bluetooth drop) with a write timeout and a status query
  where the protocol supports it — do not assume "write returned" means "printed".
- Store the last known device so re-pairing is not required every session; never auto-connect to an
  unverified device id.

## Cash drawer, scales, terminals

- Cash drawer: usually an ESC/POS pulse — same adapter family, same failure semantics.
- Scales: read-only integration; parse weight into fixed-precision integers (`financial-integrity`).
- Card terminals: we **record** references only; no acquirer protocol integration in this phase
  (`pos-engine`, `turkey-compliance`).

## Testing requirements

- Unit: receipt formatter golden files (bytes) for TR/EN text, 58 mm and 80 mm widths.
- Integration: mock transport for state machine, retries and timeouts.
- Device matrix: at least one real printer model per supported transport, documented in the test
  log with model, firmware and OS version. Emulator-only testing is not sufficient evidence.
- Failure drills: printer off, out of paper, Bluetooth disabled mid-job, app killed while queued.

## Verification

1. Sale completes with the printer off; receipt is queued and prints after reconnect.
2. Turkish characters render on the documented supported models (screenshot/photo evidence).
3. Reconnect after a forced drop without restarting the app.
4. HID scanner input reaches the cart through the shared normalization path (`barcode-scanner`).
5. Dev client build contains the native module (no "module not found" crashes).
6. Supported-device list updated with what was actually tested.

## Delegation

`expo-dev-client` (build/distribute dev client) · `expo-module` (custom native module) ·
`barcode-scanner` (HID input) · `pos-engine` (receipt content rules) · `systematic-debugging`
(field failures).

## Red flags

- "ESC/POS is standard, so it will print" — code pages and widths are not standard.
- Printing inside the sale transaction.
- Domain code importing a vendor SDK.
- Promising iOS Bluetooth printing without verifying the transport is permitted.
- Buffering receipt text in memory only.
- Claiming hardware support without a documented tested model.
