# 04 — React Native Standards

## Expo compatibility
- Stay inside the Expo SDK's supported package set; install with `npx expo install` so versions match
  the SDK.
- Any package requiring native code must work in an **Expo Development Build** (not Expo Go).
- Verify APIs against current docs (Context7) before use; report the version you verified against.

## Component boundaries
- Screens compose; components render; hooks orchestrate; use cases decide.
- No SQL, no money math, no network calls inside components.
- Presentational components are pure and receive already-computed values.
- Keep route files thin — they delegate to a feature screen.

## Expo Router conventions
- File-based routes in `app/`; route groups for areas; dynamic routes for entities.
- No co-located business logic in `app/`.
- Typed navigation params; validate params at the boundary (Zod) — they arrive from outside.
- Deep links are untrusted input.

## Zustand responsibilities
- UI/session state and ephemeral client state only.
- **Never** the source of truth for persisted business data (that is the local DB).
- No async business logic in stores; call use cases.
- Store slices stay small and serializable.

## TanStack Query responsibilities
- **Reads** from the server/cache: product catalog refresh, reporting, session/entitlement refresh.
- **Writes** never bypass the outbox (`06-offline-sync.md`).
- Explicit staleness policies; no default "always refetch" on the checkout path.
- Query keys include the tenant id.

## Local database responsibilities
- Expo SQLite + Drizzle is the durable store for sales, movements, outbox, catalog cache.
- All access through repositories; no component-level queries.
- Migrations run at startup before feature code (`drizzle-sqlite-expert`).

## Native module evaluation
- Before adding one: does the Expo SDK already cover it? Does a maintained module exist?
- Document the evaluation; a custom module is the last resort (`expo-module`).
- Native modules must not break the dev-client build on either platform.

## Rendering performance
- FlashList for long lists; memoize intentional, not reflexive.
- No heavy work on the JS thread during checkout; no layout thrash in scan feedback.
- Measure before optimizing (`react-native-best-practices`).

## Accessibility
- Accessible labels for icon-only controls; logical focus order; respects font scaling.
- Minimum touch targets 44×44 pt / 48×48 dp.

## Platform-specific behaviour
- Explicit `Platform.select` where behaviour differs; document why.
- Never assume iOS Bluetooth/USB capabilities exist (`native-hardware-integration`).
- Re-check permissions on app resume on Android.

## Development Build requirements
- Camera, printing, notifications and any custom native code require a Development Build.
- EAS Build profiles are the distribution path for internal builds.
