---
name: financial-integrity
description: Use whenever money, tax, discounts, cost, profit, receivables/payables, cash register reconciliation, currency or quantity precision is computed, stored, displayed or migrated; also when a total looks off by a cent, when floats are about to be used, when rounding rules must be chosen, or when a reversal/credit note is needed. Triggers on "kuruş farkı", "yuvarlama", "KDV", "maliyet", "kâr", "kasa", "cari", "float", "decimal".
license: Proprietary
---

# Financial Integrity

**Core principle:** money is an integer count of minor units plus an explicit currency. Floating
point never touches a monetary or quantity value — not in storage, not in transport, not in
business logic.

## Representation rules

- F1. Money = `amount_minor: integer` + `currency: ISO-4217 code`. No bare numbers, no implicit
  currency. Never store `12.34` as a float.
- F2. Quantities = integer in a fixed scale (e.g. milli-units, scale = 3) recorded in the schema's
  documented scale; conversions are explicit helpers, not ad-hoc divisions.
- F3. Percentages/rates are integers in basis points (1% = 100 bps) or a documented rational; never
  a float multiplier.
- F4. JSON/transport keeps integers; if a decimal string is unavoidable (provider APIs), convert at
  the boundary and document the parser.
- F5. Formatting for display happens only at the UI edge, using the locale formatter; business logic
  never formats.

## Rounding policy (must be explicit, documented in an ADR)

- Choose **one** authoritative rounding function per operation and reuse it; never inline `Math.round`.
- Define at which level rounding occurs: line-level then sum, or sum then round once per document.
  State it; do not mix.
- Define the tie-breaking rule (half-up vs half-even) and the cash-rounding rule (e.g. nearest 5/10
  kuruş) separately.
- Tax rounding is a distinct decision from total rounding.
- Any deliberate divergence between "sum of rounded lines" and "rounded sum" must be booked as a
  named, visible adjustment, never hidden.

## Tax

- Distinguish **tax-inclusive** and **tax-exclusive** pricing per tenant/catalog setting; the sale
  stores the mode used at the time of the sale.
- Store the tax rate snapshot on each line (rate in bps + tax code), not a lookup performed later.
- Tax totals are derived from stored line inputs; a tax report that recomputes with today's rates is
  wrong.
- VAT (KDV) rules themselves belong to `turkey-compliance`; this skill owns the arithmetic.

## Cost and profit

- `unit_cost_snapshot` is captured at the moment of the inbound event (receiving/opening balance)
  and never retroactively changed.
- Gross profit = revenue (net of tax per policy) − cost snapshot of goods sold. State whether
  discounts are included in revenue.
- Profit numbers must be reproducible from stored documents and snapshots, not from current master data.

## Cash register / drawer reconciliation

- Expected cash = opening float + cash sales − cash refunds − cash payouts.
- A reconciliation session stores counted vs expected and the difference as a first-class record
  (`over`/`short`), never as an edit to the expected value.
- Card and transfer totals reconcile against recorded references, not against provider settlement
  (we do not integrate with acquirers in this phase).

## Receivables / payables

- Credit sales create a receivable per customer with the original document reference.
- Payments against a receivable are their own records; a receivable is closed by allocation, never
  deleted.
- Ageing is computed from document dates, using server time when available.

## Reversals

- Corrections are reversal documents referencing the original (`reversal_of`), with their own
  amounts, in the same currency.
- A reversal must not be produced by negative-quantity sale lines pretending to be the original.
- Currency mismatch requires an explicit conversion decision documented in an ADR; never silently.

## Verification

1. Property test: for random carts, `sum(line_totals) + tax == grand_total` under the documented
   rounding rule (no drift).
2. Round-trip: persist → reload → recompute produces identical integers.
3. No `number` arithmetic on monetary fields anywhere: grep for float literals/`toFixed` in domain
   code and reject.
4. Reversal of a sale nets to zero for both money and stock, while both documents remain visible.
5. Drawer session: expected/counted/difference reproduce from the stored records.
6. Currency never appears as a hardcoded symbol inside domain logic.

## Delegation

`pos-engine` (where totals are produced) · `inventory-engine` (quantities, valuation) ·
`drizzle-sqlite-expert` (integer column types, constraints) · `turkey-compliance` (KDV/document
rules) · `mobile-quality-assurance` (rounding tests).

## Red flags

- `0.1 + 0.2` anywhere near money.
- `toFixed(2)` used to "round" instead of the shared money helper.
- Applying a discount as a float multiplier.
- Recomputing historical tax with current rates.
- Editing an expected cash figure so the drawer "balances".
- Mixing currencies in one document without a conversion record.

## Provisional decisions (Phase 00.2 — not yet ratified)

- Quantity scale (3 vs 4 decimals) and whether a money library is used or a small in-house helper.
- Line-level vs document-level rounding as the default (ADR).
- Whether cost is moving-average or FIFO for valuation in v1.
