# 10 — UI/UX

## Priorities (in order)
1. Never lose or hide a completed sale. 2. Minimum taps: scan → cart → pay. 3. Honest sync state.
4. Actionable errors in the operator's language. 5. Visual polish last.

## Mobile-first design
- Design for phone first, then tablet; no desktop-first shrinking.
- Primary actions in the thumb-reachable bottom third; destructive actions never adjacent.

## Design tokens
- Colour, spacing, radius, type scale come from one token source (semantic names, not `blue500`).
- **No hardcoded hex or magic numbers in components.** Visual identity is finalized in the dedicated
  design phase (00.7) — do not invent a brand palette now.

## Accessible typography
- Body ≥ 16 sp; respect OS font scaling; verify at 200%.
- Contrast ≥ 4.5:1 for body text; never colour-only signalling.

## Touch targets
- Minimum 44×44 pt (iOS) / 48×48 dp (Android); primary checkout controls larger.
- Spacing between adjacent targets ≥ 8 dp.

## One-handed checkout
- Cart, quantity and pay reachable without two-handed grip.
- Numeric keypad for quantity/price; no free-text where digits are expected.

## Themes
- Light and dark via semantic tokens; test both; no theme-specific hardcoded colours.
- Respect the OS setting; no flicker on launch.

## States (all five, every list and form)
`loading` · `empty (with next action)` · `error (retryable, with cause)` · `offline` · `syncing/pending`.
A screen with only the happy path is incomplete.

## Offline indicators
- Persistent, unobtrusive: `online & synced` / `pending N` / `offline` / `sync error`.
- Pending counts are real (outbox-backed); tapping opens a detail view with failed items.
- Offline is a normal state, not a blocking error modal.

## Localization (TR default, EN supported)
- Zero hardcoded user-facing strings; all text from the i18n catalog.
- Turkish casing (`i/İ`, `ı/I`), separators (`1.234,56`), currency placement, plurals handled explicitly.
- Layouts tolerate ~30% string growth; locale-aware date/number formatting at the UI edge only.

## Tablet compatibility
- Grids/tables scroll rather than squeeze; landscape supported for cashier stations.
- Touch targets do not shrink; fonts do not overflow.

## Never
- Block the checkout with a network spinner.
- Use colour alone for sync or error state.
- Finalize the visual identity before Phase 00.7.
