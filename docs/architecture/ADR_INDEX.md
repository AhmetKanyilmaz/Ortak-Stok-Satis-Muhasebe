# ADR_INDEX

All architecture decisions for this project. **Only the owner can move an ADR to `accepted`.**
Agents may propose; they may never self-approve.

Status legend: `proposed` (recorded, not ratified) · `accepted` (binding) · `rejected` ·
`superseded by NNNN`.

## 1. Ratified decisions (baseline, approved by project owner)

These are already approved as part of the project's technology baseline (Phase 00.1/00.2
acceptance) and are recorded here for traceability. They are binding; changing any of them requires a
new ADR with explicit owner approval.

| ID | Decision | Status | Source |
| --- | --- | --- | --- |
| B-01 | React Native + Expo Development Builds as the mobile stack | `accepted` | Owner-approved stack baseline |
| B-02 | TypeScript strict mode across the repo | `accepted` | Owner-approved stack baseline |
| B-03 | Expo Router for navigation | `accepted` | Owner-approved stack baseline |
| B-04 | Zustand (client state) + TanStack Query (server reads) | `accepted` | Owner-approved stack baseline |
| B-05 | NativeWind for styling | `accepted` | Owner-approved stack baseline |
| B-06 | Expo SQLite + Drizzle ORM for device persistence | `accepted` | Owner-approved stack baseline |
| B-07 | Supabase (Auth + PostgreSQL) as the backend platform | `accepted` | Owner-approved stack baseline |
| B-08 | pnpm + Turborepo monorepo tooling | `accepted` | Owner-approved stack baseline |
| B-09 | Jest + React Native Testing Library + Maestro for tests | `accepted` | Owner-approved stack baseline |
| B-10 | Docker for local backend only; Supabase CLI for the local stack | `accepted` | Owner-approved stack baseline |
| B-11 | GitHub Actions for CI, EAS Build for distribution | `accepted` | Owner-approved stack baseline |
| B-12 | Offline-first with a transactional outbox as the sync foundation | `accepted` | Owner-approved architecture principle |
| B-13 | Multi-tenant isolation enforced by RLS + server authorization | `accepted` | Owner-approved architecture principle |
| B-14 | Money as integer minor units; fixed-point quantities | `accepted` | Owner-approved architecture principle |
| B-15 | Flutter and Dart are excluded | `accepted` | Owner-approved constraint |
| B-16 | Quantity precision: **fixed-point integers at scale 3**, BigInt intermediates, typed overflow errors | `accepted` | Owner decision 2026-12-15 (ADR 0002) |

## 2. Proposed decisions (recorded in Phase 00.3 — NOT ratified)

Each of these has an ADR file with context, alternatives, trade-offs, risks and a verification
strategy. They remain `proposed` until the owner approves them.

| ID | Decision (short) | File | Risk if chosen as-is | Status |
| --- | --- | --- | --- | --- |
| 0001 | Line-level rounding + document-level reconciliation (pending fiscal verification) | `adr/0001-financial-rounding-strategy.md` | Internal policy approved for MVP; fiscal compliance still unverified | `proposed` |
| 0002 | ~~Fixed-point quantities, up to 6 decimal places~~ → **superseded: scale 3 accepted (B-16)** | `adr/0002-quantity-precision.md` | Overflow analysis completed 2026-12-15; scale 3 envelope ≈9B TL/line | `accepted` |
| 0003 | Sync transport: Supabase RPC + transactional outbox | `adr/0003-sync-transport.md` | RPC surface becomes a versioned API; large payload limits | `proposed` |
| 0004 | Controlled startup migration before app initialization | `adr/0004-sqlite-migration-runtime.md` | Startup latency and failure-mode UX on device | `proposed` |
| 0005 | Inventory valuation: moving weighted average (FIFO later) | `adr/0005-inventory-valuation.md` | Retroactive cost correction complexity | `proposed` |
| 0006 | Boundary enforcement: ESLint + dependency-cruiser | `adr/0006-architecture-boundary-enforcement.md` | Toolchain overhead; keep rules minimal | `proposed` |
| 0007 | Provider-independent AI Gateway; no provider approved yet | `adr/0007-ai-gateway.md` | Abstraction cost with no provider; data-privacy approvals pending | `proposed` |
| 0008 | Subscription plans/limits deferred to the PRD phase | `adr/0008-entitlement-plan-deferral.md` | Blocks billing work (intended) | `proposed` |

## 3. Deferred / not yet written

Recorded so they are not forgotten (no ADR file yet, not decided):

- Server-side test database: Supabase local stack vs standalone pinned Postgres image.
- Outbox storage shape (dedicated table vs column family) and cursor strategy (`updated_at`+id vs sequence).
- Boundary-enforcement rule set details (which edges are forbidden first).
- Device-level local DB backup strategy (file copy vs logical export).
- Report/document numbering scheme per tenant.
- Notification/Sentry data-scrubbing policy.

## 4. Conventions

- New ADR: copy `ADR_TEMPLATE.md` → `adr/NNNN-kebab-title.md`; take the next free number.
- Add the row to §2 (or §1 only with owner approval) in the same commit.
- Never renumber or delete an ADR; supersede it.
- An `accepted` ADR that conflicts with an existing rule file must trigger a rule update, not a silent divergence.
