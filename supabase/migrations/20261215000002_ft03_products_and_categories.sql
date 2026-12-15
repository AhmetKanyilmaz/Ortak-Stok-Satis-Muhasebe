-- FT-03: Categories & Products Catalog (Multi-Tenant RLS + Partial Unique Barcode Indexes)

-- ---------------------------------------------------------------------------
-- 1. Categories
-- ---------------------------------------------------------------------------

create table if not exists public.categories (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null check (char_length(btrim(name)) between 1 and 120),
  sort_order integer not null default 0,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint categories_org_id_unique unique (organization_id, id)
);

create index if not exists idx_categories_org_archived_sort
  on public.categories (organization_id, is_archived, sort_order, name);

drop trigger if exists trg_categories_updated_at on public.categories;
create trigger trg_categories_updated_at
before update on public.categories
for each row execute function public.set_updated_at();

drop trigger if exists trg_categories_tenant_immutable on public.categories;
create trigger trg_categories_tenant_immutable
before update on public.categories
for each row execute function public.prevent_tenant_reassignment();

-- ---------------------------------------------------------------------------
-- 2. Products
-- ---------------------------------------------------------------------------

create table if not exists public.products (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  category_id uuid,
  name text not null check (char_length(btrim(name)) between 1 and 180),
  barcode text check (barcode is null or char_length(btrim(barcode)) between 1 and 64),
  sku text check (sku is null or char_length(btrim(sku)) between 1 and 64),
  purchase_price_minor bigint not null default 0 check (purchase_price_minor >= 0),
  sale_price_minor bigint not null default 0 check (sale_price_minor >= 0),
  vat_rate_percent integer not null default 20 check (vat_rate_percent in (0, 1, 10, 20)),
  unit text not null default 'piece' check (
    unit in ('piece', 'kg', 'g', 'liter', 'ml', 'pack', 'box', 'meter')
  ),
  min_stock_milli bigint not null default 0 check (min_stock_milli >= 0),
  image_uri text,
  is_archived boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint products_org_id_unique unique (organization_id, id),
  constraint products_org_category_fk
    foreign key (organization_id, category_id)
    references public.categories(organization_id, id)
    on delete set null
);

create unique index if not exists idx_products_org_barcode_active_uniq
  on public.products (organization_id, barcode)
  where barcode is not null and is_archived = false;

create unique index if not exists idx_products_org_sku_active_uniq
  on public.products (organization_id, sku)
  where sku is not null and is_archived = false;

create index if not exists idx_products_org_archived_name
  on public.products (organization_id, is_archived, name);

create index if not exists idx_products_org_category
  on public.products (organization_id, category_id);

drop trigger if exists trg_products_updated_at on public.products;
create trigger trg_products_updated_at
before update on public.products
for each row execute function public.set_updated_at();

drop trigger if exists trg_products_tenant_immutable on public.products;
create trigger trg_products_tenant_immutable
before update on public.products
for each row execute function public.prevent_tenant_reassignment();

-- ---------------------------------------------------------------------------
-- 3. Row Level Security (strict 4-verb policies)
-- ---------------------------------------------------------------------------

alter table public.categories enable row level security;
alter table public.categories force row level security;

drop policy if exists categories_select_member on public.categories;
create policy categories_select_member
  on public.categories
  for select
  to authenticated
  using (public.is_active_org_member(organization_id));

drop policy if exists categories_insert_manager on public.categories;
create policy categories_insert_manager
  on public.categories
  for insert
  to authenticated
  with check (public.has_active_org_role(organization_id, array['owner', 'manager']));

drop policy if exists categories_update_manager on public.categories;
create policy categories_update_manager
  on public.categories
  for update
  to authenticated
  using (public.has_active_org_role(organization_id, array['owner', 'manager']))
  with check (public.has_active_org_role(organization_id, array['owner', 'manager']));

drop policy if exists categories_delete_owner on public.categories;
create policy categories_delete_owner
  on public.categories
  for delete
  to authenticated
  using (public.has_active_org_role(organization_id, array['owner']));

alter table public.products enable row level security;
alter table public.products force row level security;

drop policy if exists products_select_member on public.products;
create policy products_select_member
  on public.products
  for select
  to authenticated
  using (public.is_active_org_member(organization_id));

drop policy if exists products_insert_manager on public.products;
create policy products_insert_manager
  on public.products
  for insert
  to authenticated
  with check (public.has_active_org_role(organization_id, array['owner', 'manager']));

drop policy if exists products_update_manager on public.products;
create policy products_update_manager
  on public.products
  for update
  to authenticated
  using (public.has_active_org_role(organization_id, array['owner', 'manager']))
  with check (public.has_active_org_role(organization_id, array['owner', 'manager']));

drop policy if exists products_delete_owner on public.products;
create policy products_delete_owner
  on public.products
  for delete
  to authenticated
  using (public.has_active_org_role(organization_id, array['owner']));
