# ADR 0002 â€” Quantity precision: fixed-point integers at scale 3 (ACCEPTED)

| Field | Value |
| --- | --- |
| **ADR ID** | 0002 |
| **Status** | `accepted` (supersedes the earlier 6-dp proposal) |
| **Date proposed** | 2026-12-13 |
| **Date decided** | 2026-12-15 |
| **Deciders** | project owner (explicit fast-track decision) |
| **Related** | `0001`, `0005`, `.clinerules/07-financial-integrity.md`, skill `inventory-engine` |
| **Phase** | Fast-track planning checkpoint |

## Context

Retail quantities are not all integers: weighed goods (kg), liquids (L), services (hours) need
fractions. Floats are banned for money and quantities. The storage representation must be fixed before
schema work and before any stock math is written. The original proposal suggested scale 6; the owner
has now decided scale 3 for the MVP.

## Decision

**Quantities are stored as integers at a fixed scale of 3 decimal places** (1 unit = 1000 minor
quantity units), exposed through a single `Quantity` module.

- Scale is **fixed per column**, never per row. Mixing scales in one expression is a defect.
- Display scale (e.g. 2â€“3 decimals) is presentation only and never alters stored values.
- Monetary intermediates use **BigInt** (or an equivalent exact integer type) and range checks.
- Explicit bounds are declared per field; exceeding them raises a **typed error** â€” never truncation.
- Serialization: BigInt never crosses JSON directly; it is converted to a decimal string at the
  documented boundary and parsed back with validation.

## Consequences

- A 3-dp envelope is far wider than 6 dp (â‰ˆ9 billion TL per line vs â‰ˆ90 million TL), so the JS
  safe-integer risk is comfortably out of reach for realistic POS values.
- Weighed-goods tenants are supported down to 1 gram / 1 millilitre â€” sufficient for grocery,
  butcher, deli, cosmetics.
- Sub-gram precision is **not** supported. If a future tenant needs it, that is a new ADR plus a data
  migration; the scale is not silently widened.

## Alternatives rejected

| Alternative | Why rejected |
| --- | --- |
| Scale 6 | Extra headroom nobody in the target segment needs; heavier mental load and BigInt pressure on every path. |
| Integer-only quantities | Unusable for weighed goods â€” a greengrocer cannot sell 0.75 kg. |
| Float | Non-deterministic sums across devices; forbidden by rule 07. |
| Decimal strings in storage | Correct but slow and awkward in SQLite; overkill for these volumes. |

## Trade-offs

- **Gains:** simple, exact, deterministic, storage-efficient; one scale to reason about.
- **Costs:** no sub-milli precision; every read/write goes through the conversion helper.
- **Reversibility:** costly after production data exists (data migration + every quantity path).

## Security implications

None directly. Exact quantities make inventory manipulation and rounding abuse detectable.

## Operational implications

- Schema: `INTEGER` columns documented as scale 3; no `REAL`.
- One `Quantity` module owns conversion, arithmetic, comparison and formatting.
- Max line value and max document total documented with typed errors.
- `grep` gate: no `parseFloat`/`toFixed`/bare `*` in quantity or money paths.

## Verification strategy

1. Unit: add/subtract/multiply across the scale; assert exact integers.
2. Round-trip: SQLite store â†’ read â†’ identical integer.
3. Bounds: operand beyond the documented envelope raises the typed error (both directions).
4. MoneyÃ—quantity uses BigInt internally; result fits the declared envelope for the documented maxima.
5. Reconciliation: Î£ movements equals stored balance exactly.
6. `grep` gate passes in CI.

## Approval status

- Proposed by: agent, 2026-12-13.
- Decided by: **project owner**, 2026-12-15 â€” "Use 3 decimal places for MVP quantity precision.
  Use scaled integers for quantities. Update ADR 0002 accordingly."
- Status: `accepted`. Changes require a new ADR.

## Overflow analysis (computed 2026-12-15)

Measured, not estimated. JS `Number.MAX_SAFE_INTEGER = 9007199254740991` (2^53âˆ’1); SQLite `INTEGER`
is 64-bit (`9223372036854775807`).

At **scale 3**, the dangerous intermediate `stored_quantity Ã— unit_price_minor` ceilings are:

| Unit price | Max quantity in one line |
| --- | --- |
| 1,000.00 TL | 9,007,199 units |
| 10,000.00 TL | 900,719 units |
| 100,000.00 TL | 90,071 units |

Derived line-value ceiling: `qty Ã— price_minor â‰¤ 9,007,199,254,740` kuruÅŸ â‡’ **â‰ˆ 9 billion TL per
line** â€” far above any small-business transaction.

Findings:

1. **Storage is not the constraint** (int64 vs a â‰ˆ9Ã—10^15 working envelope).
2. **JavaScript is the constraint** only for the intermediate product, and at scale 3 the ceiling is
   unreachable in practice.
3. The failure mode to guard against is *silent* precision loss, so mixing must be structurally
   impossible rather than "unlikely".

Mitigations (binding, part of this decision):

- All quantityÃ—price and rate multiplications go through one helper using BigInt internally with a
  range check; no ad-hoc `*` in money/quantity paths.
- Documented max line value and max document total; typed errors on violation.
- Property-based test over the envelope extremes.
- `grep` gate in CI.

