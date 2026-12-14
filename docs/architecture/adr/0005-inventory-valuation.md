# ADR 0005 — Inventory valuation: moving weighted average (FIFO later)

| Field | Value |
| --- | --- |
| **ADR ID** | 0005 |
| **Status** | `proposed` |
| **Date proposed** | 2026-12-13 |
| **Date decided** | `pending` |
| **Deciders** | project owner (pending) |
| **Related** | `0002`, `.clinerules/07-financial-integrity.md`, skills `inventory-engine`, `financial-integrity` |
| **Phase** | 00.3 |

## Context

Stock cost must be attributable to goods sold so gross profit means something. Tenants range from a
corner shop (one purchase price, occasional changes) to a wholesaler (many lots, price swings).
Valuation method affects reported profit, and switching method later rewrites history. FIFO needs lot
consumption tracking; moving average needs only a running cost per item+location.

## Decision

We will use **moving weighted average cost** per (tenant, location, variant) as the default valuation
method, with cost snapshots stored on every inbound movement and derived cost on outbound.

Scope: cost of goods sold, stock valuation reports, gross profit.
Not covered: tax valuation rules for fiscal reporting (`turkey-compliance`) and per-lot expiry-driven
consumption order (FEFO), which is a separate policy layered on top of batches.

- The method is recorded on the tenant (documented policy), not inferred at report time.
- FIFO will be added later as a **selectable method with an effective date**, never as a silent
  switch mid-history.
- Valuation never blocks a sale: it is derived data, computed from movements.

**`proposed`** — needs confirmation that moving average is acceptable for the target tenants' fiscal
reporting expectations.

## Alternatives

| Alternative | Assessment |
| --- | --- |
| FIFO first | More "correct" for perishables/price swings, but requires lot consumption records and back-dated corrections are painful; slower to ship. |
| Specific identification (per unit/serial) | Only viable for serialised goods; too heavy as a general default. |
| Standard cost | Requires periodic revaluation and accounting discipline small businesses do not have. |
| No valuation (quantity only) | Loses gross profit — one of the product's core promises. |

## Trade-offs

- **Gains:** simple, cheap to compute, works offline without lot history, robust to back-dated
  receiving, and understandable to a shop owner.
- **Costs:** less precise when prices swing sharply; FIFO tenants may see different profit than their
  accountant expects.
- **Reversibility:** moderate — the *method* is tenant configuration with an effective date, so we can
  add FIFO without corrupting the past, but reports must always show which method produced a number.
- **Risks:** (a) rounding of average cost introduces drift if stored at insufficient precision —
  average cost must be stored at higher precision than display (ties to `0002`);
  (b) back-dated movements silently changing today's average without an audit trail;
  (c) tenants expecting FIFO disputing reports.

## Security implications

None directly. Indirectly: valuation must be reproducible from immutable movements so cost figures
cannot be back-edited to hide shrinkage.

## Operational implications

- A running average-cost row per (tenant, location, variant), updated in the same transaction as the
  inbound movement.
- Outbound cost = average at time of movement; snapshot it on the movement for reproducibility.
- Reports expose the method and the precision used.
- Adding FIFO later requires lot-consumption tables and a migration plan (own ADR).

## Verification strategy

1. Receiving 10 @ 100 then 10 @ 200 → average 150; a sale of 5 values at 150 exactly.
2. Cost snapshot on each outbound movement reproduces the reported COGS (no recomputation from
   current data).
3. Back-dated receipt is either rejected or flagged, and the audit trail shows the before/after average.
4. Reconciliation: valuation report = Σ(outbound quantity × movement cost snapshot) for the period.
5. Round-trip: stored average precision ≥ display precision; no drift after 1000 mixed movements.
6. Tenant with FIFO flag (future) never mixes methods in one period.

## Approval status

- Proposed by: agent, 2026-12-13.
- Reviewed by: **NOT REVIEWED**.
- `accepted` requires owner confirmation on tenant expectations and the precision requirement from `0002`.

## Open questions

- Which precision do we store for the running average (scale 6 like quantities, or higher)?
- Do we allow back-dated receiving at all in v1?
- Is FIFO a paid-tier feature, or universally available later?
