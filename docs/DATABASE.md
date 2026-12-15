# DATABASE

**Status:** Fast-track MVP. Implements `05-database-integrity.md`; ADR 0002 (scale 3), 0003 (sync), 0004 (migrations), 0005 (valuation).

## 1. Two databases, one contract

| Store | Truth for | Never |
| --- | --- | --- |
| SQLite (device) | its own committed operations, offline queue, catalog cache | authoritative for other devices |
| Postgres (Supabase) | cross-device/tenant state, RLS, reporting | authoritative for an unsynced local sale |

Both share one logical model; SQLite is a subset with sync metadata.

## 2. Conventions (both engines)

- PKs: client-generated **UUID v7** text (sortable, non-guessable, offline-safe).
- `tenant_id TEXT NOT NULL` on every tenant table; leading column of every index and unique key.
- Money: `INTEGER` minor units + `currency TEXT` (ISO-4217). Quantity: `INTEGER` scale 3.
- Timestamps: `INTEGER` epoch ms (`created_at_device`; `server_received_at` server-side).
- Booleans: `INTEGER` 0/1 (SQLite), `BOOLEAN` (Postgres).
- Enums: `TEXT` + `CHECK` (no free text).
- Facts append-only; corrections are reversing rows via `reversal_of`.

## 3. Server schema (Postgres)

```text
tenants            id, name, currency, created_at, owner_user_id
memberships        id, tenant_id, user_id, role(owner|manager|cashier), created_at
                   UNIQUE(tenant_id, user_id)
locations          id, tenant_id, name, is_default
categories         id, tenant_id, name, archived_at
products           id, tenant_id, name, sku, barcode, category_id, unit,
                   purchase_price_minor, sale_price_minor, tax_rate_bp, tax_inclusive,
                   min_stock_milli, photo_url, archived_at, updated_at
                   UNIQUE(tenant_id, barcode) where barcode is not null
variants           id, tenant_id, product_id, name, attributes_json     (MVP: 1 default variant)
stock_movements    id, tenant_id, location_id, variant_id, quantity_delta_milli,
                   movement_type, reference_type, reference_id, unit_cost_minor,
                   occurred_at_device, device_id, idempotency_key, created_at
                   UNIQUE(tenant_id, idempotency_key)
stock_balances     tenant_id, location_id, variant_id, quantity_milli, avg_cost_minor, updated_at
                   PK(tenant_id, location_id, variant_id)
sales              id, tenant_id, location_id, device_id, sequence_no, status,
                   subtotal_minor, discount_total_minor, tax_total_minor, grand_total_minor,
                   paid_total_minor, change_minor, currency, customer_id,
                   idempotency_key, created_at_device, server_received_at
                   UNIQUE(tenant_id, idempotency_key)
sale_lines         id, tenant_id, sale_id, variant_id, quantity_milli, unit_price_minor,
                   line_discount_minor, tax_rate_bp, tax_minor, line_total_minor,
                   unit_cost_snapshot_minor, returned_quantity_milli
payments           id, tenant_id, sale_id, kind(cash|card|transfer|credit), amount_minor,
                   reference, created_at_device
returns            id, tenant_id, sale_id(reversal_of), reason, created_at_device, idempotency_key
return_lines       id, tenant_id, return_id, sale_line_id, quantity_milli, amount_minor
suppliers          id, tenant_id, name, phone, email, note, archived_at
supplier_products  tenant_id, supplier_id, variant_id, last_purchase_price_minor, PK(...)
purchase_orders    id, tenant_id, supplier_id, status(draft|ordered|received|cancelled), ordered_at
purchase_order_lines id, tenant_id, purchase_order_id, variant_id, quantity_milli, unit_price_minor
supplier_payments  id, tenant_id, supplier_id, amount_minor, kind, reference, paid_at
customers          id, tenant_id, name, phone, note, archived_at
receivables        id, tenant_id, customer_id, sale_id, amount_minor, paid_minor, due_at
customer_payments  id, tenant_id, customer_id, receivable_id, amount_minor, paid_at
cash_movements     id, tenant_id, location_id,
                   kind(opening|cash_in|cash_out|payout|sale_cash|refund_cash),
                   amount_minor, reference_type, reference_id, occurred_at_device
expenses           id, tenant_id, category, amount_minor, note, spent_at
outbox_processed   idempotency_key, tenant_id, entity_type, processed_at  (server dedupe ledger)
audit_log          id, tenant_id, actor_user_id, action, entity_type, entity_id, summary, created_at
```

Every table: RLS enabled, four policies, `WITH CHECK` on UPDATE preserving `tenant_id`, composite FK
including `tenant_id`.

## 4. Indexes (server)

`(tenant_id, barcode)` · `(tenant_id, sku)` · `(tenant_id, sale_id)` on lines/payments ·
`(tenant_id, variant_id, occurred_at_device)` on movements · `(tenant_id, created_at_device)` on sales ·
`(tenant_id, status)` on POs · unique `outbox_processed(idempotency_key)`.

## 5. Local SQLite schema (device)

Mirror of the tenant-owned tables above **plus**:

```text
outbox             id, idempotency_key UNIQUE, entity_type, entity_id, operation, payload_json,
                   tenant_id, device_id, created_at_device, attempt_count, next_attempt_at,
                   last_error, state(pending|in_flight|failed|dead)
sync_cursor        tenant_id, entity_type, cursor_value, updated_at   PK(tenant_id, entity_type)
migration_state    id, version, applied_at, checksum
device_meta        key, value            (device_id, schema_version, last_backup_at)
stock_counts       id, tenant_id, location_id, status, started_at_device, posted_at_device
stock_count_lines  id, tenant_id, stock_count_id, variant_id, counted_quantity_milli,
                   system_quantity_milli
```

Local only: no RLS (one tenant per device), but sign-out purges tenant rows.

## 6. Transaction boundaries

| Operation | One transaction contains |
| --- | --- |
| Complete sale | sale + lines + payments + movements + balance update + outbox rows |
| Receiving goods | PO status + movements + balances + avg cost + outbox |
| Stock count | count lines + variance movements + balances + outbox |
| Return | return + lines + reversing movements + reversing payment + outbox |
| Supplier payment | payment row + payable recompute + outbox |

No network, navigation or printing inside any of these.

## 7. Migration policy

- SQLite: append-only, additive-first, controlled startup run (ADR 0004), pre-migration backup,
  forward repair only. Never edit an applied migration.
- Postgres: `supabase migration new` → reviewed SQL → `supabase db diff`; no ad-hoc DDL.
- Destructive change = ADR + owner approval.

## 8. Integrity checks

`PRAGMA foreign_key_check` after migration · balance = Σ movements · `sum(payments) == grand_total` ·
no orphan lines · `EXPLAIN QUERY PLAN` on barcode lookup and sale-line reads.

## 9. Derivation rules (authoritative)

- `stock_balances.quantity_milli` = Σ `stock_movements.quantity_delta_milli` for the same
  (tenant, location, variant). Recomputed and asserted in tests.
- `sales.grand_total_minor` = Σ `sale_lines.line_total_minor` + `tax_total_minor` (per ADR 0001).
- `sales.paid_total_minor` = Σ `payments.amount_minor`.
- `receivables.paid_minor` = Σ `customer_payments.amount_minor` for that receivable.
- Supplier payable = Σ received PO line totals − Σ `supplier_payments.amount_minor`.
- `avg_cost_minor` updated only by inbound movements, using moving weighted average (ADR 0005);
  outbound movements snapshot the current average into `unit_cost_minor`.

