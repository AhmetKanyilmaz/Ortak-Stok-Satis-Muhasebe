-- FT-04: Inventory Balances, Stock Movements Ledger, Immutable Sales, Sale Items & Payments

-- ---------------------------------------------------------------------------
-- 1. Immutability triggers for financial & stock facts
-- ---------------------------------------------------------------------------

create or replace function public.prevent_completed_sale_mutation()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.organization_id is distinct from old.organization_id then
    raise exception 'TENANT_IMMUTABLE: organization_id cannot be reassigned'
      using errcode = '42501';
  end if;

  if new.sale_number is distinct from old.sale_number
     or new.subtotal_minor is distinct from old.subtotal_minor
     or new.discount_minor is distinct from old.discount_minor
     or new.total_minor is distinct from old.total_minor
     or new.payment_method is distinct from old.payment_method
     or new.paid_minor is distinct from old.paid_minor
     or new.change_minor is distinct from old.change_minor
     or new.created_at is distinct from old.created_at then
    raise exception 'SALE_IMMUTABLE: completed sale financial fields cannot be modified'
      using errcode = '42501';
  end if;

  if old.status = 'returned' and new.status is distinct from old.status then
    raise exception 'SALE_IMMUTABLE: returned sale status is terminal'
      using errcode = '42501';
  end if;

  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Inventory Balances & Append-Only Stock Movements
-- ---------------------------------------------------------------------------

create table if not exists public.inventory_balances (
  organization_id uuid not null references public.organizations(id) on delete cascade,
  product_id uuid not null,
  current_stock_milli bigint not null default 0,
  avg_cost_minor bigint not null default 0 check (avg_cost_minor >= 0),
  updated_at timestamptz not null default now(),
  primary key (organization_id, product_id),
  constraint inventory_balances_org_product_fk
    foreign key (organization_id, product_id)
    references public.products(organization_id, id)
    on delete cascade
);

drop trigger if exists trg_inventory_balances_updated_at on public.inventory_balances;
create trigger trg_inventory_balances_updated_at
before update on public.inventory_balances
for each row execute function public.set_updated_at();

drop trigger if exists trg_inventory_balances_tenant_immutable on public.inventory_balances;
create trigger trg_inventory_balances_tenant_immutable
before update on public.inventory_balances
for each row execute function public.prevent_tenant_reassignment();

create table if not exists public.stock_movements (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  product_id uuid not null,
  movement_type text not null check (
    movement_type in ('stock_in', 'stock_out', 'adjustment', 'count', 'sale', 'sale_return')
  ),
  quantity_delta_milli bigint not null,
  unit_cost_minor bigint not null default 0 check (unit_cost_minor >= 0),
  reference_type text,
  reference_id text,
  note text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint stock_movements_org_product_fk
    foreign key (organization_id, product_id)
    references public.products(organization_id, id)
    on delete cascade
);

create index if not exists idx_stock_movements_org_product_created
  on public.stock_movements (organization_id, product_id, created_at desc);

create index if not exists idx_stock_movements_org_created
  on public.stock_movements (organization_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 3. Sales, Sale Items & Sale Payments
-- ---------------------------------------------------------------------------

create table if not exists public.sales (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  sale_number text not null check (char_length(btrim(sale_number)) between 1 and 64),
  status text not null default 'completed' check (
    status in ('completed', 'partially_returned', 'returned')
  ),
  subtotal_minor bigint not null check (subtotal_minor >= 0),
  discount_minor bigint not null default 0 check (discount_minor >= 0),
  total_minor bigint not null check (total_minor >= 0),
  payment_method text not null check (
    payment_method in ('cash', 'card', 'credit', 'mixed')
  ),
  paid_minor bigint not null default 0 check (paid_minor >= 0),
  change_minor bigint not null default 0 check (change_minor >= 0),
  customer_name text,
  note text,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint sales_org_id_unique unique (organization_id, id),
  constraint sales_org_sale_number_unique unique (organization_id, sale_number)
);

create index if not exists idx_sales_org_created
  on public.sales (organization_id, created_at desc);

drop trigger if exists trg_sales_immutable on public.sales;
create trigger trg_sales_immutable
before update on public.sales
for each row execute function public.prevent_completed_sale_mutation();

create table if not exists public.sale_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  sale_id uuid not null,
  product_id uuid not null,
  product_name_snapshot text not null check (char_length(btrim(product_name_snapshot)) between 1 and 180),
  quantity_milli bigint not null check (quantity_milli > 0),
  unit_price_minor bigint not null check (unit_price_minor >= 0),
  unit_cost_snapshot_minor bigint not null default 0 check (unit_cost_snapshot_minor >= 0),
  discount_minor bigint not null default 0 check (discount_minor >= 0),
  line_total_minor bigint not null check (line_total_minor >= 0),
  vat_rate_percent integer not null default 20 check (vat_rate_percent in (0, 1, 10, 20)),
  constraint sale_items_org_sale_fk
    foreign key (organization_id, sale_id)
    references public.sales(organization_id, id)
    on delete cascade,
  constraint sale_items_org_product_fk
    foreign key (organization_id, product_id)
    references public.products(organization_id, id)
    on delete restrict
);

create index if not exists idx_sale_items_org_sale
  on public.sale_items (organization_id, sale_id);

create table if not exists public.sale_payments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  sale_id uuid not null,
  method text not null check (method in ('cash', 'card', 'credit')),
  amount_minor bigint not null check (amount_minor > 0),
  created_at timestamptz not null default now(),
  constraint sale_payments_org_sale_fk
    foreign key (organization_id, sale_id)
    references public.sales(organization_id, id)
    on delete cascade
);

create index if not exists idx_sale_payments_org_sale
  on public.sale_payments (organization_id, sale_id);

-- ---------------------------------------------------------------------------
-- 4. Row Level Security (strict 4-verb policies + append-only enforcement)
-- ---------------------------------------------------------------------------

alter table public.inventory_balances enable row level security;
alter table public.inventory_balances force row level security;

drop policy if exists inventory_balances_select_member on public.inventory_balances;
create policy inventory_balances_select_member
  on public.inventory_balances for select to authenticated
  using (public.is_active_org_member(organization_id));

drop policy if exists inventory_balances_insert_member on public.inventory_balances;
create policy inventory_balances_insert_member
  on public.inventory_balances for insert to authenticated
  with check (public.is_active_org_member(organization_id));

drop policy if exists inventory_balances_update_member on public.inventory_balances;
create policy inventory_balances_update_member
  on public.inventory_balances for update to authenticated
  using (public.is_active_org_member(organization_id))
  with check (public.is_active_org_member(organization_id));

drop policy if exists inventory_balances_delete_deny on public.inventory_balances;
create policy inventory_balances_delete_deny
  on public.inventory_balances for delete to authenticated
  using (false);

alter table public.stock_movements enable row level security;
alter table public.stock_movements force row level security;

drop policy if exists stock_movements_select_member on public.stock_movements;
create policy stock_movements_select_member
  on public.stock_movements for select to authenticated
  using (public.is_active_org_member(organization_id));

drop policy if exists stock_movements_insert_member on public.stock_movements;
create policy stock_movements_insert_member
  on public.stock_movements for insert to authenticated
  with check (public.is_active_org_member(organization_id));

drop policy if exists stock_movements_update_deny on public.stock_movements;
create policy stock_movements_update_deny
  on public.stock_movements for update to authenticated
  using (false) with check (false);

drop policy if exists stock_movements_delete_deny on public.stock_movements;
create policy stock_movements_delete_deny
  on public.stock_movements for delete to authenticated
  using (false);

alter table public.sales enable row level security;
alter table public.sales force row level security;

drop policy if exists sales_select_member on public.sales;
create policy sales_select_member
  on public.sales for select to authenticated
  using (public.is_active_org_member(organization_id));

drop policy if exists sales_insert_member on public.sales;
create policy sales_insert_member
  on public.sales for insert to authenticated
  with check (public.is_active_org_member(organization_id));

drop policy if exists sales_update_member on public.sales;
create policy sales_update_member
  on public.sales for update to authenticated
  using (public.is_active_org_member(organization_id))
  with check (public.is_active_org_member(organization_id));

drop policy if exists sales_delete_deny on public.sales;
create policy sales_delete_deny
  on public.sales for delete to authenticated
  using (false);

alter table public.sale_items enable row level security;
alter table public.sale_items force row level security;

drop policy if exists sale_items_select_member on public.sale_items;
create policy sale_items_select_member
  on public.sale_items for select to authenticated
  using (public.is_active_org_member(organization_id));

drop policy if exists sale_items_insert_member on public.sale_items;
create policy sale_items_insert_member
  on public.sale_items for insert to authenticated
  with check (public.is_active_org_member(organization_id));

drop policy if exists sale_items_update_deny on public.sale_items;
create policy sale_items_update_deny
  on public.sale_items for update to authenticated
  using (false) with check (false);

drop policy if exists sale_items_delete_deny on public.sale_items;
create policy sale_items_delete_deny
  on public.sale_items for delete to authenticated
  using (false);

alter table public.sale_payments enable row level security;
alter table public.sale_payments force row level security;

drop policy if exists sale_payments_select_member on public.sale_payments;
create policy sale_payments_select_member
  on public.sale_payments for select to authenticated
  using (public.is_active_org_member(organization_id));

drop policy if exists sale_payments_insert_member on public.sale_payments;
create policy sale_payments_insert_member
  on public.sale_payments for insert to authenticated
  with check (public.is_active_org_member(organization_id));

drop policy if exists sale_payments_update_deny on public.sale_payments;
create policy sale_payments_update_deny
  on public.sale_payments for update to authenticated
  using (false) with check (false);

drop policy if exists sale_payments_delete_deny on public.sale_payments;
create policy sale_payments_delete_deny
  on public.sale_payments for delete to authenticated
  using (false);
