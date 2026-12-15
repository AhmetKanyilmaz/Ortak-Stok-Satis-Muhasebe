-- FT-02: Identity, Multi-Tenant Organizations, RLS & Sync Idempotency Ledger
-- Enforces strict database-level tenant isolation (multi-tenant-security skill).

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------------------
-- 1. Timestamp & immutability triggers
-- ---------------------------------------------------------------------------

create or replace function public.set_updated_at()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

create or replace function public.prevent_tenant_reassignment()
returns trigger
language plpgsql
set search_path = public
as $$
begin
  if new.organization_id is distinct from old.organization_id then
    raise exception 'TENANT_IMMUTABLE: organization_id cannot be reassigned'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Core identity & tenant tables
-- ---------------------------------------------------------------------------

create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text,
  full_name text not null default '',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
before update on public.profiles
for each row execute function public.set_updated_at();

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (id, email, full_name)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data ->> 'full_name', '')
  )
  on conflict (id) do update
    set email = excluded.email,
        full_name = case
          when public.profiles.full_name = '' then excluded.full_name
          else public.profiles.full_name
        end,
        updated_at = now();
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_auth_user();

create table if not exists public.organizations (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(btrim(name)) between 2 and 120),
  tax_office text check (tax_office is null or char_length(btrim(tax_office)) <= 120),
  tax_number text check (tax_number is null or tax_number ~ '^[0-9]{10,11}$'),
  currency text not null default 'TRY' check (currency ~ '^[A-Z]{3}$'),
  timezone text not null default 'Europe/Istanbul' check (char_length(btrim(timezone)) between 2 and 64),
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists trg_organizations_updated_at on public.organizations;
create trigger trg_organizations_updated_at
before update on public.organizations
for each row execute function public.set_updated_at();

create table if not exists public.organization_members (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  role text not null check (role in ('owner', 'manager', 'cashier')),
  status text not null default 'active' check (status in ('active', 'invited', 'suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint organization_members_org_user_unique unique (organization_id, user_id)
);

create index if not exists idx_organization_members_user_status
  on public.organization_members (user_id, status);

create index if not exists idx_organization_members_org_role_status
  on public.organization_members (organization_id, role, status);

drop trigger if exists trg_organization_members_updated_at on public.organization_members;
create trigger trg_organization_members_updated_at
before update on public.organization_members
for each row execute function public.set_updated_at();

drop trigger if exists trg_organization_members_tenant_immutable on public.organization_members;
create trigger trg_organization_members_tenant_immutable
before update on public.organization_members
for each row execute function public.prevent_tenant_reassignment();

create table if not exists public.processed_operations (
  operation_id text primary key check (char_length(btrim(operation_id)) between 8 and 128),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  operation_type text not null check (char_length(btrim(operation_type)) between 2 and 64),
  processed_at timestamptz not null default now(),
  constraint processed_operations_org_op_unique unique (organization_id, operation_id)
);

create index if not exists idx_processed_operations_org_processed_at
  on public.processed_operations (organization_id, processed_at desc);

drop trigger if exists trg_processed_operations_tenant_immutable on public.processed_operations;
create trigger trg_processed_operations_tenant_immutable
before update on public.processed_operations
for each row execute function public.prevent_tenant_reassignment();

-- ---------------------------------------------------------------------------
-- 3. Membership helper functions (SECURITY DEFINER to avoid RLS recursion)
-- ---------------------------------------------------------------------------

create or replace function public.is_active_org_member(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.organization_members m
    where m.organization_id = p_organization_id
      and m.user_id = auth.uid()
      and m.status = 'active'
  );
$$;

create or replace function public.has_active_org_role(p_organization_id uuid, p_roles text[])
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.organization_members m
    where m.organization_id = p_organization_id
      and m.user_id = auth.uid()
      and m.status = 'active'
      and m.role = any(p_roles)
  );
$$;

revoke all on function public.is_active_org_member(uuid) from public;
grant execute on function public.is_active_org_member(uuid) to authenticated;

revoke all on function public.has_active_org_role(uuid, text[]) from public;
grant execute on function public.has_active_org_role(uuid, text[]) to authenticated;

-- ---------------------------------------------------------------------------
-- 4. Row Level Security (strict 4-verb policies on every table)
-- ---------------------------------------------------------------------------

alter table public.profiles enable row level security;
alter table public.profiles force row level security;

drop policy if exists profiles_select_self on public.profiles;
create policy profiles_select_self
  on public.profiles
  for select
  to authenticated
  using (id = auth.uid());

drop policy if exists profiles_insert_self on public.profiles;
create policy profiles_insert_self
  on public.profiles
  for insert
  to authenticated
  with check (id = auth.uid());

drop policy if exists profiles_update_self on public.profiles;
create policy profiles_update_self
  on public.profiles
  for update
  to authenticated
  using (id = auth.uid())
  with check (id = auth.uid());

drop policy if exists profiles_delete_deny on public.profiles;
create policy profiles_delete_deny
  on public.profiles
  for delete
  to authenticated
  using (false);

alter table public.organizations enable row level security;
alter table public.organizations force row level security;

drop policy if exists organizations_select_member on public.organizations;
create policy organizations_select_member
  on public.organizations
  for select
  to authenticated
  using (public.is_active_org_member(id));

drop policy if exists organizations_insert_via_rpc_only on public.organizations;
create policy organizations_insert_via_rpc_only
  on public.organizations
  for insert
  to authenticated
  with check (false);

drop policy if exists organizations_update_admin on public.organizations;
create policy organizations_update_admin
  on public.organizations
  for update
  to authenticated
  using (public.has_active_org_role(id, array['owner', 'manager']))
  with check (public.has_active_org_role(id, array['owner', 'manager']));

drop policy if exists organizations_delete_deny on public.organizations;
create policy organizations_delete_deny
  on public.organizations
  for delete
  to authenticated
  using (false);

alter table public.organization_members enable row level security;
alter table public.organization_members force row level security;

drop policy if exists organization_members_select_member on public.organization_members;
create policy organization_members_select_member
  on public.organization_members
  for select
  to authenticated
  using (public.is_active_org_member(organization_id));

drop policy if exists organization_members_insert_owner on public.organization_members;
create policy organization_members_insert_owner
  on public.organization_members
  for insert
  to authenticated
  with check (public.has_active_org_role(organization_id, array['owner']));

drop policy if exists organization_members_update_owner on public.organization_members;
create policy organization_members_update_owner
  on public.organization_members
  for update
  to authenticated
  using (public.has_active_org_role(organization_id, array['owner']))
  with check (public.has_active_org_role(organization_id, array['owner']));

drop policy if exists organization_members_delete_owner on public.organization_members;
create policy organization_members_delete_owner
  on public.organization_members
  for delete
  to authenticated
  using (
    public.has_active_org_role(organization_id, array['owner'])
    and user_id <> auth.uid()
  );

alter table public.processed_operations enable row level security;
alter table public.processed_operations force row level security;

drop policy if exists processed_operations_select_member on public.processed_operations;
create policy processed_operations_select_member
  on public.processed_operations
  for select
  to authenticated
  using (public.is_active_org_member(organization_id));

drop policy if exists processed_operations_insert_member on public.processed_operations;
create policy processed_operations_insert_member
  on public.processed_operations
  for insert
  to authenticated
  with check (public.is_active_org_member(organization_id));

drop policy if exists processed_operations_update_deny on public.processed_operations;
create policy processed_operations_update_deny
  on public.processed_operations
  for update
  to authenticated
  using (false)
  with check (false);

drop policy if exists processed_operations_delete_deny on public.processed_operations;
create policy processed_operations_delete_deny
  on public.processed_operations
  for delete
  to authenticated
  using (false);

-- ---------------------------------------------------------------------------
-- 5. Atomic organization onboarding RPC
-- ---------------------------------------------------------------------------

create or replace function public.create_organization_with_owner(
  p_name text,
  p_tax_office text default null,
  p_tax_number text default null,
  p_currency text default 'TRY',
  p_timezone text default 'Europe/Istanbul'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_user_id uuid := auth.uid();
  v_clean_name text := btrim(coalesce(p_name, ''));
  v_clean_tax_office text := nullif(btrim(coalesce(p_tax_office, '')), '');
  v_clean_tax_number text := nullif(btrim(coalesce(p_tax_number, '')), '');
  v_clean_currency text := upper(btrim(coalesce(nullif(p_currency, ''), 'TRY')));
  v_clean_timezone text := btrim(coalesce(nullif(p_timezone, ''), 'Europe/Istanbul'));
  v_org public.organizations;
  v_member public.organization_members;
begin
  if v_user_id is null then
    raise exception 'UNAUTHENTICATED: active user session required'
      using errcode = '42501';
  end if;

  if char_length(v_clean_name) < 2 or char_length(v_clean_name) > 120 then
    raise exception 'VALIDATION_ERROR: organization name must be between 2 and 120 characters'
      using errcode = '22023';
  end if;

  if v_clean_tax_number is not null and v_clean_tax_number !~ '^[0-9]{10,11}$' then
    raise exception 'VALIDATION_ERROR: tax_number must be 10 or 11 digits'
      using errcode = '22023';
  end if;

  insert into public.profiles (id)
  values (v_user_id)
  on conflict (id) do nothing;

  insert into public.organizations (
    name,
    tax_office,
    tax_number,
    currency,
    timezone,
    created_by
  )
  values (
    v_clean_name,
    v_clean_tax_office,
    v_clean_tax_number,
    v_clean_currency,
    v_clean_timezone,
    v_user_id
  )
  returning * into v_org;

  insert into public.organization_members (
    organization_id,
    user_id,
    role,
    status
  )
  values (
    v_org.id,
    v_user_id,
    'owner',
    'active'
  )
  returning * into v_member;

  return jsonb_build_object(
    'organization', to_jsonb(v_org),
    'membership', to_jsonb(v_member)
  );
end;
$$;

revoke all on function public.create_organization_with_owner(text, text, text, text, text) from public, anon;
grant execute on function public.create_organization_with_owner(text, text, text, text, text) to authenticated;
