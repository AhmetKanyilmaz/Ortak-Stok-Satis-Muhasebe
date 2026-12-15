-- FT-08: Authorized Read-Only Business Analytics RPCs for AI Assistant
-- Strict tenant isolation: every RPC checks auth.uid() + public.is_active_org_member(p_organization_id)
-- and runs as SECURITY INVOKER so Postgres RLS remains active on all underlying tables.

create or replace function public.ai_get_sales_and_profit_summary(
  p_organization_id uuid,
  p_period text default 'daily'
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_tz text;
  v_now_local timestamp;
  v_start_utc timestamptz;
  v_end_utc timestamptz;
  v_sale_count bigint := 0;
  v_gross_revenue_minor bigint := 0;
  v_return_refund_minor bigint := 0;
  v_net_revenue_minor bigint := 0;
  v_cogs_minor bigint := 0;
  v_gross_profit_minor bigint := 0;
  v_other_income_minor bigint := 0;
  v_operating_expense_minor bigint := 0;
  v_net_operating_result_minor bigint := 0;
begin
  if v_uid is null or not public.is_active_org_member(p_organization_id) then
    raise exception 'FORBIDDEN: active organization membership required' using errcode = '42501';
  end if;

  if p_period not in ('daily', 'weekly', 'monthly', 'previous_month') then
    raise exception 'INVALID_PERIOD: expected daily, weekly, monthly, or previous_month' using errcode = '22023';
  end if;

  select coalesce(o.timezone, 'Europe/Istanbul')
  into v_tz
  from public.organizations o
  where o.id = p_organization_id;

  v_tz := coalesce(v_tz, 'Europe/Istanbul');
  v_now_local := now() at time zone v_tz;

  if p_period = 'daily' then
    v_start_utc := date_trunc('day', v_now_local) at time zone v_tz;
    v_end_utc := (date_trunc('day', v_now_local) + interval '1 day') at time zone v_tz;
  elsif p_period = 'weekly' then
    v_start_utc := (date_trunc('day', v_now_local) - interval '6 days') at time zone v_tz;
    v_end_utc := (date_trunc('day', v_now_local) + interval '1 day') at time zone v_tz;
  elsif p_period = 'monthly' then
    v_start_utc := date_trunc('month', v_now_local) at time zone v_tz;
    v_end_utc := (date_trunc('day', v_now_local) + interval '1 day') at time zone v_tz;
  else
    v_start_utc := (date_trunc('month', v_now_local) - interval '1 month') at time zone v_tz;
    v_end_utc := date_trunc('month', v_now_local) at time zone v_tz;
  end if;

  select
    count(*)::bigint,
    coalesce(sum(s.total_minor), 0)::bigint
  into v_sale_count, v_gross_revenue_minor
  from public.sales s
  where s.organization_id = p_organization_id
    and s.created_at >= v_start_utc
    and s.created_at < v_end_utc;

  with returns_by_sale_product as (
    select
      sm.reference_id as sale_id_text,
      sm.product_id,
      coalesce(sum(greatest(0, sm.quantity_delta_milli)), 0)::bigint as returned_qty_milli
    from public.stock_movements sm
    where sm.organization_id = p_organization_id
      and sm.movement_type = 'sale_return'
      and sm.reference_id is not null
    group by sm.reference_id, sm.product_id
  ),
  item_agg as (
    select
      si.line_total_minor,
      greatest(
        0,
        si.quantity_milli - least(si.quantity_milli, coalesce(ret.returned_qty_milli, 0))
      )::bigint as net_qty_milli,
      si.quantity_milli,
      si.unit_cost_snapshot_minor
    from public.sale_items si
    join public.sales s on s.id = si.sale_id and s.organization_id = si.organization_id
    left join returns_by_sale_product ret
      on ret.sale_id_text = s.id::text and ret.product_id = si.product_id
    where si.organization_id = p_organization_id
      and s.created_at >= v_start_utc
      and s.created_at < v_end_utc
  )
  select
    coalesce(
      sum(
        case
          when ia.quantity_milli > 0 and ia.net_qty_milli < ia.quantity_milli then
            ia.line_total_minor - round((ia.line_total_minor::numeric * ia.net_qty_milli::numeric) / ia.quantity_milli::numeric)::bigint
          else 0
        end
      ),
      0
    )::bigint,
    coalesce(
      sum(
        round((ia.unit_cost_snapshot_minor::numeric * ia.net_qty_milli::numeric) / 1000.0)::bigint
      ),
      0
    )::bigint
  into v_return_refund_minor, v_cogs_minor
  from item_agg ia;

  v_net_revenue_minor := greatest(0, v_gross_revenue_minor - v_return_refund_minor);
  v_gross_profit_minor := v_net_revenue_minor - v_cogs_minor;

  select
    coalesce(sum(case when fe.entry_type = 'income' then fe.amount_minor else 0 end), 0)::bigint,
    coalesce(sum(case when fe.entry_type = 'expense' then fe.amount_minor else 0 end), 0)::bigint
  into v_other_income_minor, v_operating_expense_minor
  from public.finance_entries fe
  where fe.organization_id = p_organization_id
    and fe.occurred_at >= v_start_utc
    and fe.occurred_at < v_end_utc;

  v_net_operating_result_minor := (v_gross_profit_minor + v_other_income_minor) - v_operating_expense_minor;

  return jsonb_build_object(
    'period', p_period,
    'timezone', v_tz,
    'start_utc', v_start_utc,
    'end_utc', v_end_utc,
    'sale_count', v_sale_count,
    'gross_revenue_minor', v_gross_revenue_minor,
    'return_refund_minor', v_return_refund_minor,
    'net_revenue_minor', v_net_revenue_minor,
    'cogs_minor', v_cogs_minor,
    'gross_profit_minor', v_gross_profit_minor,
    'other_income_minor', v_other_income_minor,
    'operating_expense_minor', v_operating_expense_minor,
    'net_operating_result_minor', v_net_operating_result_minor
  );
end;
$$;

create or replace function public.ai_get_top_selling_products(
  p_organization_id uuid,
  p_period text default 'weekly',
  p_limit int default 5
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_tz text;
  v_now_local timestamp;
  v_start_utc timestamptz;
  v_end_utc timestamptz;
  v_safe_limit int := greatest(1, least(coalesce(p_limit, 5), 20));
  v_items jsonb;
begin
  if v_uid is null or not public.is_active_org_member(p_organization_id) then
    raise exception 'FORBIDDEN: active organization membership required' using errcode = '42501';
  end if;

  if p_period not in ('daily', 'weekly', 'monthly', 'previous_month') then
    raise exception 'INVALID_PERIOD: expected daily, weekly, monthly, or previous_month' using errcode = '22023';
  end if;

  select coalesce(o.timezone, 'Europe/Istanbul')
  into v_tz
  from public.organizations o
  where o.id = p_organization_id;

  v_tz := coalesce(v_tz, 'Europe/Istanbul');
  v_now_local := now() at time zone v_tz;

  if p_period = 'daily' then
    v_start_utc := date_trunc('day', v_now_local) at time zone v_tz;
    v_end_utc := (date_trunc('day', v_now_local) + interval '1 day') at time zone v_tz;
  elsif p_period = 'weekly' then
    v_start_utc := (date_trunc('day', v_now_local) - interval '6 days') at time zone v_tz;
    v_end_utc := (date_trunc('day', v_now_local) + interval '1 day') at time zone v_tz;
  elsif p_period = 'monthly' then
    v_start_utc := date_trunc('month', v_now_local) at time zone v_tz;
    v_end_utc := (date_trunc('day', v_now_local) + interval '1 day') at time zone v_tz;
  else
    v_start_utc := (date_trunc('month', v_now_local) - interval '1 month') at time zone v_tz;
    v_end_utc := date_trunc('month', v_now_local) at time zone v_tz;
  end if;

  with returns_by_sale_product as (
    select
      sm.reference_id as sale_id_text,
      sm.product_id,
      coalesce(sum(greatest(0, sm.quantity_delta_milli)), 0)::bigint as returned_qty_milli
    from public.stock_movements sm
    where sm.organization_id = p_organization_id
      and sm.movement_type = 'sale_return'
      and sm.reference_id is not null
    group by sm.reference_id, sm.product_id
  ),
  item_net as (
    select
      si.product_id,
      si.product_name_snapshot,
      si.quantity_milli,
      si.line_total_minor,
      si.unit_cost_snapshot_minor,
      greatest(
        0,
        si.quantity_milli - least(si.quantity_milli, coalesce(ret.returned_qty_milli, 0))
      )::bigint as net_qty_milli
    from public.sale_items si
    join public.sales s on s.id = si.sale_id and s.organization_id = si.organization_id
    left join returns_by_sale_product ret
      on ret.sale_id_text = s.id::text and ret.product_id = si.product_id
    where si.organization_id = p_organization_id
      and s.created_at >= v_start_utc
      and s.created_at < v_end_utc
  ),
  aggregated as (
    select
      it.product_id,
      max(it.product_name_snapshot) as product_name,
      sum(it.net_qty_milli)::bigint as net_quantity_milli,
      sum(
        case
          when it.quantity_milli > 0 then
            round((it.line_total_minor::numeric * it.net_qty_milli::numeric) / it.quantity_milli::numeric)::bigint
          else 0
        end
      )::bigint as net_revenue_minor,
      sum(
        round((it.unit_cost_snapshot_minor::numeric * it.net_qty_milli::numeric) / 1000.0)::bigint
      )::bigint as cogs_minor
    from item_net it
    group by it.product_id
    having sum(it.net_qty_milli) > 0
    order by net_revenue_minor desc, net_quantity_milli desc
    limit v_safe_limit
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'product_id', a.product_id,
        'product_name', a.product_name,
        'net_quantity_milli', a.net_quantity_milli,
        'net_revenue_minor', a.net_revenue_minor,
        'gross_profit_minor', (a.net_revenue_minor - a.cogs_minor)
      )
    ),
    '[]'::jsonb
  )
  into v_items
  from aggregated a;

  return jsonb_build_object(
    'period', p_period,
    'limit', v_safe_limit,
    'products', v_items
  );
end;
$$;

create or replace function public.ai_get_critical_stock_and_reorders(
  p_organization_id uuid,
  p_limit int default 10
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_safe_limit int := greatest(1, least(coalesce(p_limit, 10), 25));
  v_items jsonb;
begin
  if v_uid is null or not public.is_active_org_member(p_organization_id) then
    raise exception 'FORBIDDEN: active organization membership required' using errcode = '42501';
  end if;

  with critical_products as (
    select
      p.id as product_id,
      p.name as product_name,
      p.unit,
      p.min_stock_milli,
      coalesce(ib.current_stock_milli, 0)::bigint as current_stock_milli,
      greatest((p.min_stock_milli * 2) - coalesce(ib.current_stock_milli, 0), 1000)::bigint as suggested_reorder_milli,
      best_sup.supplier_id,
      best_sup.supplier_name,
      best_sup.last_purchase_price_minor,
      best_sup.is_preferred
    from public.products p
    left join public.inventory_balances ib
      on ib.organization_id = p.organization_id and ib.product_id = p.id
    left join lateral (
      select
        ps.supplier_id,
        sup.name as supplier_name,
        ps.last_purchase_price_minor,
        ps.is_preferred
      from public.product_suppliers ps
      join public.suppliers sup
        on sup.id = ps.supplier_id and sup.organization_id = ps.organization_id
      where ps.organization_id = p.organization_id
        and ps.product_id = p.id
        and sup.is_archived = false
      order by ps.is_preferred desc, ps.last_purchase_price_minor asc
      limit 1
    ) best_sup on true
    where p.organization_id = p_organization_id
      and p.is_archived = false
      and p.min_stock_milli > 0
      and coalesce(ib.current_stock_milli, 0) <= p.min_stock_milli
    order by (coalesce(ib.current_stock_milli, 0) - p.min_stock_milli) asc, p.name asc
    limit v_safe_limit
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'product_id', cp.product_id,
        'product_name', cp.product_name,
        'unit', cp.unit,
        'current_stock_milli', cp.current_stock_milli,
        'min_stock_milli', cp.min_stock_milli,
        'suggested_reorder_milli', cp.suggested_reorder_milli,
        'recommended_supplier_id', cp.supplier_id,
        'recommended_supplier_name', cp.supplier_name,
        'last_purchase_price_minor', cp.last_purchase_price_minor,
        'is_preferred_supplier', coalesce(cp.is_preferred, false)
      )
    ),
    '[]'::jsonb
  )
  into v_items
  from critical_products cp;

  return jsonb_build_object(
    'limit', v_safe_limit,
    'critical_count', jsonb_array_length(v_items),
    'items', v_items
  );
end;
$$;

create or replace function public.ai_get_supplier_price_comparison(
  p_organization_id uuid,
  p_search text default null,
  p_limit int default 10
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_safe_limit int := greatest(1, least(coalesce(p_limit, 10), 25));
  v_clean_search text := nullif(trim(coalesce(p_search, '')), '');
  v_items jsonb;
begin
  if v_uid is null or not public.is_active_org_member(p_organization_id) then
    raise exception 'FORBIDDEN: active organization membership required' using errcode = '42501';
  end if;

  with ranked as (
    select
      p.id as product_id,
      p.name as product_name,
      sup.id as supplier_id,
      sup.name as supplier_name,
      ps.last_purchase_price_minor,
      ps.is_preferred,
      ps.lead_time_days,
      min(ps.last_purchase_price_minor) over (partition by p.id) as min_price_minor
    from public.product_suppliers ps
    join public.products p
      on p.id = ps.product_id and p.organization_id = ps.organization_id
    join public.suppliers sup
      on sup.id = ps.supplier_id and sup.organization_id = ps.organization_id
    where ps.organization_id = p_organization_id
      and p.is_archived = false
      and sup.is_archived = false
      and (
        v_clean_search is null
        or p.name ilike ('%' || v_clean_search || '%')
        or sup.name ilike ('%' || v_clean_search || '%')
      )
    order by p.name asc, ps.last_purchase_price_minor asc
    limit v_safe_limit
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'product_id', r.product_id,
        'product_name', r.product_name,
        'supplier_id', r.supplier_id,
        'supplier_name', r.supplier_name,
        'last_purchase_price_minor', r.last_purchase_price_minor,
        'is_preferred', r.is_preferred,
        'lead_time_days', r.lead_time_days,
        'is_lowest_price', (r.last_purchase_price_minor = r.min_price_minor)
      )
    ),
    '[]'::jsonb
  )
  into v_items
  from ranked r;

  return jsonb_build_object(
    'search', v_clean_search,
    'limit', v_safe_limit,
    'comparisons', v_items
  );
end;
$$;

revoke all on function public.ai_get_sales_and_profit_summary(uuid, text) from public;
grant execute on function public.ai_get_sales_and_profit_summary(uuid, text) to authenticated;

revoke all on function public.ai_get_top_selling_products(uuid, text, int) from public;
grant execute on function public.ai_get_top_selling_products(uuid, text, int) to authenticated;

revoke all on function public.ai_get_critical_stock_and_reorders(uuid, int) from public;
grant execute on function public.ai_get_critical_stock_and_reorders(uuid, int) to authenticated;

revoke all on function public.ai_get_supplier_price_comparison(uuid, text, int) from public;
grant execute on function public.ai_get_supplier_price_comparison(uuid, text, int) to authenticated;
