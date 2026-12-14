# ADR 0002 — Quantity precision: fixed-point decimal with up to 6 decimal places

| Field | Value |
| --- | --- |
| **ADR ID** | 0002 |
| **Status** | `proposed` |
| **Date proposed** | 2026-12-13 |
| **Date decided** | `pending` |
| **Deciders** | project owner (pending) |
| **Related** | `0001`, `0005`, `.clinerules/07-financial-integrity.md`, skill `inventory-engine` |
| **Phase** | 00.3 |

## Context

Retail quantities are not all integers: weighed goods (kg), liquids (L), and services (hours) need
fractions. Floats are banned for money and quantities (they accumulate error and cannot be summed
reliably across devices). Turkish retail commonly needs 3 decimals (grams/millilitres); some
wholesale/industrial cases need more. The storage representation must be chosen before schema design
(Phase 00.6) and before any stock math is written.

## Decision

We will store quantities as **integers in a fixed-point scale** with a documented scale of **6
decimal places** (i.e. 1 unit = 1 000 000 minor quantity units), exposed through a single conversion
helper.

Scope: stock movements, sale line quantities, purchase/receiving lines, transfers, counts.
Not covered: monetary amounts (own representation, `0001`) and unit conversions between UoMs
(separate concern; conversions themselves use the same fixed-point helpers).

- The scale is **fixed per column**, not per row; mixing scales in arithmetic is forbidden.
- Display scale is a presentation concern (e.g. 3 decimals) and never changes stored values.
- Multiplication of quantity × unit price produces money via a single helper with explicit rounding.

**`proposed`** — the 6-decimal choice is a *provisional ceiling*, not yet ratified. It must survive
the overflow/precision analysis below before Phase 00.6.

## Alternatives

| Alternative | Assessment |
| --- | --- |
| Integer quantities only | Fails weighed goods — the product would be unusable for a greengrocer/butcher/deli. |
| Scale 3 (milli-units) | Covers most retail; may be insufficient for industrial/wholesale tenants later. |
| Scale 6 | Wide headroom; costs 64-bit discipline and careful conversion. |
| Decimal string / arbitrary precision | Correct but slow and awkward in SQLite/JSON; overkill for POS volumes. |
| Float | Banned: non-deterministic sums across devices. |

## Trade-offs

- **Gains:** exact arithmetic, deterministic across devices, one scale to reason about, room for
  wholesale tenants.
- **Costs:** must use 64-bit integers everywhere (SQLite integers are 64-bit; JS `number` is safe
  only to 2^53 — **this is the main risk**), and every read/write needs the conversion helper.
- **Reversibility:** costly — changing scale later requires a data migration and touching every
  quantity path, and it corrupts historical reconciliation if done carelessly.
- **Risks:** (a) JS safe-integer overflow if quantity × price products exceed 2^53;
  (b) accidental mixing of scale-6 and scale-3 values in one expression; (c) SQLite `INTEGER`
  affinity must not be bypassed by storing strings.

## Security implications

None. Indirectly: exact quantities make inventory fraud/rounding abuse detectable.

## Operational implications

- Schema: `INTEGER` columns with a documented scale comment; no `REAL`/`NUMERIC` for quantities.
- A single `Quantity` module owns conversions, arithmetic and formatting.
- Overflow guard: reject values that would exceed the safe-integer envelope, with a clear error.
- If BigInt is needed on the JS side, the boundary must be defined (JSON cannot carry BigInt).

## Verification strategy

1. Unit tests: add/subtract/multiply/divide across scales; assert exact integers.
2. Overflow test: maximum plausible quantity × maximum plausible unit price stays within safe range,
   or the guard rejects it with a typed error.
3. Round-trip: SQLite store → read → identical integer (no string coercion).
4. Cross-scale guard test: an expression mixing scales throws in development.
5. Reconciliation: Σ movements equals the stored balance exactly at scale 6.
6. `grep` gate: no `parseFloat`/`toFixed` in quantity paths.

## Approval status

- Proposed by: agent, 2026-12-13.
- Reviewed by: **NOT REVIEWED**.
- `accepted` requires the overflow analysis to be documented (with concrete max values) and owner
  approval before Phase 00.6 schema work.

## Open questions

- Are 6 decimals actually needed, or is 3 sufficient with a documented upgrade path?
- Do any target tenants need unit-of-measure conversion at sale time (kg ↔ piece)?
- BigInt vs number strategy on the JS side, and its JSON transport representation.
