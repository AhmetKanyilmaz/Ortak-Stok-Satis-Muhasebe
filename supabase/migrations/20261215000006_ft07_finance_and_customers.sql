-- FT-07: Customers, Customer Collections (Receivables), Finance Entries & Sales customer_id

-- ---------------------------------------------------------------------------
-- 1. Customers, Collections & Finance Entries
-- ---------------------------------------------------------------------------

create table if not exists public.customers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 160),
  phone text,
  note text,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint customers_org_id_unique unique (organization_id, id)
);

create index if not exists idx_customers_org_archived_name
  on public.customers (organization_id, is_archived, name);

drop trigger if exists trg_customers_updated_at on public.customers;
create trigger trg_customers_updated_at
before update on public.customers
for each row execute function public.set_updated_at();

drop trigger if exists trg_customers_tenant_immutable on public.customers;
create trigger trg_customers_tenant_immutable
before update on public.customers
for each row execute function public.prevent_tenant_reassignment();

alter table public.sales
  add column if not exists customer_id uuid;

do $$
begin
  if not exists (
    select 1
    from pg_constraint
    where conname = 'sales_org_customer_fk'
  ) then
    alter table public.sales
      add constraint sales_org_customer_fk
      foreign key (organization_id, customer_id)
      references public.customers(organization_id, id)
      on delete set null;
  end if;
end $$;

create index if not exists idx_sales_org_customer
  on public.sales (organization_id, customer_id);

create table if not exists public.customer_collections (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  customer_id uuid not null,
  sale_id uuid,
  amount_minor bigint not null check (amount_minor > 0),
  method text not null check (method in ('cash', 'card', 'bank_transfer')),
  note text,
  collected_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint customer_collections_org_customer_fk
    foreign key (organization_id, customer_id)
    references public.customers(organization_id, id)
    on delete restrict,
  constraint customer_collections_org_sale_fk
    foreign key (organization_id, sale_id)
    references public.sales(organization_id, id)
    on delete set null
);

create index if not exists idx_customer_collections_org_customer_collected
  on public.customer_collections (organization_id, customer_id, collected_at desc);

create table if not exists public.finance_entries (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  entry_type text not null check (entry_type in ('income', 'expense')),
  category text not null check (char_length(btrim(category)) between 1 and 80),
  amount_minor bigint not null check (amount_minor > 0),
  method text not null check (method in ('cash', 'card', 'bank_transfer')),
  note text,
  occurred_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists idx_finance_entries_org_occurred
  on public.finance_entries (organization_id, occurred_at desc);

-- ---------------------------------------------------------------------------
-- 2. Row Level Security (strict 4-verb policies + append-only protections)
-- ---------------------------------------------------------------------------

alter table public.customers enable row level security;
alter table public.customers force row level security;

drop policy if exists customers_select_member on public.customers;
create policy customers_select_member
  on public.customers for select to authenticated
  using (public.is_active_org_member(organization_id));

drop policy if exists customers_insert_member on public.customers;
create policy customers_insert_member
  on public.customers for insert to authenticated
  with check (public.is_active_org_member(organization_id));

drop policy if exists customers_update_member on public.customers;
create policy customers_update_member
  on public.customers for update to authenticated
  using (public.is_active_org_member(organization_id))
  with check (public.is_active_org_member(organization_id));

drop policy if exists customers_delete_owner on public.customers;
create policy customers_delete_owner
  on public.customers for delete to authenticated
  using (public.has_active_org_role(organization_id, array['owner']));

alter table public.customer_collections enable row level security;
alter table public.customer_collections force row level security;

drop policy if exists customer_collections_select_member on public.customer_collections;
create policy customer_collections_select_member
  on public.customer_collections for select to authenticated
  using (public.is_active_org_member(organization_id));

drop policy if exists customer_collections_insert_member on public.customer_collections;
create policy customer_collections_insert_member
  on public.customer_collections for insert to authenticated
  with check (public.is_active_org_member(organization_id));

drop policy if exists customer_collections_update_deny on public.customer_collections;
create policy customer_collections_update_deny
  on public.customer_collections for update to authenticated
  using (false) with check (false);

drop policy if exists customer_collections_delete_deny on public.customer_collections;
create policy customer_collections_delete_deny
  on public.customer_collections for delete to authenticated
  using (false);

alter table public.finance_entries enable row level security;
alter table public.finance_entries force row level security;

drop policy if exists finance_entries_select_member on public.finance_entries;
create policy finance_entries_select_member
  on public.finance_entries for select to authenticated
  using (public.is_active_org_member(organization_id));

drop policy if exists finance_entries_insert_member on public.finance_entries;
create policy finance_entries_insert_member
  on public.finance_entries for insert to authenticated
  with check (public.is_active_org_member(organization_id));

drop policy if exists finance_entries_update_deny on public.finance_entries;
create policy finance_entries_update_deny
  on public.finance_entries for update to authenticated
  using (false) with check (false);

drop policy if exists finance_entries_delete_deny on public.finance_entries;
create policy finance_entries_delete_deny
  on public.finance_entries for delete to authenticated
  using (false);

-- ---------------------------------------------------------------------------
-- 3. Extend apply_sync_operation RPC for FT-07 operations + sale.customer_id
-- ---------------------------------------------------------------------------

create or replace function public.apply_sync_operation(
  p_operation_id uuid,
  p_organization_id uuid,
  p_operation_type text,
  p_payload jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_op_id text := p_operation_id::text;
  v_elem jsonb;
  v_now_ms bigint;
  v_ts timestamptz;
  v_product_name text;
  v_sale_id uuid;
  v_po_id uuid;
  v_supplier_id uuid;
  v_product_id uuid;
  v_qty bigint;
  v_cost bigint;
  v_stock bigint;
  v_avg_cost bigint;
  v_next_avg bigint;
begin
  if v_user_id is null or not public.is_active_org_member(p_organization_id) then
    raise exception 'FORBIDDEN: active organization membership required'
      using errcode = '42501';
  end if;

  if p_operation_id is null or p_organization_id is null or nullif(btrim(coalesce(p_operation_type, '')), '') is null then
    return jsonb_build_object(
      'status', 'conflict',
      'code', 'INVALID_ENVELOPE',
      'message', 'operation_id, organization_id ve operation_type zorunludur.'
    );
  end if;

  if exists (
    select 1
    from public.processed_operations po
    where po.organization_id = p_organization_id
      and po.operation_id = v_op_id
  ) then
    return jsonb_build_object(
      'status', 'already_processed',
      'operation_id', p_operation_id
    );
  end if;

  begin
    case p_operation_type
      when 'category.upsert' then
        insert into public.categories (id, organization_id, name, sort_order, is_archived)
        values (
          (p_payload ->> 'id')::uuid,
          p_organization_id,
          btrim(p_payload ->> 'name'),
          coalesce((p_payload ->> 'sortOrder')::integer, 0),
          coalesce((p_payload ->> 'isArchived')::boolean, false)
        )
        on conflict (id) do update
          set name = excluded.name,
              sort_order = excluded.sort_order,
              is_archived = excluded.is_archived,
              updated_at = now()
          where public.categories.organization_id = p_organization_id;

      when 'category.archive' then
        update public.categories
          set is_archived = coalesce((p_payload ->> 'isArchived')::boolean, true),
              updated_at = now()
          where organization_id = p_organization_id
            and id = (p_payload ->> 'id')::uuid;

      when 'product.upsert' then
        insert into public.products (
          id, organization_id, category_id, name, barcode, sku,
          purchase_price_minor, sale_price_minor, vat_rate_percent,
          unit, min_stock_milli, image_uri, is_archived
        )
        values (
          (p_payload ->> 'id')::uuid,
          p_organization_id,
          nullif(p_payload ->> 'categoryId', '')::uuid,
          btrim(p_payload ->> 'name'),
          nullif(p_payload ->> 'barcode', ''),
          nullif(p_payload ->> 'sku', ''),
          coalesce((p_payload ->> 'purchasePriceMinor')::bigint, 0),
          coalesce((p_payload ->> 'salePriceMinor')::bigint, 0),
          coalesce((p_payload ->> 'vatRatePercent')::integer, 20),
          coalesce(nullif(p_payload ->> 'unit', ''), 'piece'),
          coalesce((p_payload ->> 'minStockMilli')::bigint, 0),
          nullif(p_payload ->> 'imageUri', ''),
          coalesce((p_payload ->> 'isArchived')::boolean, false)
        )
        on conflict (id) do update
          set category_id = excluded.category_id,
              name = excluded.name,
              barcode = excluded.barcode,
              sku = excluded.sku,
              purchase_price_minor = excluded.purchase_price_minor,
              sale_price_minor = excluded.sale_price_minor,
              vat_rate_percent = excluded.vat_rate_percent,
              unit = excluded.unit,
              min_stock_milli = excluded.min_stock_milli,
              image_uri = excluded.image_uri,
              is_archived = excluded.is_archived,
              updated_at = now()
          where public.products.organization_id = p_organization_id;

      when 'product.archive' then
        update public.products
          set is_archived = coalesce((p_payload ->> 'isArchived')::boolean, true),
              updated_at = now()
          where organization_id = p_organization_id
            and id = (p_payload ->> 'id')::uuid;

      when 'stock.movement' then
        v_product_id := (p_payload ->> 'productId')::uuid;
        v_qty := (p_payload ->> 'quantityDeltaMilli')::bigint;
        v_cost := coalesce((p_payload ->> 'unitCostMinor')::bigint, 0);

        insert into public.stock_movements (
          id, organization_id, product_id, movement_type,
          quantity_delta_milli, unit_cost_minor, reference_type,
          reference_id, note, created_by
        )
        values (
          (p_payload ->> 'id')::uuid,
          p_organization_id,
          v_product_id,
          p_payload ->> 'movementType',
          v_qty,
          v_cost,
          'sync',
          v_op_id,
          nullif(p_payload ->> 'note', ''),
          v_user_id
        )
        on conflict (id) do nothing;

        select current_stock_milli, avg_cost_minor
          into v_stock, v_avg_cost
          from public.inventory_balances
          where organization_id = p_organization_id
            and product_id = v_product_id;

        v_stock := coalesce(v_stock, 0);
        v_avg_cost := coalesce(v_avg_cost, 0);

        if (p_payload ->> 'movementType') = 'stock_in' and v_qty > 0 then
          if v_stock <= 0 then
            v_next_avg := v_cost;
          else
            v_next_avg := floor(((v_stock::numeric * v_avg_cost::numeric) + (v_qty::numeric * v_cost::numeric)) / (v_stock + v_qty)::numeric + 0.5)::bigint;
          end if;
        else
          v_next_avg := v_avg_cost;
        end if;

        insert into public.inventory_balances (
          organization_id, product_id, current_stock_milli, avg_cost_minor
        )
        values (p_organization_id, v_product_id, v_stock + v_qty, v_next_avg)
        on conflict (organization_id, product_id) do update
          set current_stock_milli = excluded.current_stock_milli,
              avg_cost_minor = excluded.avg_cost_minor,
              updated_at = now();

      when 'sale.create' then
        v_sale_id := (p_payload -> 'sale' ->> 'id')::uuid;
        v_now_ms := (p_payload -> 'sale' ->> 'createdAt')::bigint;
        v_ts := coalesce(to_timestamp(v_now_ms / 1000.0), now());

        insert into public.sales (
          id, organization_id, sale_number, status,
          subtotal_minor, discount_minor, total_minor,
          payment_method, paid_minor, change_minor,
          customer_id, customer_name, created_by, created_at
        )
        values (
          v_sale_id,
          p_organization_id,
          p_payload -> 'sale' ->> 'saleNumber',
          'completed',
          (p_payload -> 'sale' ->> 'subtotalMinor')::bigint,
          coalesce((p_payload -> 'sale' ->> 'discountMinor')::bigint, 0),
          (p_payload -> 'sale' ->> 'totalMinor')::bigint,
          p_payload -> 'sale' ->> 'paymentMethod',
          coalesce((p_payload -> 'sale' ->> 'paidMinor')::bigint, 0),
          coalesce((p_payload -> 'sale' ->> 'changeMinor')::bigint, 0),
          nullif(p_payload -> 'sale' ->> 'customerId', '')::uuid,
          nullif(p_payload -> 'sale' ->> 'customerName', ''),
          v_user_id,
          v_ts
        )
        on conflict (id) do nothing;

        for v_elem in select * from jsonb_array_elements(coalesce(p_payload -> 'items', '[]'::jsonb)) loop
          v_product_id := (v_elem ->> 'productId')::uuid;
          select p.name into v_product_name
            from public.products p
            where p.organization_id = p_organization_id and p.id = v_product_id;

          insert into public.sale_items (
            id, organization_id, sale_id, product_id, product_name_snapshot,
            quantity_milli, unit_price_minor, unit_cost_snapshot_minor,
            discount_minor, line_total_minor, vat_rate_percent
          )
          values (
            (v_elem ->> 'id')::uuid,
            p_organization_id,
            v_sale_id,
            v_product_id,
            coalesce(nullif(v_elem ->> 'productNameSnapshot', ''), v_product_name, 'Ürün'),
            (v_elem ->> 'quantityMilli')::bigint,
            (v_elem ->> 'unitPriceMinor')::bigint,
            coalesce((v_elem ->> 'unitCostSnapshotMinor')::bigint, 0),
            coalesce((v_elem ->> 'discountMinor')::bigint, 0),
            (v_elem ->> 'lineTotalMinor')::bigint,
            coalesce((v_elem ->> 'vatRatePercent')::integer, 20)
          )
          on conflict (id) do nothing;
        end loop;

        for v_elem in select * from jsonb_array_elements(coalesce(p_payload -> 'payments', '[]'::jsonb)) loop
          insert into public.sale_payments (
            organization_id, sale_id, method, amount_minor, created_at
          )
          values (
            p_organization_id,
            v_sale_id,
            v_elem ->> 'method',
            (v_elem ->> 'amountMinor')::bigint,
            v_ts
          );
        end loop;

        for v_elem in select * from jsonb_array_elements(coalesce(p_payload -> 'movements', '[]'::jsonb)) loop
          v_product_id := (v_elem ->> 'productId')::uuid;
          v_qty := (v_elem ->> 'quantityDeltaMilli')::bigint;
          v_cost := coalesce((v_elem ->> 'unitCostMinor')::bigint, 0);

          insert into public.stock_movements (
            id, organization_id, product_id, movement_type,
            quantity_delta_milli, unit_cost_minor, reference_type,
            reference_id, note, created_by, created_at
          )
          values (
            (v_elem ->> 'id')::uuid,
            p_organization_id,
            v_product_id,
            'sale',
            v_qty,
            v_cost,
            'sale',
            v_sale_id::text,
            p_payload -> 'sale' ->> 'saleNumber',
            v_user_id,
            v_ts
          )
          on conflict (id) do nothing;

          insert into public.inventory_balances (
            organization_id, product_id, current_stock_milli, avg_cost_minor
          )
          values (p_organization_id, v_product_id, v_qty, v_cost)
          on conflict (organization_id, product_id) do update
            set current_stock_milli = public.inventory_balances.current_stock_milli + v_qty,
                updated_at = now();
        end loop;

      when 'sale.return' then
        v_sale_id := (p_payload ->> 'saleId')::uuid;
        update public.sales
          set status = p_payload ->> 'status'
          where organization_id = p_organization_id
            and id = v_sale_id;

        for v_elem in select * from jsonb_array_elements(coalesce(p_payload -> 'returns', '[]'::jsonb)) loop
          v_product_id := (v_elem ->> 'productId')::uuid;
          v_qty := (v_elem ->> 'returnQuantityMilli')::bigint;

          insert into public.stock_movements (
            id, organization_id, product_id, movement_type,
            quantity_delta_milli, unit_cost_minor, reference_type,
            reference_id, note, created_by
          )
          values (
            (v_elem ->> 'movementId')::uuid,
            p_organization_id,
            v_product_id,
            'sale_return',
            v_qty,
            0,
            'sale_return',
            v_sale_id::text,
            nullif(p_payload ->> 'reason', ''),
            v_user_id
          )
          on conflict (id) do nothing;

          insert into public.inventory_balances (
            organization_id, product_id, current_stock_milli, avg_cost_minor
          )
          values (p_organization_id, v_product_id, v_qty, 0)
          on conflict (organization_id, product_id) do update
            set current_stock_milli = public.inventory_balances.current_stock_milli + v_qty,
                updated_at = now();
        end loop;

      when 'supplier.upsert' then
        insert into public.suppliers (
          id, organization_id, name, contact_name, phone, email,
          tax_number, address, note, is_archived
        )
        values (
          (p_payload ->> 'id')::uuid,
          p_organization_id,
          btrim(p_payload ->> 'name'),
          nullif(p_payload ->> 'contactName', ''),
          nullif(p_payload ->> 'phone', ''),
          nullif(p_payload ->> 'email', ''),
          nullif(p_payload ->> 'taxNumber', ''),
          nullif(p_payload ->> 'address', ''),
          nullif(p_payload ->> 'note', ''),
          coalesce((p_payload ->> 'isArchived')::boolean, false)
        )
        on conflict (id) do update
          set name = excluded.name,
              contact_name = excluded.contact_name,
              phone = excluded.phone,
              email = excluded.email,
              tax_number = excluded.tax_number,
              address = excluded.address,
              note = excluded.note,
              is_archived = excluded.is_archived,
              updated_at = now()
          where public.suppliers.organization_id = p_organization_id;

      when 'supplier.archive' then
        update public.suppliers
          set is_archived = coalesce((p_payload ->> 'isArchived')::boolean, true),
              updated_at = now()
          where organization_id = p_organization_id
            and id = (p_payload ->> 'id')::uuid;

      when 'product_supplier.upsert' then
        insert into public.product_suppliers (
          id, organization_id, product_id, supplier_id, supplier_sku,
          last_purchase_price_minor, lead_time_days, is_preferred
        )
        values (
          (p_payload ->> 'id')::uuid,
          p_organization_id,
          (p_payload ->> 'productId')::uuid,
          (p_payload ->> 'supplierId')::uuid,
          nullif(p_payload ->> 'supplierSku', ''),
          coalesce((p_payload ->> 'lastPurchasePriceMinor')::bigint, 0),
          nullif(p_payload ->> 'leadTimeDays', '')::integer,
          coalesce((p_payload ->> 'isPreferred')::boolean, false)
        )
        on conflict (organization_id, product_id, supplier_id) do update
          set supplier_sku = excluded.supplier_sku,
              last_purchase_price_minor = excluded.last_purchase_price_minor,
              lead_time_days = excluded.lead_time_days,
              is_preferred = excluded.is_preferred,
              updated_at = now();

      when 'purchase_order.create', 'purchase_order.upsert' then
        v_po_id := (p_payload -> 'order' ->> 'id')::uuid;
        insert into public.purchase_orders (
          id, organization_id, supplier_id, order_number, status,
          total_minor, ordered_at, created_by
        )
        values (
          v_po_id,
          p_organization_id,
          (p_payload -> 'order' ->> 'supplierId')::uuid,
          p_payload -> 'order' ->> 'orderNumber',
          coalesce(nullif(p_payload -> 'order' ->> 'status', ''), 'ordered'),
          coalesce((p_payload -> 'order' ->> 'totalMinor')::bigint, 0),
          now(),
          v_user_id
        )
        on conflict (id) do update
          set status = excluded.status,
              total_minor = excluded.total_minor,
              updated_at = now()
          where public.purchase_orders.organization_id = p_organization_id;

        for v_elem in select * from jsonb_array_elements(coalesce(p_payload -> 'items', '[]'::jsonb)) loop
          insert into public.purchase_order_items (
            id, organization_id, purchase_order_id, product_id,
            ordered_quantity_milli, received_quantity_milli, unit_cost_minor, line_total_minor
          )
          values (
            (v_elem ->> 'id')::uuid,
            p_organization_id,
            v_po_id,
            (v_elem ->> 'productId')::uuid,
            (v_elem ->> 'orderedQuantityMilli')::bigint,
            0,
            coalesce((v_elem ->> 'unitCostMinor')::bigint, 0),
            coalesce((v_elem ->> 'lineTotalMinor')::bigint, 0)
          )
          on conflict (id) do nothing;
        end loop;

      when 'purchase_order.receive' then
        v_po_id := (p_payload ->> 'purchaseOrderId')::uuid;
        v_supplier_id := (p_payload ->> 'supplierId')::uuid;

        for v_elem in select * from jsonb_array_elements(coalesce(p_payload -> 'lines', '[]'::jsonb)) loop
          v_product_id := (v_elem ->> 'productId')::uuid;
          v_qty := (v_elem ->> 'receivedQuantityMilli')::bigint;
          v_cost := (v_elem ->> 'unitCostMinor')::bigint;

          update public.purchase_order_items
            set received_quantity_milli = received_quantity_milli + v_qty,
                unit_cost_minor = v_cost
            where organization_id = p_organization_id
              and id = (v_elem ->> 'purchaseOrderItemId')::uuid;

          insert into public.stock_movements (
            id, organization_id, product_id, movement_type,
            quantity_delta_milli, unit_cost_minor, reference_type,
            reference_id, created_by
          )
          values (
            (v_elem ->> 'movementId')::uuid,
            p_organization_id,
            v_product_id,
            'stock_in',
            v_qty,
            v_cost,
            'purchase_order',
            v_po_id::text,
            v_user_id
          )
          on conflict (id) do nothing;

          select current_stock_milli, avg_cost_minor
            into v_stock, v_avg_cost
            from public.inventory_balances
            where organization_id = p_organization_id
              and product_id = v_product_id;
          v_stock := coalesce(v_stock, 0);
          v_avg_cost := coalesce(v_avg_cost, 0);

          if v_stock <= 0 then
            v_next_avg := v_cost;
          else
            v_next_avg := floor(((v_stock::numeric * v_avg_cost::numeric) + (v_qty::numeric * v_cost::numeric)) / (v_stock + v_qty)::numeric + 0.5)::bigint;
          end if;

          insert into public.inventory_balances (
            organization_id, product_id, current_stock_milli, avg_cost_minor
          )
          values (p_organization_id, v_product_id, v_stock + v_qty, v_next_avg)
          on conflict (organization_id, product_id) do update
            set current_stock_milli = excluded.current_stock_milli,
                avg_cost_minor = excluded.avg_cost_minor,
                updated_at = now();

          insert into public.product_suppliers (
            organization_id, product_id, supplier_id, last_purchase_price_minor
          )
          values (p_organization_id, v_product_id, v_supplier_id, v_cost)
          on conflict (organization_id, product_id, supplier_id) do update
            set last_purchase_price_minor = excluded.last_purchase_price_minor,
                updated_at = now();

          insert into public.purchase_price_history (
            id, organization_id, product_id, supplier_id, purchase_order_id,
            unit_cost_minor, quantity_milli
          )
          values (
            (v_elem ->> 'historyId')::uuid,
            p_organization_id,
            v_product_id,
            v_supplier_id,
            v_po_id,
            v_cost,
            v_qty
          )
          on conflict (id) do nothing;
        end loop;

        update public.purchase_orders
          set status = p_payload ->> 'status',
              received_at = case when (p_payload ->> 'status') = 'received' then now() else received_at end,
              updated_at = now()
          where organization_id = p_organization_id
            and id = v_po_id;

      when 'purchase_order.cancel' then
        update public.purchase_orders
          set status = 'cancelled',
              updated_at = now()
          where organization_id = p_organization_id
            and id = (p_payload ->> 'purchaseOrderId')::uuid;

      when 'supplier.payment' then
        insert into public.supplier_payments (
          id, organization_id, supplier_id, purchase_order_id,
          amount_minor, method, note, paid_at, created_by
        )
        values (
          (p_payload ->> 'id')::uuid,
          p_organization_id,
          (p_payload ->> 'supplierId')::uuid,
          nullif(p_payload ->> 'purchaseOrderId', '')::uuid,
          (p_payload ->> 'amountMinor')::bigint,
          p_payload ->> 'method',
          nullif(p_payload ->> 'note', ''),
          now(),
          v_user_id
        )
        on conflict (id) do nothing;

      when 'customer.upsert' then
        insert into public.customers (
          id, organization_id, name, phone, note, is_archived
        )
        values (
          (p_payload ->> 'id')::uuid,
          p_organization_id,
          btrim(p_payload ->> 'name'),
          nullif(p_payload ->> 'phone', ''),
          nullif(p_payload ->> 'note', ''),
          coalesce((p_payload ->> 'isArchived')::boolean, false)
        )
        on conflict (id) do update
          set name = excluded.name,
              phone = excluded.phone,
              note = excluded.note,
              is_archived = excluded.is_archived,
              updated_at = now()
          where public.customers.organization_id = p_organization_id;

      when 'customer.archive' then
        update public.customers
          set is_archived = coalesce((p_payload ->> 'isArchived')::boolean, true),
              updated_at = now()
          where organization_id = p_organization_id
            and id = (p_payload ->> 'id')::uuid;

      when 'customer.collection' then
        v_now_ms := (p_payload ->> 'collectedAt')::bigint;
        v_ts := coalesce(to_timestamp(v_now_ms / 1000.0), now());
        insert into public.customer_collections (
          id, organization_id, customer_id, sale_id,
          amount_minor, method, note, collected_at, created_by
        )
        values (
          (p_payload ->> 'id')::uuid,
          p_organization_id,
          (p_payload ->> 'customerId')::uuid,
          nullif(p_payload ->> 'saleId', '')::uuid,
          (p_payload ->> 'amountMinor')::bigint,
          p_payload ->> 'method',
          nullif(p_payload ->> 'note', ''),
          v_ts,
          v_user_id
        )
        on conflict (id) do nothing;

      when 'finance.entry' then
        v_now_ms := (p_payload ->> 'occurredAt')::bigint;
        v_ts := coalesce(to_timestamp(v_now_ms / 1000.0), now());
        insert into public.finance_entries (
          id, organization_id, entry_type, category,
          amount_minor, method, note, occurred_at, created_by
        )
        values (
          (p_payload ->> 'id')::uuid,
          p_organization_id,
          p_payload ->> 'entryType',
          btrim(p_payload ->> 'category'),
          (p_payload ->> 'amountMinor')::bigint,
          p_payload ->> 'method',
          nullif(p_payload ->> 'note', ''),
          v_ts,
          v_user_id
        )
        on conflict (id) do nothing;

      else
        return jsonb_build_object(
          'status', 'conflict',
          'code', 'UNSUPPORTED_OPERATION',
          'message', format('Desteklenmeyen işlem tipi: %s', p_operation_type)
        );
    end case;

    insert into public.processed_operations (
      operation_id, organization_id, operation_type
    )
    values (
      v_op_id, p_organization_id, p_operation_type
    );

    return jsonb_build_object(
      'status', 'applied',
      'operation_id', p_operation_id
    );
  exception
    when unique_violation or foreign_key_violation or check_violation or invalid_text_representation or not_null_violation then
      return jsonb_build_object(
        'status', 'conflict',
        'code', sqlstate,
        'message', sqlerrm
      );
  end;
end;
$$;
