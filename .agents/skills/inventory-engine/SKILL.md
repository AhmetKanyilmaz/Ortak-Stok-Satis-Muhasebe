---
name: inventory-engine
description: Use when changing stock levels, stock movements, stock takes/counts, purchase receiving, warehouse or location transfers, product variants, batches/lots, expiry dates, serial numbers, valuation, or negative-stock behaviour; also when reconciling stock after offline sales or explaining "stock does not match". Triggers on "stok", "sayım", "mal kabul", "transfer", "lot", "seri no", "son kullanma", "stok eksiye düştü".
license: Proprietary
---

# Inventory Engine

**Core principle:** the **stock movement ledger is the truth**. Any displayed balance is a cache
that must be reconstructible from movements, per tenant + location + variant.

## Non-negotiable invariants

- M1. Every quantity change is a movement row: `id`, `tenant_id`, `variant_id`, `location_id`,
  `quantity_delta` (signed, fixed-precision), `movement_type`, `reference_type`, `reference_id`,
  `occurred_at_device`, `device_id`, `idempotency_key`, `unit_cost_snapshot`.
- M2. Movements are immutable. Corrections are new reversing movements.
- M3. `balance = Σ quantity_delta` — no balance row may exist without a reconciling ledger, and no
  movement may be written without updating the cache in the **same** local transaction.
- M4. Balances are per (tenant, location, variant); a "global" balance is a derived sum, never a
  stored single value.
- M5. Nothing writes stock outside a movement (no direct `UPDATE stock SET qty = ...`).
- M6. Quantity precision is fixed (see `financial-integrity`); no floats.

## Movement types (minimum set)

`purchase_receive`, `sale`, `sale_return`, `transfer_out`, `transfer_in`, `adjustment_in`,
`adjustment_out`, `stock_count_variance`, `damage`, `expiry_writeoff`, `opening_balance`.

Each movement type carries exactly one sign; a transfer is two linked movements sharing a
`transfer_group_id`, never one movement with a moving location.

## Negative stock policy (documented, not improvised)

Defaults unless the tenant's settings say otherwise:

- Sales may take stock to or below zero **offline** (never block a checkout because of a stale
  local balance) — but the resulting negative balance is flagged and shown to the operator.
- Receiving and transfers into a location may not push another location negative silently: a
  transfer requires available stock, or an explicit "allow negative transfer" tenant setting.
- Every negative balance must be explainable by movements; "unexplained negative" is a bug.

If a policy choice is unclear, write an ADR — do not pick one silently.

## Batches, lots, serials

- Batch/lot tracking is per variant and optional per tenant. When enabled, movements must reference
  a lot; transfers and returns preserve the lot.
- Expiry dates belong to lots; an expired lot is not automatically unusable — policy decides
  (block sale vs warn), and the decision is recorded in settings.
- Serial-numbered items: one movement per serial; a serial cannot be in two places at once.
- FEFO/FIFO consumption order is a documented policy; if not enabled, do not silently invent it.

## Stock counts

- A count is a *recorded observation*, not an overwrite: count rows capture counted quantity; the
  difference is posted as a `stock_count_variance` movement.
- Counts taken while offline must carry the device time and be reconcilable with sales that
  happened after the count started — a sale that occurred after the snapshot must not be counted
  as variance twice.

## Valuation

- Valuation method is a documented tenant/company policy (e.g. moving average or FIFO) and is an
  ADR. Never mix methods within one tenant.
- `unit_cost_snapshot` on each inbound movement is the input; outbound valuation is derived.
- Valuation is reporting data — it must never block a sale.

## Offline sale reconciliation

- Other devices' sales are invisible until synced; therefore local balances are *eventually*
  consistent, never instantly.
- On sync, incoming sale movements are applied as movements (not as balance overwrites); balance
  drift is surfaced, not auto-corrected by destroying history.

## Verification

1. Recompute balance from the ledger and compare with the cached balance — exact equality.
2. Transfer in/out pairs sum to zero movement net across locations.
3. A return of sold goods produces a positive movement referencing the original sale line.
4. Count with a concurrent offline sale does not double-count the sale as variance.
5. Serial-numbered return cannot create a duplicate serial in two locations.
6. Negative-balance cases are all attributable to a specific movement.

## Delegation

`pos-engine` (sale/return side) · `financial-integrity` (quantities, cost, valuation currency) ·
`drizzle-sqlite-expert` (indices, transactional cache update) · `offline-sync-engine` (movement
upload, conflict) · `mobile-quality-assurance` (reconciliation tests).

## Red flags

- `UPDATE` of a balance without a movement row.
- "Just fix the stock in the admin panel" without an adjustment movement.
- Blocking checkout because the local balance says 0.
- Storing a global quantity without location.
- Auto-deleting movements to make the numbers "look right".
