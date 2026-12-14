# 02 — Architecture

## Style
Feature-first **Clean Architecture** inside a **modular monolith**. One deployable app, hard internal
boundaries. No microservices, no premature package extraction.

## Layers and dependency direction
```text
ui  ->  domain  <-  infrastructure
        ^
        |
       app (composition root)
```
- `ui`: screens, components, hooks, view models. May import `domain` only.
- `domain`: entities, value objects, invariants, use cases, repository **interfaces**.
  Imports no React, Expo, Drizzle, Supabase or `fetch`.
- `infrastructure`: Drizzle/SQLite repositories, Supabase adapters, hardware, sync transport.
- `app`: providers, DI wiring, route files. Routes are thin and delegate to feature screens.

## Feature-first boundaries
- `features/<feature>/{ui,domain,infrastructure}` + a public entry (`index.ts`).
- No deep imports into another feature; use its public entry.
- A feature owns its tables; others read through a use case or an event.
- `shared/` holds cross-feature primitives and must never import a feature.

## Offline-first (architectural consequence)
- The local database is the app's primary store for completed operations.
- Every server-bound write is enqueued in the outbox inside the same local transaction.
- UI must never be blocked by the network to complete a sale.
- Remote data is a cache; absence of remote data is not absence of truth.

## Multi-tenant (architectural consequence)
- `tenant_id` is part of every tenant-owned key and query predicate.
- Tenant identity comes from the verified session, never from input.
- No global cache key may omit the tenant id.

## Repository pattern
- Repositories are **interfaces in domain**, implementations in infrastructure.
- UI receives use cases or hooks; never a concrete repository, never raw SQL.
- Repositories return domain types, not ORM rows.

## Infrastructure abstractions
- Hardware (printer, scanner, scale) behind domain ports; vendor SDKs never leak inward.
- Sync transport behind a port; swapping RPC/HTTP must not touch domain code.
- AI provider behind a gateway port (`ai-integration`).

## Forbidden without an ADR
- Dependency-direction violations; feature↔feature deep imports.
- New state management, ORM, navigation or styling library.
- Changing the money/quantity representation.
- Changing the sync protocol or conflict policy.
- Introducing a background worker/service architecture.

## Not decided in this phase
Unresolved items (rounding level, sync transport details, migration runtime, valuation method,
boundary-enforcement tooling, plan tiers) remain **proposed** until ratified in their ADRs.
Do not treat a proposal as settled architecture.
