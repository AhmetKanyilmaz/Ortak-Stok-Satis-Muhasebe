# ADR 0003 — Sync transport: Supabase RPC + transactional outbox

| Field | Value |
| --- | --- |
| **ADR ID** | 0003 |
| **Status** | `proposed` |
| **Date proposed** | 2026-12-13 |
| **Date decided** | `pending` |
| **Deciders** | project owner (pending) |
| **Related** | `.clinerules/06-offline-sync.md`, skills `offline-sync-engine`, `supabase`, `multi-tenant-security` |
| **Phase** | 00.3 |

## Context

Every device must reliably deliver locally-committed sales and stock movements to the server exactly
once, survive offline periods, and pull changes made by other devices. The candidate surfaces are:
direct table writes via the Supabase client (with RLS), Postgres functions (RPC) invoked through
Supabase, or a purpose-built HTTP sync endpoint. The choice shapes the security surface, the
versioning story, and how much business logic lives server-side. Sync correctness is the single
highest-risk area of the product.

## Decision

We will deliver outbox payloads through **Supabase RPC (Postgres functions)** invoked by the client,
with a **transactional outbox** on the device as the only egress.

Scope: push of sales, payments, stock movements and catalog mutations; pull of catalog, tenant
settings and other devices' facts via cursor-based reads.
Not covered: file/blob upload (receipt images) and realtime subscriptions — separate decisions.

- Each RPC is an **idempotent, atomic** operation keyed by the client idempotency key.
- The RPC performs authorization and tenant checks server-side; the client never writes tables directly
  for sync.
- RPCs are versioned (`sync_*_v1`) so the device can negotiate during rollout.
- Pulls use a monotonic cursor per tenant+entity type; tombstones carry deletions.

**`proposed`** — not ratified. Must be validated against Supabase RPC limits and our payload sizes
before Phase 00.5/00.6.

## Alternatives

| Alternative | Assessment |
| --- | --- |
| Direct table writes via supabase-js (RLS only) | Simplest, but pushes merge/conflict logic into many client paths, exposes raw schema, and makes multi-row atomic idempotency awkward. |
| Dedicated HTTP sync endpoint (Edge Function or external service) | Best control and observability; adds a deployable surface + auth duplication. Reasonable fallback if RPC limits bite. |
| Supabase Realtime for both directions | Not durable; wrong tool for exactly-once financial delivery. |
| Third-party sync engine (e.g. PowerSync/Replicache) | Powerful, but introduces a major unapproved technology and new vendor coupling. Requires its own ADR + owner approval. |

## Trade-offs

- **Gains:** atomic multi-entity push (sale + lines + payments + movements + outbox ack) in one round
  trip; business logic enforced server-side; schema stays private; RLS remains the last line.
- **Costs:** Postgres functions are harder to unit-test than app code; RPC becomes a versioned public
  API we must maintain; debugging crosses a language boundary.
- **Reversibility:** moderate — RPCs can be re-implemented as an HTTP endpoint behind the same client
  port if we keep the transport behind an interface (required by `02-architecture.md`).
- **Risks:** (a) RPC timeout/payload limits for large offline batches; (b) function-side bugs are
  harder to hotfix than app code; (c) plan/runner limits on the hosted tier.

## Security implications

- Only the anon key ships; every RPC validates `auth.uid()` membership and `tenant_id`.
- Direct table write access for sync is **removed**: RLS still protects reads/other paths, but the
  write surface is the RPC allow-list.
- Service-role credentials stay server-side only (never in the client).
- Every RPC must be reviewed for tenant leakage; cross-tenant probes are mandatory.

## Operational implications

- Function migrations are part of the database migration flow (`supabase db diff` → migration file).
- Observability: per-RPC latency, error codes, dead-letter counts per tenant.
- Rollout: RPC versioning lets an older app build keep syncing during staged releases.
- Local dev needs the full Supabase stack running (Docker) to test sync realistically.

## Verification strategy

1. Idempotency: replay the same payload twice → exactly one server record (unique key proven).
2. Atomicity: a payload with one invalid line fails entirely; no partial insert.
3. Batching limits: a large offline batch (e.g. 50 sales) succeeds or is chunked per documented policy.
4. Cross-tenant: RPC called by tenant A with tenant B ids → rejected, nothing written.
5. Version negotiation: an older client version still syncs against a newer backend.
6. Crash mid-push: device retries with the same idempotency key; no duplicate.
7. Pull cursor: page interruption resumes without skipping records; tombstones applied.

## Approval status

- Proposed by: agent, 2026-12-13.
- Reviewed by: **NOT REVIEWED**.
- `accepted` requires: payload-size/timeout measurements, the RPC interface sketch, and owner approval.

## Open questions

- Maximum realistic offline batch size per device (drives chunking strategy).
- Where does conflict surfacing live — RPC return payload or a separate reconciliation query?
- Do we need an HTTP endpoint anyway for non-Supabase clients (future web admin)?
- Hosted tier limits and their effect on sync cadence.
