# FAST TRACK LOG

Evidence log for FT-01…FT-10. One section per checkpoint. Commands and actual results only.

## Planning checkpoint (2026-12-15)

**Owner authorization:** fast-track mode approved; phases 00.4–00.8 merged into one compact planning
checkpoint; continuous implementation without per-checkpoint approval.

**Baseline verified**

| Item | Command | Result |
| --- | --- | --- |
| HEAD | `git rev-parse --short HEAD` | `90606d8` |
| Tree | `git status --porcelain` | 0 changes (clean) |
| Branch | `git rev-parse --abbrev-ref HEAD` | `master` |
| Remotes | `git remote` | 0 (no push performed) |
| Skills | directory count | 49 |
| Rules | `.clinerules/*.md` count | 15 |
| Node | `node -v` | v22.20.0 |
| pnpm | `pnpm -v` | 12.5.1 |
| Docker | `docker --version` | 29.8.0 |
| ANDROID_HOME | env | `C:\Users\Ahmet Emirhan\AppData\Local\Android\Sdk` |
| adb | `adb version` | **not on PATH** (binary exists at platform-tools) — to fix in FT-01 |

**Files created**

| File | Purpose |
| --- | --- |
| `docs/PRD.md` | MVP scope, users, business rules, acceptance criteria |
| `docs/ARCHITECTURE.md` | layers, boot sequence, modules, data flow, state split |
| `docs/DATABASE.md` | server + local schema, indices, txn boundaries, derivations |
| `docs/SYNC_PROTOCOL.md` | outbox envelope, RPC contracts, retry, conflicts, recovery |
| `docs/UI_UX.md` | tokens, navigation, checkout flow, states, components |
| `docs/ROADMAP.md` | FT-01…FT-10 with done criteria and risks |
| `docs/TEST_PLAN.md` | layers, 11 mandatory critical tests, gates per checkpoint |

**Files updated**

| File | Change |
| --- | --- |
| `docs/architecture/adr/0002-quantity-precision.md` | 6 dp → **scale 3 accepted** (owner decision), overflow analysis retained |
| `docs/architecture/ADR_INDEX.md` | B-16 ratified; 0002 → accepted; 0001 note updated |
| `.clinerules/15-phase-control.md` | fast-track authorization (cadence only; safeguards intact) |

**Notes**

- No application code, dependencies, containers or cloud resources created in this checkpoint.
- ADR 0001 remains `proposed` for fiscal purposes; internal rounding policy is used for the MVP.
- ADR 0003/0004/0005/0006/0007/0008 remain `proposed` but are the working assumptions recorded in the
  planning docs — deviations require an ADR update, not silent drift.

## FT-01 Foundation (2026-12-15) — PASS

**Commits:** `7d4c7f0` (Expo scaffold + domain core), `d36b1ab` (`chore(supabase): initialize local supabase config`), `d15f914` (`chore(foundation): complete FT-01 verification, supabase ports and android dev build`)

**Verified checks**

| Check | Command | Result |
| --- | --- | --- |
| Skills | `(Get-ChildItem .agents/skills -Directory).Count` | **PASS** — 49 intact |
| Context7 MCP | Antigravity `mcp_config.json` check | Configured in Cline (`MCP_INVENTORY.md`); official-docs fallback active in Antigravity per `AGENTS.md` §7 |
| Docker daemon | `docker info --format '{{.ServerVersion}}'` | **PASS** — `29.8.0` |
| Supabase CLI | `npx supabase --version` | **PASS** — `3.6.0` |
| Supabase local stack | `npx supabase start` + `npx supabase status` | **PASS** (exit 0) — dedicated `5632x` ports (`DB: 127.0.0.1:56322`, `API/REST/Auth/Storage/Functions: 127.0.0.1:56321`, `Studio: 127.0.0.1:56323`, `Mailpit: 127.0.0.1:56324`; keys redacted) |
| Dependency alignment | `react-native-svg` pinned to `15.16.0` + `pnpm install` | **PASS** — single resolved version `15.16.0` across workspace |
| Expo Doctor | `npx expo-doctor` (in `apps/mobile`) | **PASS** — `20/20 checks passed. No issues detected!` |
| Android emulator | `emulator -avd Pixel` + `adb devices` + `getprop sys.boot_completed` | **PASS** — `emulator-5554 device`, `sys.boot_completed = 1` |
| Android dev build & install | `node ../../node_modules/expo/bin/cli run:android --no-bundler` | **PASS** — `BUILD SUCCESSFUL in 4m 29s` (329 actionable tasks); `app-debug.apk` installed on `Pixel` |
| Android live UI smoke | Metro (`expo start --lan --port 8081`) + `am start com.ahmet54.mobile/.MainActivity` + `uiautomator dump` | **PASS** — `PID: 13463`; rendered 5-tab shell (`Panel`, `Ürünler`, `Satış`, `Raporlar`, `Diğer`) and dashboard tiles (`Bugün ciro`, `Brüt kâr`, `Satış adedi`, `Kritik stok`) |
| Typecheck | `pnpm typecheck` | **PASS** (exit 0) |
| Lint | `pnpm lint` | **PASS** (exit 0) |
| Tests | `pnpm test` | **PASS** — 2 suites, 32/32 tests passed (`money.test.ts`, `quantity.test.ts`) |

**Notes**

- Added `apps/mobile/plugins/with-windows-ndk-cxx-shared.js` (registered in `apps/mobile/app.json`) so Windows NDK r27 + CMake 3.22 builds with spaces in `ANDROID_HOME` (`CLANG_~1.EXE` `-lc++_shared`) and deep React Native C++ paths (`CMAKE_OBJECT_PATH_MAX` + `:app` `buildStagingDirectory`) remain reproducible across future `expo prebuild` runs.
- `supabase/config.jsonc` uses ports `56320..56329` so local Supabase runs cleanly alongside existing host containers without port collisions. No secrets or `.env` files committed.

## FT-02 Identity & Local Data (2026-12-15) — PASS

**Verified checks**

| Check | Command | Result |
| --- | --- | --- |
| Local env wiring | `git check-ignore -v apps/mobile/.env.local` | **PASS** — `apps/mobile/.gitignore:34:.env*.local` (`EXPO_PUBLIC_SUPABASE_URL=http://127.0.0.1:56321` + anon key only; `service_role` runtime-rejected) |
| Server migration | `npx supabase migration up` + `npx supabase migration list` | **PASS** — `20261215000001_ft02_identity_and_tenancy.sql` applied on `127.0.0.1:56322` (`profiles`, `organizations`, `organization_members`, `processed_operations`, 4-verb `FORCE ROW LEVEL SECURITY`, atomic `create_organization_with_owner` RPC) |
| Drizzle SQLite generation | `pnpm --filter mobile db:generate` | **PASS** — generated `0000_graceful_bucky.sql` (`organizations`, `organization_members`, `local_session_context`, `sync_outbox` with FK + CHECK + composite indexes) |
| Migration safety & outbox (`T-10`) | `pnpm test` (`migration-and-outbox.test.ts`) | **PASS** — verified `PRAGMA journal_mode = WAL`, `PRAGMA foreign_keys = 1` probe, FK violation rejection, pre-migration backup hook, non-destructive failure gate (recovery UI without data wipe), unique `operation_id`, and `processing → pending` crash recovery |
| Session & offline reopen | `pnpm test` (`session-and-validation.test.ts`) | **PASS** — verified TR Zod schemas, register → create business → cold offline reopen stays signed in with active `organization_id`, unsynced-outbox sign-out guard, and clean tenant purge on sign-out |
| Cross-tenant RLS denial (`T-09`) | `pnpm test` (`supabase-rls-isolation.test.ts`) | **PASS** — live probe against `127.0.0.1:56321` proved Tenant A gets `0` rows / RLS denial on `SELECT`/`INSERT`/`UPDATE`/`DELETE`/count across Tenant B's `organizations`, `organization_members`, `processed_operations`, and `profiles`, plus direct `organizations` insert denial |
| Typecheck | `pnpm typecheck` | **PASS** (exit 0) |
| Lint | `pnpm lint` | **PASS** (exit 0) |
| Full test suite | `pnpm test` | **PASS** — 5 suites, 39/39 tests passed in `30.522 s` |

**Scope & safety notes**

- Startup migration gate in `apps/mobile/src/app/_layout.tsx` blocks route mounting until SQLite migrations + `PRAGMA foreign_key_check` complete; failures render `MigrationRecoveryScreen` without dropping user data.
- Auth tokens are persisted via chunked `expo-secure-store` (`AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY`); `client.ts` rejects any `sb_secret_*` or `service_role` JWT at runtime and maps `127.0.0.1` to `10.0.2.2` on Android emulators.
- Untouched per instructions: `with-windows-ndk-cxx-shared.js`, `supabase/config.jsonc`, `money.ts`, `quantity.ts`, and `.agents/skills/` (49 skills).

## FT-03 Products & Barcode (2026-12-15) — PASS

**Verified checks**

| Check | Command | Result |
| --- | --- | --- |
| Server migration | `npx supabase migration up` + `npx supabase migration list` | **PASS** — `20261215000002_ft03_products_and_categories.sql` applied on `127.0.0.1:56322` (`categories`, `products`, composite `(organization_id, category_id)` FK, partial unique active barcode/SKU indexes, 4-verb `FORCE ROW LEVEL SECURITY`) |
| Drizzle SQLite generation | `pnpm --filter mobile db:generate` | **PASS** — generated incremental `0001_complete_machine_man.sql` (`categories`, `products`, integer kuruş prices, scale-3 `min_stock_milli`, `(organization_id, barcode)` & `(organization_id, name)` indexes; `0000_graceful_bucky.sql` untouched) |
| Barcode & money input | `pnpm test` (`barcode-and-money.test.ts`) | **PASS** — EAN-13/EAN-8/UPC-A/Code 128 canonicalization, GTIN check-digit rejection, 900ms duplicate-scan debounce + processing lock, unknown-barcode routing, integer kuruş parsing/formatting |
| Catalog SQLite & outbox | `pnpm test` (`catalog-repository.test.ts`) | **PASS** — incremental `0000 -> 0001` migration, category/product CRUD, `EXPLAIN QUERY PLAN` index-backed offline barcode lookup, archive/unarchive, and atomic `sync_outbox` enqueueing (`category.upsert`, `product.upsert`, `product.archive`) |
| Catalog RLS isolation | `pnpm test` (`catalog-rls-isolation.test.ts`) | **PASS** — live probe against `127.0.0.1:56321` proved Tenant A cannot `SELECT`/`INSERT`/`UPDATE`/`DELETE` Tenant B's categories/products or reference Tenant B's `category_id` |
| Typecheck | `pnpm typecheck` | **PASS** (exit 0) |
| Lint | `pnpm lint` | **PASS** (exit 0) |
| Full test suite | `pnpm test` | **PASS** — 8 suites, 46/46 tests passed in `22.333 s` |

**Scope & safety notes**

- Camera barcode scanning (`BarcodeScannerView`) uses `expo-camera` (`ean13`, `ean8`, `upc_a`, `upc_e`, `code128`), `AppState` permission re-check, graceful denied-permission fallback, manual barcode entry, and unknown-barcode redirect to **Yeni Ürün Ekle**.
- Clean Architecture boundaries enforced by ESLint (`CatalogProvider` wired in `apps/mobile/src/app/_layout.tsx`).
- Untouched per instructions: `with-windows-ndk-cxx-shared.js`, `supabase/config.jsonc`, `20261215000001_ft02_identity_and_tenancy.sql`, `0000_graceful_bucky.sql`, `money.ts`, `quantity.ts`, and `.agents/skills/` (49 skills).
