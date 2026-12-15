# SYNC_PROTOCOL

**Status:** Fast-track MVP. Implements `06-offline-sync.md` + ADR 0003 (Supabase RPC + outbox).

## 1. Guarantees

| ID | Guarantee |
| --- | --- |
| G1 | A sale is durable when the local transaction commits. |
| G2 | Every server-bound write leaves through the outbox. |
| G3 | Delivery is at-least-once; server dedupe makes it effectively exactly-once. |
| G4 | A completed sale is never discarded, by any code path. |
| G5 | No last-write-wins on financial or stock-movement records. |
| G6 | After a crash or kill, the queue resumes from committed state with no user action. |

## 2. Envelope

```jsonc
{
  "idempotencyKey": "01J...ULID",     // client-generated, never regenerated on retry
  "tenantId": "uuid",                  // must match the session's tenant, server-verified
  "deviceId": "uuid",
  "entityType": "sale | return | stock_movement | purchase_receipt | supplier_payment | cash_movement",
  "entityId": "uuid",
  "operation": "create",
  "createdAtDevice": 1765000000000,
  "payload": { /* entity graph, integers only */ }
}
```

Payloads carry **integers** for money/quantity. BigInt is serialized as a decimal string when it can
exceed 2^53 (documented at that boundary).

## 3. Push: RPC contract

```text
rpc sync_push_v1(p_batch jsonb) returns jsonb
  -- atomic per batch; each item independently idempotent
  returns { results: [ { idempotencyKey, status: "applied"|"duplicate"|"rejected", code?, message? } ] }
```

Rules:
- Server validates `tenant_id` against the caller's membership; mismatch ⇒ `rejected/forbidden`.
- `outbox_processed(idempotency_key)` unique insert is the dedupe gate; conflict ⇒ `duplicate`.
- One invalid item does not roll back its siblings; the response reports per-item status.
- Batch size bounded (MVP: ≤ 50 items or ~256 KB, whichever first). Client chunks accordingly.
- Rejections carry a stable `code` (`validation`, `conflict`, `forbidden`, `schema`) — never a stack trace.

## 4. Pull: cursor reads

```text
rpc sync_pull_v1(p_entity text, p_cursor bigint, p_limit int) returns jsonb
  returns { rows: [...], nextCursor, hasMore, tombstones: [...] }
```

- Cursor is monotonic per (tenant, entity) — stored in `sync_cursor`.
- Tombstones are explicit rows (soft delete with `deleted_at`), never silent absence.
- A page interruption is resumable from the stored cursor; no record skipped.
- Client applies rows in a transaction per page, then advances the cursor.

## 5. Error classification & retry

| Class | Examples | Behaviour |
| --- | --- | --- |
| Retryable | network, timeout, 5xx, 429 | exponential backoff + jitter, capped; attempt_count++ |
| Terminal | 4xx validation, forbidden, schema | `state=dead`, visible per-tenant alert, no auto-retry |
| Conflict | duplicate key, stock/price divergence | resolved by policy (§6), recorded |

Backoff: base 2 s, factor 2, jitter ±20%, cap 5 min. Reset on success. Never retry terminal errors.

## 6. Conflict policy

| Entity | Policy |
| --- | --- |
| Sale, payment, movement | Never overwrite. Duplicate → `duplicate`. Distinct facts → both kept. |
| Stock balance | Never uploaded. Server re-derives from movements. |
| Catalog price | Server wins for shared fields; historical lines keep their price snapshot. |
| Settings | Field-wise merge, documented per field. |

**Offline sale of the last unit on two devices:** both sales are kept as facts. The server balance may
go negative; a `stock_alert` is raised for the tenant. The ledger reconciles because every movement is
present. This is the approved safe reconciliation policy — not last-write-wins.

## 7. Ordering

Per-aggregate FIFO (a sale before its return). Different aggregates may run concurrently. A dead row
blocks only its own aggregate.

## 8. Crash recovery

On app start: set `state='in_flight' → 'pending'` (no duplicates because the key is stable), then
resume. `attempt_count` is preserved. A row that exceeded the attempt budget moves to `failed` and is
surfaced, never deleted.

## 9. Client worker

```text
trigger: app foreground, network regained, post-commit hook, periodic (60s while foreground)
loop:   select pending where next_attempt_at <= now, order by aggregate sequence, limit N
        → rpc sync_push_v1 → apply statuses → delete acked / schedule retry / mark dead
```

No background execution while the app is closed (documented MVP limitation).

## 10. Observability

Per-tenant counters: pending, in_flight, failed, dead, last successful push, oldest pending age.
Shown in the sync detail screen. No PII in logs.

## 11. Verification

1. Same envelope pushed twice → one row, second returns `duplicate`.
2. Network off during checkout → sale local, `pending` count 1, syncs on reconnect.
3. Kill app during flush → restart resumes, no duplicate, no loss.
4. Terminal 4xx → `dead` + alert, not retried.
5. Two devices sell the last unit offline → both kept, balance negative, alert raised.
6. Clock jump ±3 h → no reordering, no duplicate.
7. Batch of 50 sales → all applied or per-item statuses reported.
