---
name: project-architect
description: Use when adding, moving, renaming or deleting modules, folders, layers or dependencies; when a decision changes module boundaries, tenant scoping, offline behaviour, data ownership or the sync surface; when writing or updating an Architecture Decision Record; or when a request would bypass a repository, domain or infrastructure layer. Covers feature-first Clean Architecture, dependency direction rules, offline-first invariants and multi-tenant boundaries for this POS monorepo.
license: Proprietary
---

# Project Architect

**Core principle:** architecture is a set of *forbidden* dependencies, not a folder diagram. Every
layer may only depend in one direction, and no feature may reach another feature's internals.

## Load order

1. This skill (boundaries) → 2. the domain skill for the area (`pos-engine`, `inventory-engine`,
   `financial-integrity`, `offline-sync-engine`) → 3. the technical skill (`drizzle-sqlite-expert`,
   `supabase`, `expo-router`) → 4. `writing-plans` before implementing.

## Layer model

| Layer | Contains | May depend on |
| --- | --- | --- |
| `ui` | screens, components, hooks, view-models | `domain` only (never `infrastructure`, never SQL) |
| `domain` | entities, value objects, invariants, use cases, repository **interfaces** | nothing else in the app |
| `infrastructure` | Drizzle/sqlite repositories, Supabase adapters, hardware, sync transport | `domain` (+ third-party libs) |
| `app` | composition root: providers, DI wiring, route files | `ui`, `infrastructure` |

**Stable rules (do not break without an ADR):**

- R1. `domain` imports no React, no Expo, no Drizzle, no Supabase, no `fetch`.
- R2. `ui` never imports a concrete repository; it receives use cases or hooks that wrap them.
- R3. Cross-feature access happens through the other feature's **public entry** (`features/<x>/index.ts`),
  never by deep-importing its internals.
- R4. A feature owns its tables/collections; another feature reads them through a use case or an
  event, not a raw query.
- R5. Money, quantities and stock are never computed inside components.
- R6. New third-party runtime dependency → ADR + explicit approval (the stack is fixed by the project owner).

## Feature-first layout (target shape)

```text
apps/mobile/src/
  app/                 route files only (thin, no business logic)
  features/<feature>/{ui,domain,infrastructure}
  shared/{domain,ui,lib}     cross-feature primitives (no feature imports shared→feature)
packages/*             shared contracts, config, design tokens
```

Route files in `app/` delegate to a feature screen; they never contain calculations.
(Scaffolding is **not** part of this phase — treat the layout as the constraint, not as an action.)

## Offline-first invariants

- The device is the source of truth for *completed local operations*; the server is the source of
  truth for *other tenants/devices* and for authorization.
- No screen may block on the network to complete a sale.
- Every write that must reach the server is recorded locally first (outbox) — see `offline-sync-engine`.
- Reads must be served from local storage; remote data is a cache, not a dependency.

## Multi-tenant invariants

- Tenant id is part of every entity key and every query predicate; it is derived from the session,
  never from user-editable input.
- No global/shared cache key may omit the tenant id.

## ADR process

Write an ADR **before** implementation when a change touches: dependency direction, sync protocol,
money representation, tenant model, table ownership, hardware abstraction, or an approved-stack
deviation.

- Path: `docs/architecture/adr/NNNN-kebab-title.md` (next free number).
- Sections: Context · Decision · Consequences · Alternatives rejected · Verification.
- ADRs are immutable once accepted; supersede with a new ADR instead of editing history.
- Status in frontmatter: `proposed` | `accepted` | `superseded by NNNN`.

## Verification (evidence required before claiming done)

1. `grep` the new/changed files for forbidden imports (`ui` → `infrastructure`; `domain` → `drizzle-orm|@supabase|react|expo-`).
2. Confirm no route file contains arithmetic other than layout/formatting.
3. Confirm every new entity carries a tenant id and that each query filters by it.
4. If an ADR was required, confirm it exists and is referenced in the commit message.
5. Run the checks the `verification-before-completion` skill requires.

## Delegation (do not duplicate)

| Need | Use |
| --- | --- |
| Plan a multi-step change | `writing-plans` → `executing-plans` |
| Tests first | `test-driven-development` |
| Root-cause a failure | `systematic-debugging` |
| Expo API details | `expo-overview`, `expo-router`, `expo-module` |
| Supabase/Postgres specifics | `supabase`, `supabase-postgres-best-practices` |
| Sync/outbox semantics | `offline-sync-engine` |
| Tenant isolation controls | `multi-tenant-security` |

## Red flags

- "It's faster to query directly from the screen." → No, it is a boundary violation.
- "We'll add the tenant filter later." → No, that is a data-leak bug.
- "Just one small shared helper" imported across three features → promote it to `shared/` via ADR.
- Refactoring an existing folder shape purely to match this document → forbidden; the document
  constrains new work and requires an ADR to migrate.

## Provisional decisions (Phase 00.2 — not yet ratified)

- Exact package manager workspace names and whether `src/` nested under `apps/mobile` is final.
- Whether boundary enforcement is ESLint-only or adds `dependency-cruiser`.
- Event bus for cross-feature notifications (in-process emitter vs outbox-driven).
