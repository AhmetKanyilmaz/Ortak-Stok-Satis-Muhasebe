# UI_UX

**Status:** Fast-track MVP. Implements `10-ui-ux.md` + skill `mobile-ui-ux`.

## 1. Design principles

1. Nothing hides a completed sale.
2. Scan → cart → pay with the fewest taps.
3. Sync state is always honest and never blocks selling.
4. Errors are actionable, in Turkish.
5. Polish comes last; consistency comes first.

## 2. Design tokens (semantic only)

`surface`, `surface-raised`, `border`, `text`, `text-muted`, `primary`, `primary-contrast`, `danger`,
`warning`, `success`, `info`. Spacing scale 4/8/12/16/24/32. Radius 8/12/16. Type scale
`display/heading/body/label/caption`. **No hex literals in components.** Light + dark from the same
tokens; follow the OS setting.

Brand identity is not finalized — use a neutral palette until the design phase.

## 3. Navigation

Bottom tabs: **Dashboard · Products/Stock · [Quick Sale] · Reports · More**.
The centre action is a raised primary button that opens the scanner/checkout flow immediately.

Screens: login, register, business-setup, dashboard, products, product-form, scanner, stock-movements,
stock-count, checkout, sale-success, sales-history, sale-detail, return, suppliers, supplier-detail,
purchase-order, receiving, customers, receivables, finance, ai-assistant, settings, sync-detail.

## 4. Checkout flow (the critical path)

```text
[Quick Sale] → Scanner opens (camera) → scan → line added + haptic
            → cart sheet (qty stepper, line total)
            → [Ödeme] → payment sheet (Nakit / Kart / Veresiye, split)
            → [Satışı Tamamla] (in-flight state, disabled while committing)
            → success screen (change shown) → auto-return to scanner
```

Constraints: scanner never waits for network · "Satışı Tamamla" never double-fires · change is
computed and shown, never negative · unknown barcode offers search / quick-create / ignore.

## 5. States (mandatory for every list and form)

`loading` (skeleton) · `empty` (+ next action) · `error` (cause + retry) · `offline` · `syncing/pending`.
A screen with only the happy path is not done.

## 6. Sync indicator

Persistent chip in the header area: `Senkron` / `Bekleyen N` / `Çevrimdışı` / `Senkron hatası`.
Tapping opens sync-detail with per-item errors. Colour + icon + text (never colour alone).

## 7. Accessibility & sizing

Touch targets ≥ 44×44 pt / 48×48 dp, primary CTA larger. Body ≥ 16 sp, verified at 200% font scale.
Contrast ≥ 4.5:1. Screen-reader labels on icon buttons. Focus order follows visual order.

## 8. Localization

TR default, EN prepared. All strings in the i18n catalog. Turkish casing rules (`i/İ`, `ı/I`), number
format `1.234,56`, currency `₺` placement per locale. No string concatenation for sentences.

## 9. Component inventory (MVP)

`Screen`, `AppBar`, `Button` (primary/secondary/ghost/danger), `IconButton`, `TextField`, `NumberPad`,
`MoneyText`, `QuantityStepper`, `Card`, `ListRow`, `Badge`, `Chip`, `EmptyState`, `ErrorState`,
`Skeleton`, `Sheet`, `ConfirmDialog`, `SyncChip`, `TabBar`, `ProductTile`, `CartLine`, `StatTile`,
`SimpleBarChart`, `SimpleLineChart`.

Evaluate **React Native Reusables** for primitives; if it conflicts with NativeWind tokens, build the
small set above instead. No component library that bypasses the token system.

## 10. Screen-level acceptance

Each screen must demonstrate: all five states, correct TR copy, working at 200% font, dark + light,
and no layout overflow on a 360 dp-wide phone.

## 11. Not in MVP

Decorative animation, custom illustrations, onboarding carousel, tablet-specific layout
(tablet must simply not break), receipt preview design.
