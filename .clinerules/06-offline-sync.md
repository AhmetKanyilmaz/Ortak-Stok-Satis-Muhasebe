# 06 — Offline Sync

## Local-first transaction processing
- A sale is durable when the **local transaction commits**. Sync is a consequence, never a precondition.
- No checkout path may await the network.
- If the outbox insert fails, the whole operation fails — never commit a sale without its outbox row.

## Transactional outbox
- The outbox is the **only** egress for server-bound writes.
- Enqueue inside the same local transaction as the state change.
- Required fields: id, idempotency key (unique), entity type/id, operation, payload, tenant, device,
  device time, attempt count, next attempt, last error, state (`pending|in_flight|failed|dead`).
- Rows are removed only after an acknowledged server response.

## Idempotency
- Client-generated key (UUID v7/ULID), enforced by a **unique constraint** server-side.
- Retries reuse the **same** key; never regenerate on retry.
- Two protection layers: UI debounce (UX) **and** idempotency key (correctness).

## Retry policies
- Classify: retryable (network, 5xx, timeout, 429) vs terminal (4xx validation/authz/schema).
- Exponential backoff with jitter, capped; reset on success.
- Terminal failures → `dead` + visible per-tenant alert. Never retry a 400 forever.
- Ordering: per-aggregate FIFO; no head-of-line blocking across aggregates.

## Conflict detection
- Never **last-write-wins** for financial or inventory records.
- Facts never overwritten: duplicates rejected by idempotency key; both facts retained otherwise.
- Catalog: server wins for shared fields; historical lines keep their price snapshot.
- Stock: upload **movements**, never balances; server re-derives.
- Settings: per-field merge policy in an ADR.

## Sync checkpoints
- Per tenant + entity type cursor; strictly increasing; resumable mid-page.
- Deletes propagate as **tombstones**, never as silent absence.
- A row missing from a page is not evidence of deletion.

## Crash recovery
- Startup recovery returns `in_flight → pending`; no duplicate, no loss.
- Kill/kill -9/OS eviction must all resume from committed state without user action.
- Migration and sync must never leave a half-applied state.

## Multi-device concurrency
- Device clocks are untrusted: ordering by local monotonic sequence, causality by sequence, not by
  wall-clock comparison across devices.
- Duplicate submission protection lives server-side (idempotency), not in the UI.
- Concurrent offline sales of the last unit are acceptable; the ledger must reconcile.

## Offline session boundaries
- Signed-in user may keep working offline within a bounded grace window.
- Devices' clock changes must not extend the session.
- Server-required authorization (entitlements, role changes, cross-tenant) **fails closed** offline.
- Sign-out purges credentials and tenant-scoped cached data.

## Reconciliation
- Balances are caches: recompute from movements and assert equality.
- Drift is surfaced, never auto-corrected by destroying history.
- Every negative balance must be attributable to a specific movement.

## Never
- **Silently discard a completed sale.**
- Delete an outbox row because it keeps failing.
- Upload a computed balance instead of movements.
- Use `updated_at` comparison to resolve a financial conflict.
