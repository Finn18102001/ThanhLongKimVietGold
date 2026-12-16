-- P16 PO 2026-12-16: Vàng thị trường bán được khi bảng giá nhóm sell=0.
-- Fallback: pos_inventory_stock.last_cost_dong (giá vốn món) — khớp D9 Phase 1.
-- Snapshot: tlkv_backup_20261110._routines_p16_mg_sell_fallback

create table if not exists tlkv_backup_20261110._routines_p16_mg_sell_fallback (
  schema_name text not null,
  proname text not null,
  identity_args text not null,
  definition text not null,
  snapped_at timestamptz not null default now(),
  primary key (schema_name, proname, identity_args, snapped_at)
);

insert into tlkv_backup_20261110._routines_p16_mg_sell_fallback (
  schema_name, proname, identity_args, definition
)
select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid), pg_get_functiondef(p.oid)
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'pos_private' and p.proname = 'compute_gold_unit'
  and not exists (
    select 1
    from tlkv_backup_20261110._routines_p16_mg_sell_fallback b
    where b.schema_name = n.nspname
      and b.proname = p.proname
      and b.identity_args = pg_get_function_identity_arguments(p.oid)
      and b.snapped_at > now() - interval '1 day'
  );

create or replace function pos_private.compute_gold_unit(p_sku pos_skus)
 returns table(gold_unit_dong bigint, gold_sell_dong bigint, price_row_id text)
 language plpgsql
 stable security definer
 set search_path to ''
as $function$
declare
  v_sell numeric;
  v_row text;
  v_class text;
  v_board numeric := coalesce(nullif(p_sku.board_unit_chi, 0), 1);
  v_mode text := upper(coalesce(nullif(trim(p_sku.sell_pricing_mode), ''), 'LINK'));
  v_hl numeric := p_sku.sell_pricing_hl;
  v_mult numeric := p_sku.sell_pricing_multiplier;
  v_labor bigint := coalesce(p_sku.labor_fee_dong, 0);
  v_per_chi numeric;
  v_unit_no_stone bigint;
  v_last_cost bigint;
begin
  if upper(trim(coalesce(p_sku.receive_metal_kind, ''))) = 'SILVER' then
    if p_sku.manual_sell_dong is null or p_sku.manual_sell_dong <= 0 then
      raise exception 'SKU bạc % chưa có giá bán thủ công hợp lệ', p_sku.sku
        using errcode = 'P0001';
    end if;
    gold_unit_dong := p_sku.manual_sell_dong;
    gold_sell_dong := 0;
    price_row_id := coalesce(p_sku.price_row_id, '');
    return next;
    return;
  end if;

  if not coalesce(p_sku.is_market_gold, false)
     and p_sku.price_row_id is null
     and p_sku.manual_sell_dong is not null
     and p_sku.manual_sell_dong > 0 then
    gold_unit_dong := p_sku.manual_sell_dong;
    gold_sell_dong := 0;
    price_row_id := '';
    return next;
    return;
  end if;

  if coalesce(p_sku.is_market_gold, false) then
    v_class := pos_private.market_gold_class(p_sku.id);
    select r.price_row_id, r.sell into v_row, v_sell from pos_private.market_gold_price_row(v_class) r;
    -- PO 2026-12-16: thiếu/giá bán nhóm ≤ 0 → dùng last_cost món (không chặn bán).
    if v_row is null or v_sell is null or v_sell <= 0 then
      select st.last_cost_dong into v_last_cost
      from public.pos_inventory_stock st
      where st.sku_id = p_sku.id;
      if v_last_cost is null or v_last_cost <= 0 then
        raise exception 'Nhóm vàng thị trường % chưa có giá bán trên bảng giá và SKU chưa có giá vốn để bán.',
          case v_class when '9999' then '999.9' when '999' then '99.9' when '9' then '9 (vàng tây)' when 'SILVER' then 'Bạc' else v_class end
          using errcode = 'P0001';
      end if;
      gold_unit_dong := v_last_cost;
      gold_sell_dong := 0;
      price_row_id := coalesce(v_row, '');
      return next;
      return;
    end if;
  else
    if p_sku.price_row_id is null then
      raise exception 'SKU % chưa gắn bảng giá và chưa có giá bán gợi ý thủ công', p_sku.sku
        using errcode = 'P0001';
    end if;
    v_row := p_sku.price_row_id;
    select r.sell into v_sell from public.gold_price_rows r where r.id = p_sku.price_row_id;
    if v_sell is null then
      raise exception 'Không tìm thấy dòng giá cho SKU %', p_sku.sku using errcode = 'P0001';
    end if;
    if v_sell <= 0 then
      raise exception 'Giá bán trên bảng giá không hợp lệ cho SKU %', p_sku.sku using errcode = 'P0001';
    end if;
  end if;

  gold_sell_dong := round(v_sell)::bigint;
  price_row_id := v_row;
  v_per_chi := v_sell / v_board;

  if v_mode = 'HESO'
     and not coalesce(p_sku.is_market_gold, false)
     and v_hl is not null and v_hl > 0 and v_hl <= 1
     and v_mult is not null and v_mult > 0 then
    v_unit_no_stone := round((v_per_chi * p_sku.weight_chi * v_hl + v_labor) * v_mult)::bigint;
    gold_unit_dong := v_unit_no_stone - v_labor;
  else
    gold_unit_dong := (round(v_sell * p_sku.weight_chi / v_board))::bigint;
  end if;

  return next;
end;
$function$;

revoke all on function pos_private.compute_gold_unit(public.pos_skus) from public, anon;
grant execute on function pos_private.compute_gold_unit(public.pos_skus) to authenticated, service_role;
