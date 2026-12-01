-- P10: pos_employee_gold_search_skus khớp catalog Bán hàng
-- (is_active OR is_market_gold) + limit cao hơn cho table picker.
-- Không tạo bảng public (§32.1 N/A). Snapshot function → tlkv_backup_20261110.

create schema if not exists tlkv_backup_20261110;

create table if not exists tlkv_backup_20261110._routines_gold_search_20261130 (
  backed_up_at timestamptz not null default now(),
  schema_name text not null,
  proname text not null,
  definition text not null
);

insert into tlkv_backup_20261110._routines_gold_search_20261130 (schema_name, proname, definition)
select n.nspname, p.proname, pg_get_functiondef(p.oid)
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'pos_employee_gold_search_skus';

create or replace function public.pos_employee_gold_search_skus(
  p_query text default '',
  p_limit integer default 100
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
set row_security = off
as $$
declare
  v_q text := trim(coalesce(p_query, ''));
  v_items jsonb;
begin
  perform pos_private.require_pos_user();
  -- Same sellable set as POS Bán hàng: active SKUs + market gold/silver (soft-inactive OK).
  select coalesce(jsonb_agg(row_to_json(t)::jsonb), '[]'::jsonb)
  into v_items
  from (
    select
      sk.id as "skuId",
      sk.sku as "skuCode",
      sk.name as "skuName",
      coalesce(inv.quantity, 0) as "storeQuantity"
    from public.pos_skus sk
    left join public.pos_inventory_stock inv on inv.sku_id = sk.id
    where (
        coalesce(sk.is_active, false) = true
        or coalesce(sk.is_market_gold, false) = true
      )
      and (
        v_q = ''
        or sk.sku ilike '%' || v_q || '%'
        or sk.name ilike '%' || v_q || '%'
      )
    order by
      case when v_q <> '' and sk.sku ilike v_q || '%' then 0 else 1 end,
      sk.sku
    limit greatest(1, least(coalesce(p_limit, 100), 200))
  ) t;
  return jsonb_build_object('items', v_items);
end;
$$;

revoke all on function public.pos_employee_gold_search_skus(text, integer) from public, anon;
grant execute on function public.pos_employee_gold_search_skus(text, integer) to authenticated, service_role;

comment on function public.pos_employee_gold_search_skus(text, integer) is
  'P10 Quỹ vàng: search SKU cùng phạm vi Bán hàng (is_active OR is_market_gold), limit ≤200.';
