---
name: pos-engine
description: Use when implementing or changing checkout, cart behaviour, line items, quantity edits, discounts, tax application, split or partial payments, cash/card payment recording, credit (on-account) sales, suspended carts, returns, cancellations or sale receipt output. Triggers on "checkout", "tahsilat", "sepette indirim", "split payment", "iade", "fiş", "sepeti askıya al", "sale total wrong".
license: Proprietary
---

# POS Engine

**Core principle:** a sale is an immutable financial fact produced by one atomic local
transaction. Money rules live in `financial-integrity`; durability lives in `offline-sync-engine`.

## Scope boundaries (important)

- **Recording a payment ≠ processing a payment.** This engine records that money was taken
  (cash, card terminal, transfer, credit). It never talks to a payment provider, never stores
  card data, never captures PAN/CVV, and never claims settlement happened.
- Fiscal/e-invoice concerns are out of scope here → `turkey-compliance`.
- Stock side effects are described, not owned, here → `inventory-engine`.

## Checkout pipeline (fixed order)

1. Resolve cart lines & quantities (from `barcode-scanner` or manual entry).
2. Validate catalog/price snapshot for each line (price at scan/commit time).
3. Apply line discounts → then order-level discounts (order: defined below).
4. Compute tax per line from the tax policy in force (inclusive vs exclusive — see `financial-integrity`).
5. Compute totals in integer minor units.
6. Capture payments; validate sum(payments) vs total per policy.
7. In one local DB transaction: insert sale + lines + payments + stock movements + outbox rows.
8. Publish the completed-sale event (receipt printing, sync enqueue, UI update).

Any step failing before 7 leaves **no** partial sale. Step 7 is all-or-nothing.

## Calculation rules

- Order of discount application: **line-level first, then order-level**; never compound them in a
  different order for the same cart, and never re-apply a percentage twice.
- Discounts are stored as explicit typed records (`percent` | `amount`) with the base they applied
  to; the sale must be re-derivable from stored inputs.
- Rounding happens per documented policy, only at the points defined in `financial-integrity`
  (never per line *and* per total in conflicting ways).
- Totals: `subtotal`, `discount_total`, `tax_total`, `grand_total`, `paid_total`, `change_total`,
  `balance_due`. All integers in minor units + currency code.

## Payments

| Kind | Recorded as | Notes |
| --- | --- | --- |
| Cash | tender + change | change is computed, never stored as a negative tender |
| Card (terminal) | reference/approval code | terminal is external; recording only |
| Transfer / other | reference | free-text reference, no bank integration |
| Credit / on-account | receivable entry | requires a customer; affects `financial-integrity` receivables |
| Split | N payment rows | sum must equal total (or policy-defined tolerance for cash rounding) |

- A sale with `balance_due > 0` is only allowed for credit sales with an identified customer.
- Overpayment on cash produces `change_total`, never a negative balance.
- Partial payment on a non-credit sale is **not** a completed sale — it is a suspended cart.

## Suspended carts

- Suspended carts are device-local drafts, non-financial, resumable, and never synced as sales.
- Resuming must re-validate prices per policy (documented decision: hold price vs re-price → ADR).
- Deleting a suspended cart is not a cancellation of a sale (there is no sale yet).

## Returns and cancellations

- A completed sale is **never edited or deleted**. Correction = new records:
  - **Return**: reversing lines referencing the original sale line ids, with its own payments.
  - **Cancellation**: only legal *before* completion, i.e. it is just discarding a draft.
- Returns must be quantity-bounded by the original line's remaining returnable quantity.
- A return produces reversing stock movements and reversing receivable/payment entries.

## Immutability

- Stored sale rows are append-only. No `UPDATE` on `sales.total`, `sale_lines.qty`, payments or
  stock movements after commit. Corrections are new records with `reversal_of`/`original_id`.
- Every sale row carries: `tenant_id`, `device_id`, `sequence`, `idempotency_key`, `currency`,
  `created_at_device`, `status`.

## Atomicity

- One transaction per sale commit; no network call inside it.
- If the receipt printer fails, the sale still stands (printing is a retriable side effect).
- If the outbox insert fails, the whole transaction fails — never commit a sale without its outbox row.

## Verification

1. Totals re-derivable from stored line inputs + discount records + tax policy (round-trip test).
2. Sum of payment rows equals `grand_total` (or documented credit balance).
3. Double-tap on "complete sale" produces exactly one sale (idempotency + UI guard).
4. Return of 2 of 3 units leaves 1 returnable and the ledger reconciles.
5. Cancelled checkout leaves zero sale rows and zero stock movements.
6. Airplane mode: sale completes, prints (or queues print), and syncs later.

Pair with `mobile-quality-assurance` for scenario coverage and `test-driven-development` for the
money-path tests.

## Delegation

`financial-integrity` (rounding, tax, cost, receivables) · `inventory-engine` (movement semantics) ·
`barcode-scanner` (line source) · `native-hardware-integration` (receipt printer) ·
`turkey-compliance` (document type, fiscal boundaries) · `offline-sync-engine` (durability).

## Red flags

- Computing totals in a React component or with `number` floats.
- Editing a completed sale to "fix" a mistake.
- Treating the card terminal response as proof of settlement in our DB without a recorded reference.
- Sending the sale to the server before committing locally.
- Applying a percentage discount to an already-discounted amount without a documented rule.
