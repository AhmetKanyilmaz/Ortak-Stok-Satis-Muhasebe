---
name: barcode-scanner
description: Use when implementing or debugging barcode capture with Expo Camera — EAN-13, EAN-8, UPC-A, UPC-E, Code 128 and QR — including symbology selection, normalization (leading zeros, check digits, UPC-A/EAN-13 equivalence), duplicate-scan suppression, camera permissions, fast local product lookup, or handling an unknown/not-found barcode. Triggers on "barkod", "kamera", "tarama", "EAN", "UPC", "QR", "aynı barkodu iki kez okuttu", "barkod bulunamadı".
license: Proprietary
---

# Barcode Scanner

**Core principle:** a scan is an *input event*, not an action. Normalize first, look up locally,
then decide. The scanner must never block the checkout flow waiting for a network.

## Symbologies and what they mean

| Symbology | Typical length | Notes |
| --- | --- | --- |
| EAN-13 | 13 digits | Default retail GTIN; check digit validates |
| EAN-8 | 8 digits | Short retail; **do not** zero-pad into EAN-13 for lookup unless you also store it that way |
| UPC-A | 12 digits | Numerically equal to EAN-13 with a leading `0` — decide the canonical form |
| UPC-E | 8 digits | Compressed UPC; expands to UPC-A/GTIN-12/13 — expansion rules are lossy, verify against the actual standard before implementing |
| Code 128 | variable | Internal/asset labels, often non-numeric |
| QR | variable | Non-GTIN payloads possible (URL, JSON, internal id) — never assume digits |

Rules:

- B1. Store and index barcodes as **normalized text**, not as integers (leading zeros matter).
- B2. Validate the check digit for GTIN-family codes; a failing check digit is a scan error, not a
  product id.
- B3. Record the symbology alongside the raw value; two symbologies can carry the same digits and
  mean different things.
- B4. Canonicalization policy must be **one documented function** used by scanning, importing and
  searching. If UPC-A is treated as EAN-13 with a leading zero, say so once and apply it everywhere.
- B5. QR payloads are parsed explicitly (known prefixes/schemas only); unknown QR payloads are
  rejected with a clear message rather than being treated as a barcode string.

## Capture pipeline

1. Permission gate (see below) → 2. camera preview with a scan region → 3. decode →
4. normalize + validate → 5. local indexed lookup → 6. outcome handling.

- Do not scan while a modal/permission dialog is open.
- Pause decoding while a result is being committed to the cart to avoid double-adds.

## Duplicate scan prevention (two independent layers)

- L1. **Time/frame debounce:** ignore the same normalized code seen again within a short window
  (configurable, e.g. ~600–1000 ms) or while the previous result is still being processed.
- L2. **Intent rule:** re-scanning the same code increments quantity only through the cart's
  explicit quantity path — never by firing a second "add" action. Rapid identical scans in a
  self-checkout flow must be *deliberate*, not accidental.
- Never rely solely on debounce for correctness; it is UX, not integrity.

## Fast local lookup

- Lookup hits a local index on `(tenant_id, normalized_barcode)`; the query must be index-backed
  (see `drizzle-sqlite-expert`: assert with `EXPLAIN QUERY PLAN`).
- Cache the last-N scanned products in memory for repeat scans.
- No network call on the scan path. A remote catalog refresh is a background job.

## Unknown barcode

Offer, in this order: (a) search by name/SKU, (b) quick-create product with the scanned code
pre-filled (only if the role permits), (c) ignore and continue. Never create a placeholder product
silently, and never push a "misc item" into the ledger without a documented rule.

## Permissions (Expo)

- CAMERA permission is requested at the moment of first use, with a rationale; denial must degrade
  gracefully (manual entry still works).
- Re-check permission on resume (`AppState`), because Android users can revoke while backgrounded.
- Because we use Development Builds, confirm the camera module is present in the dev client; a
  missing native module surfaces as a runtime crash, not a permission error.

## External (hardware) scanners

- Many Bluetooth/USB scanners act as a keyboard (HID). Route their input through the **same
  normalization function** as camera scans; never fork the parsing logic.
- Detect HID burst patterns (fast keystrokes ending with Enter) with a documented heuristic and
  make it configurable per device.
- Camera and HID scanners must produce identical cart results for the same code.

## Verification

1. Known good EAN-13 / EAN-8 / UPC-A fixtures resolve to the expected product.
2. A code with a broken check digit is rejected with a clear error.
3. Same code scanned twice within the debounce window adds one line, not two.
4. Zero-padding/leading-zero cases resolve consistently (canonical form proven by a round-trip test).
5. Unknown code shows the three documented outcomes.
6. Camera permission denied → manual entry path works; no crash.
7. HID scan and camera scan of the same code produce identical cart state.
8. `EXPLAIN QUERY PLAN` shows index use for the lookup.

Test matrices belong in `mobile-quality-assurance`; fixtures must be *synthetic* codes, not real
customer data.

## Delegation

`expo-examples` (`with-camera` pattern) · `expo-module` (only if a native capability is missing) ·
`drizzle-sqlite-expert` (index, canonical column) · `pos-engine` (cart consequences) ·
`native-hardware-integration` (HID/Bluetooth specifics).

## Red flags

- Storing barcodes as numbers (loses leading zeros).
- Treating UPC-A and EAN-13 as different products when the canonical policy says otherwise.
- Network lookup on the scan path.
- Debounce used as the only duplicate protection.
- Silently creating products from unknown codes.
- Duplicating normalization logic in the camera path and the HID path.
