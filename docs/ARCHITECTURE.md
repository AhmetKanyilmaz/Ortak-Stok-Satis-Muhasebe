# ARCHITECTURE

**Status:** Fast-track MVP. Implements rules `02-architecture.md`; decisions in `docs/architecture/adr/`.

## 1. Shape

Modular monolith, feature-first Clean Architecture, offline-first, multi-tenant.

```text
apps/mobile/
  app/                          expo-router routes (thin, delegate to features)
  src/
    features/<feature>/
      ui/                       screens, components, hooks
      domain/                   entities, value objects, use cases, repo interfaces
      infrastructure/           drizzle repos, supabase adapters, hardware
      index.ts                  public entry
    shared/
      domain/                   money, quantity, result, ids, errors
      ui/                       design-system components, tokens
      lib/                      zod schemas, i18n, utils
    app/                        providers, DI wiring, boot sequence
packages/                       (later) shared contracts, design tokens
supabase/
  migrations/                   server schema
  functions/                    edge functions (AI gateway proxy, sync helpers)
```

Dependency direction: `ui → domain`, `infrastructure → domain`, `app` wires everything.
`domain` imports no React/Expo/Drizzle/Supabase/fetch.

## 2. Boot sequence (must be exact)

```text
1. open SQLite, PRAGMA foreign_keys=ON, journal mode
2. detect migration state → backup file if pending
3. apply pending migrations (transactional where possible)
4. verify: foreign_key_check
5. restore session from SecureStore → hydrate tenant
6. mount router; start outbox worker; start catalog refresh (non-blocking)
```

Failure at 2–4 → recovery screen (retry / restore backup / diagnostics). Never wipe data.

## 3. Core modules (domain)

| Module | Responsibility |
| --- | --- |
| `shared/domain/money` | minor units, currency, +−, multiply by rate, rounding helper, bounds |
| `shared/domain/quantity` | scale-3 integers, conversion, multiply → money via BigInt |
| `shared/domain/result` | `Result<T, E>` typed outcomes; no exceptions for expected failures |
| `shared/domain/errors` | discriminated error union (`ValidationError`, `OverflowError`, `ConflictError`, …) |
| `features/sales/domain` | cart, sale builder, discount order, payment allocation, returns |
| `features/inventory/domain` | movement ledger, balance derivation, valuation |
| `features/catalog/domain` | product, barcode normalization, category |
| `features/suppliers/domain` | supplier, purchase order, receiving, debt |
| `features/finance/domain` | cash movements, receivable/payable, reports |
| `features/sync/domain` | outbox entity, retry policy, conflict classification |
| `features/ai/domain` | `AiGateway` port, analytics tool contracts |

## 4. Data flow (write)

```text
UI action → use case → domain validation → repository (inside txn)
                                        └→ outbox enqueue (same txn)
                                        └→ commit
then: outbox worker → Supabase RPC → ack → delete row
```

No network in the transaction. No UI awaiting the network.

## 5. State management split

| Concern | Owner |
| --- | --- |
| Persisted business data | SQLite via repositories (**never** Zustand) |
| Session, tenant, UI flags | Zustand (+ SecureStore for tokens) |
| Server reads (catalog refresh, reports cache) | TanStack Query, tenant-scoped keys |
| Writes | Use cases → local DB → outbox. TanStack Query mutations never write directly. |

## 6. Server side

- Postgres with RLS on every tenant table; anon key only in the client.
- Sync via **Supabase RPC** (ADR 0003): idempotent, atomic, tenant-checked, versioned names.
- Edge Function for the AI gateway proxy: holds provider secrets, enforces tenant + quota, calls the
  provider, validates structured output.
- No service-role key in the app bundle, ever.

## 7. Boundary enforcement

ESLint `no-restricted-imports` for coarse edges; `dependency-cruiser` for the graph (ADR 0006).
Violation = build failure. `app/` is exempt as the composition root.

## 8. Known deviations / simplifications for MVP

- Single default location per tenant (multi-location UI deferred; schema keeps `location_id`).
- AI analytics tools are a fixed allow-list, not a query builder.
- No background task runner; the outbox runs only while the app is alive (documented limitation).

## 9. What must not happen

Domain importing React/Drizzle/Supabase · UI querying SQL · components computing money · network call
inside a transaction · tenant filter only in UI · service-role key in client · editing committed rows.
