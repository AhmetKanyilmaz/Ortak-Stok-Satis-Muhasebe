# 07 — Financial Integrity

## Representation
- Money = **integer minor units** (`amount_minor`) + ISO-4217 currency code. No bare numbers.
- Quantities = fixed-point integers with an explicit, documented scale.
- Rates/percentages = basis points (integers) or documented rationals — never float multipliers.
- Transport keeps integers; convert only at a documented boundary (e.g. provider API).
- Formatting happens once, at the UI edge, from integers.

## Rounding policy
- Exactly **one** authoritative rounding helper; never inline `Math.round`/`toFixed`.
- The rounding *level* (line vs document) and the tie-break rule are ADR-governed and applied
  consistently. Cash rounding is a separate, explicit rule.
- Any divergence between "sum of rounded lines" and "rounded sum" is booked as a **named, visible**
  adjustment — never hidden.
- Tax rounding is its own decision, not inherited by accident.

## Currency
- Currency is explicit per document; no implicit default.
- No mixed-currency document without a recorded conversion decision (ADR).
- Display formatting uses locale rules; logic never does.

## Tax calculations
- Store the rate snapshot per line (bps + tax code) and whether pricing was tax-inclusive or
  tax-exclusive at sale time.
- Reports derive from stored snapshots; recomputing history with today's rates is wrong.
- VAT/KDV *rules* belong to `turkey-compliance`; the arithmetic belongs here.

## Cost snapshots
- `unit_cost` is captured at the inbound event and never rewritten.
- Gross profit = revenue (per documented discount policy) − cost snapshot of goods sold.
- Profit must be reproducible from stored documents, not current master data.

## Immutable completed transactions
- Sales, sale lines, payments and stock movements are **append-only**.
- No UPDATE/DELETE of committed financial rows.
- Corrections are **reversal-based**: new records referencing the original (`reversal_of`).
- A reversal is not "negative lines pretending to be the original".

## Reconciliation
- Sale: `sum(payments) == grand_total` (or a documented credit balance).
- Drawer: expected = opening float + cash sales − cash refunds − payouts; counted vs expected
  recorded as over/short, never by editing the expected.
- Stock balances reconcile against movements; financial totals reconcile against documents.

## Payment recording vs processing
- This product **records** that a payment occurred (cash, card reference, transfer, credit).
- It does **not** process payments: no acquirer integration, no card data, no settlement claim.
- Never store PAN/CVV or treat a terminal printout as settlement proof in our ledger.
- Payment provider integration is a separate, owner-approved decision with `turkey-compliance` input.

## Never
- Floating-point arithmetic on money or quantities.
- Editing a completed sale to "fix" a total.
- Recomputing historical tax with current rates.
- Hiding a rounding difference inside a total.
