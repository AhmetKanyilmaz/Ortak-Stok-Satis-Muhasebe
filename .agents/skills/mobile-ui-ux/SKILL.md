---
name: mobile-ui-ux
description: Use when designing or reviewing POS screens and flows — checkout speed, one-handed use, touch target sizes, typography and contrast, dark/light theming, loading/empty/error states, offline and sync status indicators, Turkish/English localization, or tablet layouts. Triggers on "ekran", "tasarım", "buton küçük", "karanlık tema", "çeviri", "yükleniyor", "offline göstergesi", "tablet".
license: Proprietary
---

# Mobile UI/UX (POS)

**Core principle:** the cashier's throughput beats decoration. A screen is good when a tired
operator can complete a sale one-handed, in the fewest taps, with gloves-free precision — and can
always tell whether the device is online and whether data is saved.

## Priorities (in order)

1. Never lose or hide a completed sale.
2. Scan → cart → pay in the minimum taps.
3. Always show sync/offline state honestly.
4. Errors are actionable, in the operator's language.
5. Only then: visual polish.

## Layout and touch

- Minimum touch target 44×44 pt (iOS) / 48×48 dp (Android); primary checkout actions larger.
- Keep the primary action inside the bottom third (thumb reach) on phones; destructive actions are
  never adjacent to the primary action.
- Numeric keypad for quantity/price input; no free-text where digits are expected.
- Design for 2 sizes minimum: compact phone and tablet. Tables and grids must scroll, not squeeze.
- Landscape is supported for tablet cashier stations; never hardcode portrait-only assumptions.

## Checkout-specific UX rules

- Cart lines show: name, quantity, unit price, line total. Money formatting comes from the shared
  money formatter (`financial-integrity`), never from ad-hoc `toFixed`.
- Scanning feedback must be immediate: visual flash + optional haptic/sound; the same code scanned
  twice must not silently add twice (`barcode-scanner` L1/L2).
- The "complete sale" button has an explicit in-flight state and is not double-tappable
  (duplicate-submission protection is layered with the idempotency key).
- Split payment UI shows remaining balance at all times; the confirm action is disabled until the
  policy is satisfied.
- Never block the checkout on a network spinner. Offline is a normal state, not an error.

## States (every list and form must define all five)

`loading` · `empty (with the next action)` · `error (retryable, with cause)` · `offline` ·
`syncing/pending`. A screen that only implements the happy path is incomplete.

## Sync visibility

- A persistent, unobtrusive indicator: `online & synced` / `pending N` / `offline` / `sync error`.
- Pending counts must be real (outbox-backed), not decorative.
- Tapping it opens a sync detail view listing failed items and their errors (`offline-sync-engine`).

## Typography and accessibility

- Base body ≥ 16 sp; respect OS font scaling and verify layouts at large text sizes.
- Contrast ≥ 4.5:1 for body text; never rely on colour alone (sync state also needs an icon/label).
- Screen-reader labels for icon-only buttons, and logical focus order on checkout.
- Support both light and dark themes via semantic tokens; never hardcode hex in components.

## Theming

- Tokens (colour, spacing, radius, type scale) live in one place; `expo-design-system` owns the
  token system. This skill owns *POS-specific* usage rules, not the token architecture.
- Semantic names (`surface`, `danger`, `success`, `muted`) — no `blue500` in component code.

## Localization (TR / EN)

- All user-facing strings live in the i18n catalog; zero hardcoded strings in components.
- Turkish specifics: correct casing for `i/İ` and `ı/I` (never `toUpperCase()` blindly), decimal and
  thousand separators (`1.234,56`), currency symbol placement, and plural forms.
- Dates/times use the locale formatter; numbers are formatted once at the UI edge from integers.
- Layouts must tolerate ~30% string growth (German/English labels are often longer than Turkish).
- Receipt/print output has its own locale rules — see `native-hardware-integration`.

## Verification

1. Tap-count audit for: scan → add → pay → receipt (document the count, keep it minimal).
2. One-handed reach test on a phone; destructive vs primary action separation confirmed.
3. All five states implemented and screenshotted for each new screen.
4. Large-font (200%) pass: no clipped or overlapping text.
5. Dark and light theme pass with contrast check.
6. TR/EN string audit: no hardcoded text; `i/İ` casing test.
7. Duplicate-tap test on the primary checkout button.
8. Tablet layout pass (grid/table scrolling, no squeeze).

Record evidence in the PR/commit description; report via `verification-before-completion`.

## Delegation

`expo-native-ui` (native controls, HIG) · `expo-design-system` (tokens, component conventions) ·
`expo-animation` (motion) · `react-native-best-practices` (perf) · `barcode-scanner` (scan UX) ·
`offline-sync-engine` (pending counts) · `turkey-compliance` (what may/may not be shown on a document).

## Red flags

- A checkout button without an in-flight state.
- "Offline" shown as a scary error modal that blocks selling.
- Hardcoded Turkish strings inside components.
- `toFixed(2)` in a component to show money.
- Decorative animation on the checkout path.
- A screen that only implements loading + success.
- Colour-only sync indicator.
