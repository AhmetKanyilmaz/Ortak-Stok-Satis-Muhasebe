-- FT-05: Suppliers, Product-Supplier Links, Purchase Orders, Price History & Payments

-- ---------------------------------------------------------------------------
-- 1. Suppliers & Product-Supplier Mappings
-- ---------------------------------------------------------------------------

create table if not exists public.suppliers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 160),
  contact_name text,
  phone text,
  email text,
  tax_number text check (tax_number is null or tax_number ~ '^[0-9]{10,11}$'),
  address text,
  note text,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint suppliers_org_id_unique unique (organization_id, id)
);

create index if not exists idx_suppliers_org_archived_name
  on public.suppliers (organization_id, is_archived, name);

drop trigger if exists trg_suppliers_updated_at on public.suppliers;
create trigger trg_suppliers_updated_at
before update on public.suppliers
for each row execute function public.set_updated_at();

drop trigger if exists trg_suppliers_tenant_immutable on public.suppliers;
create trigger trg_suppliers_tenant_immutable
before update on public.suppliers
for each row execute function public.prevent_tenant_reassignment();

create table if not exists public.product_suppliers (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  product_id uuid not null,
  supplier_id uuid not null,
  supplier_sku text,
  last_purchase_price_minor bigint not null default 0 check (last_purchase_price_minor >= 0),
  lead_time_days integer check (lead_time_days is null or lead_time_days >= 0),
  is_preferred boolean not null default false,
  updated_at timestamptz not null default now(),
  constraint product_suppliers_org_product_supplier_unique
    unique (organization_id, product_id, supplier_id),
  constraint product_suppliers_org_product_fk
    foreign key (organization_id, product_id)
    references public.products(organization_id, id)
    on delete cascade,
  constraint product_suppliers_org_supplier_fk
    foreign key (organization_id, supplier_id)
    references public.suppliers(organization_id, id)
    on delete cascade
);

create index if not exists idx_product_suppliers_org_supplier
  on public.product_suppliers (organization_id, supplier_id);

drop trigger if exists trg_product_suppliers_updated_at on public.product_suppliers;
create trigger trg_product_suppliers_updated_at
before update on public.product_suppliers
for each row execute function public.set_updated_at();

drop trigger if exists trg_product_suppliers_tenant_immutable on public.product_suppliers;
create trigger trg_product_suppliers_tenant_immutable
before update on public.product_suppliers
for each row execute function public.prevent_tenant_reassignment();

-- ---------------------------------------------------------------------------
-- 2. Purchase Orders & Purchase Order Items
-- ---------------------------------------------------------------------------

create table if not exists public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  supplier_id uuid not null,
  order_number text not null check (char_length(btrim(order_number)) between 1 and 64),
  status text not null default 'ordered' check (
    status in ('draft', 'ordered', 'partially_received', 'received', 'cancelled')
  ),
  total_minor bigint not null default 0 check (total_minor >= 0),
  note text,
  ordered_at timestamptz,
  received_at timestamptz,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint purchase_orders_org_id_unique unique (organization_id, id),
  constraint purchase_orders_org_order_number_unique unique (organization_id, order_number),
  constraint purchase_orders_org_supplier_fk
    foreign key (organization_id, supplier_id)
    references public.suppliers(organization_id, id)
    on delete restrict
);

create index if not exists idx_purchase_orders_org_status_created
  on public.purchase_orders (organization_id, status, created_at desc);

create index if not exists idx_purchase_orders_org_supplier
  on public.purchase_orders (organization_id, supplier_id, created_at desc);

drop trigger if exists trg_purchase_orders_updated_at on public.purchase_orders;
create trigger trg_purchase_orders_updated_at
before update on public.purchase_orders
for each row execute function public.set_updated_at();

drop trigger if exists trg_purchase_orders_tenant_immutable on public.purchase_orders;
create trigger trg_purchase_orders_tenant_immutable
before update on public.purchase_orders
for each row execute function public.prevent_tenant_reassignment();

create table if not exists public.purchase_order_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  purchase_order_id uuid not null,
  product_id uuid not null,
  ordered_quantity_milli bigint not null check (ordered_quantity_milli > 0),
  received_quantity_milli bigint not null default 0 check (received_quantity_milli >= 0),
  unit_cost_minor bigint not null default 0 check (unit_cost_minor >= 0),
  line_total_minor bigint not null default 0 check (line_total_minor >= 0),
  constraint purchase_order_items_org_po_fk
    foreign key (organization_id, purchase_order_id)
    references public.purchase_orders(organization_id, id)
    on delete cascade,
  constraint purchase_order_items_org_product_fk
    foreign key (organization_id, product_id)
    references public.products(organization_id, id)
    on delete restrict
);

create index if not exists idx_purchase_order_items_org_po
  on public.purchase_order_items (organization_id, purchase_order_id);

-- ---------------------------------------------------------------------------
-- 3. Append-Only Purchase Price History & Supplier Payments
-- ---------------------------------------------------------------------------

create table if not exists public.purchase_price_history (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  product_id uuid not null,
  supplier_id uuid not null,
  purchase_order_id uuid,
  unit_cost_minor bigint not null check (unit_cost_minor >= 0),
  quantity_milli bigint not null check (quantity_milli > 0),
  recorded_at timestamptz not null default now(),
  constraint purchase_price_history_org_product_fk
    foreign key (organization_id, product_id)
    references public.products(organization_id, id)
    on delete cascade,
  constraint purchase_price_history_org_supplier_fk
    foreign key (organization_id, supplier_id)
    references public.suppliers(organization_id, id)
    on delete cascade,
  constraint purchase_price_history_org_po_fk
    foreign key (organization_id, purchase_order_id)
    references public.purchase_orders(organization_id, id)
    on delete set null
);

create index if not exists idx_purchase_price_history_org_prod_recorded
  on public.purchase_price_history (organization_id, product_id, recorded_at desc);

create table if not exists public.supplier_payments (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  supplier_id uuid not null,
  purchase_order_id uuid,
  amount_minor bigint not null check (amount_minor > 0),
  method text not null check (method in ('cash', 'bank_transfer', 'card', 'other')),
  note text,
  paid_at timestamptz not null default now(),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint supplier_payments_org_supplier_fk
    foreign key (organization_id, supplier_id)
    references public.suppliers(organization_id, id)
    on delete restrict,
  constraint supplier_payments_org_po_fk
    foreign key (organization_id, purchase_order_id)
    references public.purchase_orders(organization_id, id)
    on delete set null
);

create index if not exists idx_supplier_payments_org_supplier_paid
  on public.supplier_payments (organization_id, supplier_id, paid_at desc);

-- ---------------------------------------------------------------------------
-- 4. Row Level Security (strict 4-verb policies + append-only protections)
-- ---------------------------------------------------------------------------

alter table public.suppliers enable row level security;
alter table public.suppliers force row level security;

drop policy if exists suppliers_select_member on public.suppliers;
create policy suppliers_select_member
  on public.suppliers for select to authenticated
  using (public.is_active_org_member(organization_id));

drop policy if exists suppliers_insert_manager on public.suppliers;
create policy suppliers_insert_manager
  on public.suppliers for insert to authenticated
  with check (public.has_active_org_role(organization_id, array['owner', 'manager']));

drop policy if exists suppliers_update_manager on public.suppliers;
create policy suppliers_update_manager
  on public.suppliers for update to authenticated
  using (public.has_active_org_role(organization_id, array['owner', 'manager']))
  with check (public.has_active_org_role(organization_id, array['owner', 'manager']));

drop policy if exists suppliers_delete_owner on public.suppliers;
create policy suppliers_delete_owner
  on public.suppliers for delete to authenticated
  using (public.has_active_org_role(organization_id, array['owner']));

alter table public.product_suppliers enable row level security;
alter table public.product_suppliers force row level security;

drop policy if exists product_suppliers_select_member on public.product_suppliers;
create policy product_suppliers_select_member
  on public.product_suppliers for select to authenticated
  using (public.is_active_org_member(organization_id));

drop policy if exists product_suppliers_insert_manager on public.product_suppliers;
create policy product_suppliers_insert_manager
  on public.product_suppliers for insert to authenticated
  with check (public.has_active_org_role(organization_id, array['owner', 'manager']));

drop policy if exists product_suppliers_update_manager on public.product_suppliers;
create policy product_suppliers_update_manager
  on public.product_suppliers for update to authenticated
  using (public.has_active_org_role(organization_id, array['owner', 'manager']))
  with check (public.has_active_org_role(organization_id, array['owner', 'manager']));

drop policy if exists product_suppliers_delete_manager on public.product_suppliers;
create policy product_suppliers_delete_manager
  on public.product_suppliers for delete to authenticated
  using (public.has_active_org_role(organization_id, array['owner', 'manager']));

alter table public.purchase_orders enable row level security;
alter table public.purchase_orders force row level security;

drop policy if exists purchase_orders_select_member on public.purchase_orders;
create policy purchase_orders_select_member
  on public.purchase_orders for select to authenticated
  using (public.is_active_org_member(organization_id));

drop policy if exists purchase_orders_insert_manager on public.purchase_orders;
create policy purchase_orders_insert_manager
  on public.purchase_orders for insert to authenticated
  with check (public.has_active_org_role(organization_id, array['owner', 'manager']));

drop policy if exists purchase_orders_update_manager on public.purchase_orders;
create policy purchase_orders_update_manager
  on public.purchase_orders for update to authenticated
  using (public.has_active_org_role(organization_id, array['owner', 'manager']))
  with check (public.has_active_org_role(organization_id, array['owner', 'manager']));

drop policy if exists purchase_orders_delete_deny on public.purchase_orders;
create policy purchase_orders_delete_deny
  on public.purchase_orders for delete to authenticated
  using (false);

alter table public.purchase_order_items enable row level security;
alter table public.purchase_order_items force row level security;

drop policy if exists purchase_order_items_select_member on public.purchase_order_items;
create policy purchase_order_items_select_member
  on public.purchase_order_items for select to authenticated
  using (public.is_active_org_member(organization_id));

drop policy if exists purchase_order_items_insert_manager on public.purchase_order_items;
create policy purchase_order_items_insert_manager
  on public.purchase_order_items for insert to authenticated
  with check (public.has_active_org_role(organization_id, array['owner', 'manager']));

drop policy if exists purchase_order_items_update_manager on public.purchase_order_items;
create policy purchase_order_items_update_manager
  on public.purchase_order_items for update to authenticated
  using (public.has_active_org_role(organization_id, array['owner', 'manager']))
  with check (public.has_active_org_role(organization_id, array['owner', 'manager']));

drop policy if exists purchase_order_items_delete_deny on public.purchase_order_items;
create policy purchase_order_items_delete_deny
  on public.purchase_order_items for delete to authenticated
  using (false);

alter table public.purchase_price_history enable row level security;
alter table public.purchase_price_history force row level security;

drop policy if exists purchase_price_history_select_member on public.purchase_price_history;
create policy purchase_price_history_select_member
  on public.purchase_price_history for select to authenticated
  using (public.is_active_org_member(organization_id));

drop policy if exists purchase_price_history_insert_manager on public.purchase_price_history;
create policy purchase_price_history_insert_manager
  on public.purchase_price_history for insert to authenticated
  with check (public.has_active_org_role(organization_id, array['owner', 'manager']));

drop policy if exists purchase_price_history_update_deny on public.purchase_price_history;
create policy purchase_price_history_update_deny
  on public.purchase_price_history for update to authenticated
  using (false) with check (false);

drop policy if exists purchase_price_history_delete_deny on public.purchase_price_history;
create policy purchase_price_history_delete_deny
  on public.purchase_price_history for delete to authenticated
  using (false);

alter table public.supplier_payments enable row level security;
alter table public.supplier_payments force row level security;

drop policy if exists supplier_payments_select_member on public.supplier_payments;
create policy supplier_payments_select_member
  on public.supplier_payments for select to authenticated
  using (public.is_active_org_member(organization_id));

drop policy if exists supplier_payments_insert_manager on public.supplier_payments;
create policy supplier_payments_insert_manager
  on public.supplier_payments for insert to authenticated
  with check (public.has_active_org_role(organization_id, array['owner', 'manager']));

drop policy if exists supplier_payments_update_deny on public.supplier_payments;
create policy supplier_payments_update_deny
  on public.supplier_payments for update to authenticated
  using (false) with check (false);

drop policy if exists supplier_payments_delete_deny on public.supplier_payments;
create policy supplier_payments_delete_deny
  on public.supplier_payments for delete to authenticated
  using (false);
