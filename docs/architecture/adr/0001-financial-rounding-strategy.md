# ADR 0001 — Financial rounding: line-level rounding with document-level reconciliation

| Field | Value |
| --- | --- |
| **ADR ID** | 0001 |
| **Status** | `proposed` |
| **Date proposed** | 2026-12-13 |
| **Date decided** | `pending` |
| **Deciders** | project owner (pending) |
| **Related** | `0002`, `.clinerules/07-financial-integrity.md`, skill `financial-integrity`, skill `turkey-compliance` |
| **Phase** | 00.3 |

## Context

A cart produces line amounts, per-line tax, order-level discounts, and a grand total. Rounding must
happen somewhere: per line, per tax group, or once on the document. Each choice produces a different
observable result for the same cart, and Turkish fiscal/e-invoice practice constrains the answer.
We cannot postpone this: every money test asserts against one rule, and mixing rules silently
creates cent-level drift that is very expensive to unwind in a live shop. Fiscal rules themselves are
**not yet verified** (`turkey-compliance` §fiscal workflow; GİB reachable, specific pages not yet
enumerated).

## Decision

We will round **at line level** (each line's net and tax computed and rounded), then **reconcile at
document level**: the document total is the sum of the rounded lines, and any difference between
"sum of rounded" and "independently rounded document total" is booked as an explicit, named
adjustment line rather than being hidden.

Scope: sales, returns, purchase documents, and any future financial document.
Not covered: cash rounding (separate rule, see below) and currency conversion (own ADR).

- Tie-break rule: **half-up** on the minor unit, implemented in one shared helper.
- Cash rounding (e.g. nearest 5/10 kuruş) is a **separate**, tenant-configurable rule applied only at
  the payment step, never inside line or tax math.

**This ADR is `proposed` and must not be treated as settled** until (a) the owner approves and
(b) `turkey-compliance` completes its fiscal verification (e-invoice/e-arşiv presentation rules).

## Alternatives

| Alternative | Assessment |
| --- | --- |
| Document-level rounding only (round the grand total) | Simpler, but line math can disagree with the printed document; per-line tax reporting becomes approximate. |
| Round per tax group | Common in some jurisdictions; requires knowing the fiscal requirement first — currently unverified. |
| No rounding, store fractions of minor units | Violates the integer-minor-unit rule and breaks all reporting. |
| Half-even (banker's) tie-break | Statistically nicer, but diverges from typical retail expectation; needs fiscal confirmation. |

## Trade-offs

- **Gains:** each line is defensible on its own; the document reconciles explicitly; audits can
  reproduce every cent; per-line tax reporting is exact.
- **Costs:** slightly more computation; requires a visible adjustment line that users may ask about;
  must be enforced consistently or it is worse than either pure alternative.
- **Reversibility:** costly once real documents exist — this is effectively a one-way decision after
  first production invoice. That is why it is not being "just picked" now.
- **Risks:** shipping without fiscal verification could force a rewrite of historical documents.

## Security implications

None directly. Indirect: reproducible money math prevents tampering disputes and makes audit logs
meaningful.

## Operational implications

- One shared rounding helper in the domain layer; a lint rule/`grep` forbids `Math.round`/`toFixed`
  in money paths.
- Reports must expose the adjustment line so support can explain a total.
- Migration cost is low now (no data), high later (existing documents).

## Verification strategy

1. Property test: for random carts, `Σ(rounded line totals) + rounded tax == grand_total` exactly.
2. Round-trip: persist → reload → recompute returns identical integers.
3. A cart engineered so line-sum ≠ rounded-sum produces exactly one named adjustment line.
4. Reversal of a sale nets to zero for money and tax while both documents remain.
5. `grep` gate: no floating-point operation in the money module (CI check).
6. Fiscal check (pending): a sample document is validated against the current e-arşiv/e-fatura
   presentation rules before this ADR moves to `accepted`.

## Approval status

- Proposed by: agent, 2026-12-13 (Phase 00.3).
- Reviewed by: **NOT REVIEWED**.
- `accepted` requires owner approval **and** fiscal verification evidence.

## Open questions

- Does the fiscal presentation require per-tax-group rounding?
- Is the tie-break half-up acceptable for the target documents?
- Does cash rounding need to be recorded on the document or only on the payment?
