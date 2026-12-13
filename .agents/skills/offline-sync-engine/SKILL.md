---
name: offline-sync-engine
description: Use when designing, implementing or debugging anything that moves local data to the server or back — outbox/sync queues, retry and backoff, idempotency keys, sync checkpoints and cursors, conflict detection or resolution, tombstones and deletes, duplicate prevention, crash recovery mid-sync, clock skew, multi-device concurrency, or offline authentication/session behaviour. Triggers on "sync failed", "duplicate sale on server", "data disappeared after reinstall", "two devices disagree", "record stuck in queue".
license: Proprietary
---

# Offline Sync Engine

**Core principle:** local commit is the only upsert that may never fail; everything after it is
retriable, idempotent and observable. **A completed sale is never silently discarded.**

## Non-negotiable invariants

- **I1 — Local-first commit.** A sale is durable when the local transaction commits. Sync is a
  background consequence, never a precondition.
- **I2 — Outbox is the only egress.** No feature code calls the network directly; it enqueues an
  outbox row inside the same local transaction as the state change.
- **I3 — Idempotency.** Every outbox row carries a client-generated idempotency key (UUID v7 or
  ULID) that the server enforces with a unique constraint. Retries reuse the *same* key.
- **I4 — Never drop.** Outbox rows are only removed after an acknowledged server response. Manual
  discard requires an explicit, logged user action.
- **I5 — No last-write-wins for financial or inventory records.** Conflicts on those entities are
  resolved by the rules below, never by timestamp comparison.
- **I6 — Append-only facts.** Sales, payments, stock movements and reversals are immutable events;
  corrections are new reversing records.
- **I7 — Recovery is automatic.** After a crash, kill or OS eviction, the queue resumes from the
  last committed state without user action.

## Outbox shape (conceptual — schema belongs to Phase 01)

Required fields: `id`, `idempotency_key` (unique), `entity_type`, `entity_id`, `operation`,
`payload`, `tenant_id`, `device_id`, `created_at` (device clock), `attempt_count`, `next_attempt_at`,
`last_error`, `state` (`pending|in_flight|failed|dead`).

`state` transitions are one-way except `in_flight → pending` on startup recovery (crash safety).

## Ordering rules

1. Rows for the same aggregate are delivered **in creation order**; never parallelise one aggregate.
2. Independent aggregates may be delivered concurrently, but only after any referenced header row
   (e.g. a sale before its lines) when a dependency exists.
3. A failing row blocks its aggregate, not the whole queue (head-of-line blocking is a bug).

## Retry and backoff

- Classify failures: `retryable` (network, 5xx, timeout, 429) vs `terminal` (4xx validation,
  authorization, schema violation).
- Exponential backoff with jitter; cap the delay; reset `attempt_count` on success.
- Terminal failures move to `dead` and **must** raise a visible in-app, per-tenant alert.
- Never retry a terminal failure blindly; it is a bug report, not a network hiccup.

## Checkpoints and incremental pull

- Pull uses a monotonically increasing server cursor (`updated_at` + tiebreaker, or a sequence),
  persisted per tenant + entity type.
- A pull that returns a full page must be resumable; a crash mid-page must not skip records.
- Deletes arrive as **tombstones** (soft-delete markers), never as silent absence of a row.
- A local row absent from the server payload is *not* evidence of deletion.

## Conflict handling

| Entity | Resolution |
| --- | --- |
| Sale / payment / stock movement (facts) | Never overwrite. Server keeps both facts; duplicates rejected by idempotency key. |
| Product catalog / price | Server wins for shared catalog fields; the local price snapshot stays on historical lines. |
| Stock balance | Never upload a balance — upload **movements** and let the server re-derive balances. |
| Cart / draft / suspended cart | Device-local only until completed; drafts are non-financial. |
| Settings | Explicit per-field merge policy, documented in an ADR. |

## Clock skew

- Treat device clocks as untrusted. Ordering is decided by a local monotonic sequence per device,
  not by wall-clock comparison across devices.
- Store both `device_time` and a server-received time; use server time for reporting, device
  sequence for causality.
- A device clock jumping backwards must not resurrect old timestamps as "newer".
- An offline session must not be extendable by changing the device clock.

## Multi-device concurrency

- Stock may go negative on a device that could not see another device's sale — see the
  `inventory-engine` negative-stock policy; the *ledger* must still reconcile.
- Duplicate submission protection has two layers: UI debounce (per screen) **and** idempotency key
  (per operation). The second layer is the real one.

## Offline authentication boundary

- The app must keep working for the signed-in user while offline, within the allowed grace window.
- Authorization decisions that require the server (entitlements, role changes, cross-tenant access)
  fail **closed** when offline — see `multi-tenant-security` and `saas-entitlements`.
- Cached tokens must be stored in secure storage, never in plain SQLite or AsyncStorage.

## Verification

1. Kill the app mid-flush; on restart the queue resumes and no row is lost or duplicated.
2. Replay the same payload twice; the server accepts one (idempotency key proven).
3. Disable the network during checkout; the sale completes locally and syncs later.
4. Force a terminal 4xx; the row lands in `dead` and the user sees an alert.
5. Simulate a 3-hour clock jump; no record is reordered or duplicated.
6. Two devices sell the last unit; both sales survive as facts and the ledger reconciles.

Use `mobile-quality-assurance` for the corresponding test scenarios and
`verification-before-completion` before claiming the work is done.

## Delegation

`drizzle-sqlite-expert` (local transaction, indices) · `financial-integrity` (money in payloads) ·
`multi-tenant-security` (tenant scoping of sync) · `supabase` (server-side RPC/RLS) ·
`systematic-debugging` (field misbehaviour).

## Red flags

- Uploading a computed stock *balance* instead of movements.
- "Server wins by updated_at" applied to sales or movements.
- Deleting an outbox row because "it kept failing".
- Retrying a 400 forever.
- Using `Date.now()` from two devices to decide which record is newer.

## Provisional decisions (Phase 00.2 — not yet ratified)

- Transport: direct Supabase tables/RPC vs a dedicated sync endpoint (ADR required).
- Cursor strategy: `updated_at` + id tiebreaker vs a server sequence column.
- Whether the outbox lives in its own table or as a `sync_state` column family.

