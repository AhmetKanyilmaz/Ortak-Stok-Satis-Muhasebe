# ROADMAP — Fast Track to Android MVP

**Status:** owner-approved 2026-12-15. Supersedes phases 00.4–00.8 (merged into one planning checkpoint).
**Target:** installable Android MVP in 7–10 intensive development days. A planning target, not a
completion claim.

## 0. Mode change

| Before | Now |
| --- | --- |
| Phase-by-phase with approval gates after each | Continuous implementation checkpoints (FT-01…FT-10) |
| Approval needed to start the next phase | Approval needed only for: destructive ops, major architectural deviation, paid service, missing credentials, production deployment, unresolved critical security/financial issue, hard blocker |

All safety rules remain in force: no data-destructive recovery, no remote push, no secrets in the
client, no fabricated test results, evidence-based reporting per checkpoint.

## 1. Checkpoints

| ID | Scope | Done when |
| --- | --- | --- |
| **FT-01 Foundation** | env verify/fix, version pinning, Expo scaffold, TS strict, navigation + theme, lint + jest, Supabase local up, initial migrations, Android dev build | `pnpm typecheck` + `pnpm lint` + `pnpm test` pass; dev build runs on emulator/device |
| **FT-02 Identity & local data** | auth, business creation, tenant isolation, RLS, SQLite + Drizzle, migrations, SecureStore session, outbox foundation | register → create business → reopen app stays signed in; cross-tenant probe returns 0 rows |
| **FT-03 Products & barcode** | product CRUD/archive, categories, search, camera scanner, barcode normalization, unknown-barcode flow | scan known/unknown codes; duplicate scan adds one line; index-backed lookup verified |
| **FT-04 Inventory & POS** | movement ledger, balances, avg cost, cart, checkout, payment recording, sales history, returns, atomic offline sale | offline sale completes; ledger reconciles; duplicate submit = one sale; return nets correctly |
| **FT-05 Suppliers** | supplier cards, PO, receiving, price history, debts, payments, reorder suggestion | receive goods → stock rises + avg cost updates + payable recorded |
| **FT-06 Sync** | RPC push/pull, idempotency, retry, crash recovery, conflicts, indicators | duplicate push = 1 row; kill mid-flush resumes; 4xx → dead + alert |
| **FT-07 Finance & reports** | revenue, gross profit, expenses, cash movements, receivables/payables, dashboard, reports | report totals equal integer sums of stored documents |
| **FT-08 AI assistant** | gateway, analytics tools, chat UI, validation, tenant isolation, live-call verification if credentials exist | assistant answers from SQL aggregates; no tenant leakage; adversarial doc cannot trigger a write |
| **FT-09 Quality & polish** | a11y, states, offline indicators, financial/security/migration/e2e tests, real device pass | mandatory test list green; device smoke executed |
| **FT-10 Android MVP** | production config, APK, install verification, smoke, known limitations, pilot notes | APK installs and completes the smoke flow on a real device |

## 2. Sequencing rules

- Local DB + transaction boundaries are built in FT-02/**before** the POS engine (never "offline later").
- Money/quantity primitives land in FT-01 and are used by every later checkpoint.
- Sync (FT-06) comes after POS but its *outbox foundation* exists from FT-02.
- AI (FT-08) is last because it consumes the analytics built in FT-07.
- UI polish is continuous but final accessibility/state audit happens in FT-09.

## 3. Definition of done per checkpoint

Every checkpoint ends with: typecheck · lint · tests · security spot-check · DB integrity check where
relevant · `git diff` review · local commit · short evidence report appended to
`docs/development/FAST_TRACK_LOG.md`. No remote push.

## 4. Risk register

| Risk | Mitigation |
| --- | --- |
| Expo SDK / package incompatibility | verify via Context7 + `npx expo install`; pin versions |
| Android dev build not running on this machine | FT-01 includes an explicit emulator/device smoke step |
| Supabase local stack heavy on laptop | start only when needed; stop after use |
| Sync bugs eating sales | outbox tests before POS wiring; idempotency from day one |
| Supplier scope creeping | MVP supplier set is fixed in PRD §3.6 |
| AI blocked by missing credentials | test adapter now, real call only when credentials exist (never claimed otherwise) |
| Time pressure causing skipped tests | mandatory test list in TEST_PLAN is non-negotiable |

## 5. Explicitly deferred

iOS · subscriptions/billing · multi-branch UI · advanced employee management · Bluetooth printers ·
invoice OCR · e-Fatura/e-Arşiv · real payment processing · e-commerce · web admin · forecasting.
