-- P19: Customer Tier & Customer Classification
-- Decisions: D1-D15 in docs/pos-big-update/P17-00-CUSTOMER-TIER.md
-- §32.1 Data API GRANT: explicit GRANT/REVOKE + RLS in the same migration.
-- NO historical backfill in this migration (awaits PO reconciliation approval).

-- 1) Tables
create table if not exists public.pos_customer_tiers (
  customer_id uuid primary key references public.pos_customers(id) on delete cascade,
  investment_chi numeric(18, 4) not null default 0,
  investment_tier text not null default 'NONE'
    check (investment_tier in ('NONE', 'INVESTOR', 'GOLD_CARD', 'DIAMOND_CARD')),
  jewelry_value_dong bigint not null default 0,
  jewelry_tier text not null default 'NONE'
    check (jewelry_tier in ('NONE', 'MEMBER', 'DIAMOND_CARD', 'VIP')),
  source_sale_id uuid references public.pos_sales(id) on delete set null,
  updated_at timestamptz not null default now()
);

create index if not exists idx_pos_customer_tiers_inv
  on public.pos_customer_tiers (investment_tier)
  where investment_tier <> 'NONE';

create index if not exists idx_pos_customer_tiers_jew
  on public.pos_customer_tiers (jewelry_tier)
  where jewelry_tier <> 'NONE';

create table if not exists public.pos_customer_tier_history (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.pos_customers(id) on delete cascade,
  tier_group text not null check (tier_group in ('INVESTMENT', 'JEWELRY')),
  old_tier text not null,
  new_tier text not null,
  accumulated_value numeric(18, 4) not null,
  source_sale_id uuid references public.pos_sales(id) on delete set null,
  source text not null check (source in ('SALE_COMPLETED', 'SALE_VOIDED', 'FULFILLED', 'BACKFILL', 'EXCHANGE_COMPLETED', 'EXCHANGE_VOIDED')),
  created_at timestamptz not null default now()
);

create index if not exists idx_pos_customer_tier_history_customer
  on public.pos_customer_tier_history (customer_id, created_at desc);

-- §32.1 explicit Data API GRANTs + RLS (read-only for authenticated, write only via SECURITY DEFINER / service_role)
revoke all on public.pos_customer_tiers from anon;
revoke all on public.pos_customer_tiers from authenticated;
grant select on public.pos_customer_tiers to authenticated;
grant select, insert, update, delete on public.pos_customer_tiers to service_role;

alter table public.pos_customer_tiers enable row level security;

drop policy if exists pos_customer_tiers_select on public.pos_customer_tiers;
create policy pos_customer_tiers_select
  on public.pos_customer_tiers
  for select
  to authenticated
  using (auth.uid() is not null);

revoke all on public.pos_customer_tier_history from anon;
revoke all on public.pos_customer_tier_history from authenticated;
grant select on public.pos_customer_tier_history to authenticated;
grant select, insert, update, delete on public.pos_customer_tier_history to service_role;

alter table public.pos_customer_tier_history enable row level security;

drop policy if exists pos_customer_tier_history_select on public.pos_customer_tier_history;
create policy pos_customer_tier_history_select
  on public.pos_customer_tier_history
  for select
  to authenticated
  using (auth.uid() is not null);

-- 2) Snapshot column on pos_sale_items (D9) — nullable for historical rows until PO backfill approval
alter table public.pos_sale_items
  add column if not exists tier_metal_class text;

create or replace function pos_private.snapshot_sale_item_tier_metal_class()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_metal_class text;
begin
  if new.tier_metal_class is null and new.sku_id is not null then
    select p.metal_class
      into v_metal_class
    from public.pos_skus k
    join public.products p on p.id = k.catalog_product_id
    where k.id = new.sku_id;
    new.tier_metal_class := v_metal_class;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_pos_sale_items_snapshot_tier_metal_class on public.pos_sale_items;
create trigger trg_pos_sale_items_snapshot_tier_metal_class
  before insert on public.pos_sale_items
  for each row
  execute function pos_private.snapshot_sale_item_tier_metal_class();

-- 3) Tier threshold helpers (pure, immutable)
create or replace function pos_private.calc_investment_tier(p_chi numeric)
returns text
language sql
immutable
as $$
  select case
    when coalesce(p_chi, 0) >= 500 then 'DIAMOND_CARD'
    when coalesce(p_chi, 0) >= 200 then 'GOLD_CARD'
    when coalesce(p_chi, 0) >= 50  then 'INVESTOR'
    else 'NONE'
  end;
$$;

create or replace function pos_private.calc_jewelry_tier(p_dong bigint)
returns text
language sql
immutable
as $$
  select case
    when coalesce(p_dong, 0) >= 450000000 then 'VIP'
    when coalesce(p_dong, 0) >= 150000000 then 'DIAMOND_CARD'
    when coalesce(p_dong, 0) >= 50000000  then 'MEMBER'
    else 'NONE'
  end;
$$;

-- 4) Recompute-from-source for one customer (advisory locked, atomic within caller tx)
create or replace function pos_private.recompute_customer_tier(
  p_customer_id uuid,
  p_source_sale_id uuid default null,
  p_source text default 'SALE_COMPLETED'
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_inv_chi numeric(18, 4) := 0;
  v_jew_dong bigint := 0;
  v_new_inv_tier text;
  v_new_jew_tier text;
  v_old_inv_tier text := 'NONE';
  v_old_jew_tier text := 'NONE';
  v_had_row boolean := false;
begin
  if p_customer_id is null then
    return;
  end if;

  -- Serialize concurrent sales/voids for the same customer
  perform pg_advisory_xact_lock(hashtext('pos_customer_tier:' || p_customer_id::text));

  select investment_tier, jewelry_tier, true
    into v_old_inv_tier, v_old_jew_tier, v_had_row
  from public.pos_customer_tiers
  where customer_id = p_customer_id;

  v_old_inv_tier := coalesce(v_old_inv_tier, 'NONE');
  v_old_jew_tier := coalesce(v_old_jew_tier, 'NONE');

  -- Regular (non-exchange) sales + Exchange NET (D11, D13, D14, D15; Rule 7.1 single round at end)
  with regular_lines as (
    select
      coalesce(si.tier_metal_class, p.metal_class) as mc,
      si.weight_chi,
      si.quantity,
      si.total_price_dong,
      case
        when s.transaction_type = 'SALE' then
          case when s.fulfillment_status = 'DELIVERED' then si.quantity else 0 end
        when s.transaction_type in ('PREORDER', 'DEPOSIT') then
          case when s.fulfillment_status = 'CANCELLED' then 0
               else least(greatest(coalesce(si.qty_delivered, 0), 0), si.quantity)
          end
        else 0
      end as counted_qty
    from public.pos_sales s
    join public.pos_sale_items si on si.sale_id = s.id
    left join public.pos_skus k on k.id = si.sku_id
    left join public.products p on p.id = k.catalog_product_id
    where s.customer_id = p_customer_id
      and s.status = 'COMPLETED'
      and s.exchange_group_id is null
  ),
  regular_agg as (
    select
      coalesce(sum(weight_chi * counted_qty) filter (where mc = 'GOLD_INVESTMENT' and counted_qty > 0), 0)::numeric as inv_chi,
      coalesce(sum(total_price_dong::numeric * counted_qty / nullif(quantity, 0)) filter (where mc = 'GOLD_JEWELRY' and counted_qty > 0), 0)::numeric as jew_num
    from regular_lines
  ),
  exchange_sell as (
    select
      eg.id as eg_id,
      coalesce(sum(si.weight_chi * si.quantity) filter (where coalesce(si.tier_metal_class, p.metal_class) = 'GOLD_INVESTMENT'), 0)::numeric as inv_chi,
      coalesce(sum(si.total_price_dong::numeric) filter (where coalesce(si.tier_metal_class, p.metal_class) = 'GOLD_JEWELRY'), 0)::numeric as jew_num
    from public.pos_exchange_groups eg
    join public.pos_sales s on s.id = eg.sale_id and s.status = 'COMPLETED'
    join public.pos_sale_items si on si.sale_id = s.id
    left join public.pos_skus k on k.id = si.sku_id
    left join public.products p on p.id = k.catalog_product_id
    where eg.customer_id = p_customer_id
      and eg.status = 'COMPLETED'
    group by eg.id
  ),
  exchange_buy as (
    select
      eg.id as eg_id,
      coalesce(sum(bi.weight_chi * bi.quantity) filter (where p.metal_class = 'GOLD_INVESTMENT'), 0)::numeric as inv_chi,
      coalesce(sum(bi.total_price_dong::numeric) filter (where p.metal_class = 'GOLD_JEWELRY'), 0)::numeric as jew_num
    from public.pos_exchange_groups eg
    join public.pos_buys b on b.id = eg.buy_id and b.status = 'COMPLETED'
    join public.pos_buy_items bi on bi.buy_id = b.id
    left join public.pos_skus k on k.id = bi.sku_id
    left join public.products p on p.id = k.catalog_product_id
    where eg.customer_id = p_customer_id
      and eg.status = 'COMPLETED'
    group by eg.id
  ),
  exchange_net as (
    select
      coalesce(sum(greatest(0::numeric, coalesce(es.inv_chi, 0) - coalesce(eb.inv_chi, 0))), 0)::numeric as inv_chi,
      coalesce(sum(greatest(0::numeric, coalesce(es.jew_num, 0) - coalesce(eb.jew_num, 0))), 0)::numeric as jew_num
    from public.pos_exchange_groups eg
    left join exchange_sell es on es.eg_id = eg.id
    left join exchange_buy eb on eb.eg_id = eg.id
    where eg.customer_id = p_customer_id
      and eg.status = 'COMPLETED'
  )
  select
    round((ra.inv_chi + en.inv_chi)::numeric, 4),
    round((ra.jew_num + en.jew_num)::numeric)::bigint
  into v_inv_chi, v_jew_dong
  from regular_agg ra
  cross join exchange_net en;

  v_new_inv_tier := pos_private.calc_investment_tier(v_inv_chi);
  v_new_jew_tier := pos_private.calc_jewelry_tier(v_jew_dong);

  insert into public.pos_customer_tiers (
    customer_id, investment_chi, investment_tier, jewelry_value_dong, jewelry_tier, source_sale_id, updated_at
  ) values (
    p_customer_id, v_inv_chi, v_new_inv_tier, v_jew_dong, v_new_jew_tier, p_source_sale_id, now()
  )
  on conflict (customer_id) do update set
    investment_chi = excluded.investment_chi,
    investment_tier = excluded.investment_tier,
    jewelry_value_dong = excluded.jewelry_value_dong,
    jewelry_tier = excluded.jewelry_tier,
    source_sale_id = coalesce(excluded.source_sale_id, public.pos_customer_tiers.source_sale_id),
    updated_at = now();

  if v_new_inv_tier <> v_old_inv_tier then
    insert into public.pos_customer_tier_history (
      customer_id, tier_group, old_tier, new_tier, accumulated_value, source_sale_id, source
    ) values (
      p_customer_id, 'INVESTMENT', v_old_inv_tier, v_new_inv_tier, v_inv_chi, p_source_sale_id, p_source
    );
  end if;

  if v_new_jew_tier <> v_old_jew_tier then
    insert into public.pos_customer_tier_history (
      customer_id, tier_group, old_tier, new_tier, accumulated_value, source_sale_id, source
    ) values (
      p_customer_id, 'JEWELRY', v_old_jew_tier, v_new_jew_tier, v_jew_dong, p_source_sale_id, p_source
    );
  end if;
end;
$$;

-- 5) Triggers on pos_sales and pos_sale_items (auto-recompute on sale/void/delivery)
create or replace function pos_private.trg_pos_sales_recompute_tier()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_source text;
begin
  if new.customer_id is null then
    return new;
  end if;

  if tg_op = 'INSERT' then
    if new.status = 'COMPLETED' then
      v_source := case when new.exchange_group_id is not null then 'EXCHANGE_COMPLETED' else 'SALE_COMPLETED' end;
      perform pos_private.recompute_customer_tier(new.customer_id, new.id, v_source);
    end if;
  elsif tg_op = 'UPDATE' then
    if new.status is distinct from old.status then
      if new.status = 'VOIDED' then
        v_source := case when new.exchange_group_id is not null then 'EXCHANGE_VOIDED' else 'SALE_VOIDED' end;
        perform pos_private.recompute_customer_tier(new.customer_id, new.id, v_source);
      elsif new.status = 'COMPLETED' then
        v_source := case when new.exchange_group_id is not null then 'EXCHANGE_COMPLETED' else 'SALE_COMPLETED' end;
        perform pos_private.recompute_customer_tier(new.customer_id, new.id, v_source);
      end if;
    elsif new.fulfillment_status is distinct from old.fulfillment_status and new.status = 'COMPLETED' then
      perform pos_private.recompute_customer_tier(new.customer_id, new.id, 'FULFILLED');
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_pos_sales_customer_tier on public.pos_sales;
create trigger trg_pos_sales_customer_tier
  after insert or update of status, fulfillment_status on public.pos_sales
  for each row
  execute function pos_private.trg_pos_sales_recompute_tier();

create or replace function pos_private.trg_pos_sale_items_recompute_tier()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_customer_id uuid;
  v_status text;
  v_source text;
begin
  select customer_id, status
    into v_customer_id, v_status
  from public.pos_sales
  where id = new.sale_id;

  if v_customer_id is not null and v_status = 'COMPLETED' then
    v_source := case when tg_op = 'INSERT' then 'SALE_COMPLETED' else 'FULFILLED' end;
    perform pos_private.recompute_customer_tier(v_customer_id, new.sale_id, v_source);
  end if;
  return new;
end;
$$;

drop trigger if exists trg_pos_sale_items_customer_tier on public.pos_sale_items;
create trigger trg_pos_sale_items_customer_tier
  after insert or update of qty_delivered on public.pos_sale_items
  for each row
  execute function pos_private.trg_pos_sale_items_recompute_tier();

-- 6) Public batch read RPC (no N+1) + detail RPC + read-only dry-run RPC
create or replace function public.pos_customer_tiers_batch(p_customer_ids uuid[])
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_result jsonb;
begin
  perform pos_private.require_pos_user();

  if p_customer_ids is null or array_length(p_customer_ids, 1) is null then
    return '{}'::jsonb;
  end if;

  select coalesce(
    jsonb_object_agg(
      t.customer_id::text,
      jsonb_build_object(
        'investment_chi', t.investment_chi,
        'investment_tier', t.investment_tier,
        'jewelry_value_dong', t.jewelry_value_dong,
        'jewelry_tier', t.jewelry_tier,
        'updated_at', t.updated_at
      )
    ),
    '{}'::jsonb
  )
  into v_result
  from public.pos_customer_tiers t
  where t.customer_id = any(p_customer_ids);

  return v_result;
end;
$$;

revoke all on function public.pos_customer_tiers_batch(uuid[]) from public;
grant execute on function public.pos_customer_tiers_batch(uuid[]) to authenticated, service_role;

create or replace function public.pos_get_customer_tier_detail(p_customer_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_tier jsonb;
  v_history jsonb;
begin
  perform pos_private.require_pos_user();

  select jsonb_build_object(
    'investment_chi', coalesce(t.investment_chi, 0),
    'investment_tier', coalesce(t.investment_tier, 'NONE'),
    'jewelry_value_dong', coalesce(t.jewelry_value_dong, 0),
    'jewelry_tier', coalesce(t.jewelry_tier, 'NONE'),
    'updated_at', t.updated_at
  )
  into v_tier
  from public.pos_customer_tiers t
  where t.customer_id = p_customer_id;

  if v_tier is null then
    v_tier := jsonb_build_object(
      'investment_chi', 0,
      'investment_tier', 'NONE',
      'jewelry_value_dong', 0,
      'jewelry_tier', 'NONE',
      'updated_at', null
    );
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', h.id,
        'tier_group', h.tier_group,
        'old_tier', h.old_tier,
        'new_tier', h.new_tier,
        'accumulated_value', h.accumulated_value,
        'source_sale_id', h.source_sale_id,
        'source', h.source,
        'created_at', h.created_at
      )
      order by h.created_at desc
    ),
    '[]'::jsonb
  )
  into v_history
  from (
    select *
    from public.pos_customer_tier_history
    where customer_id = p_customer_id
    order by created_at desc
    limit 20
  ) h;

  return jsonb_build_object('tier', v_tier, 'history', v_history);
end;
$$;

revoke all on function public.pos_get_customer_tier_detail(uuid) from public;
grant execute on function public.pos_get_customer_tier_detail(uuid) to authenticated, service_role;
