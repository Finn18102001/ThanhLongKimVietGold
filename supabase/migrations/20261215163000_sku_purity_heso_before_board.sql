-- PO 2026-12-15: Hàm lượng hiển thị — nếu chưa có products.gold_age nhưng SKU HESO
-- (vd import 610 sót ô HL, sell_pricing_hl ≈ 0.62–0.63) thì KHÔNG lấy purity bảng giá Vàng Ta 999,9.
-- Thứ tự: gold_age → MG buy age → HESO class (610 / 420) → board (Bông Lúa…).

do $snap$
begin
  if to_regclass('tlkv_backup_20261110._routine_snapshots') is not null then
    insert into tlkv_backup_20261110._routine_snapshots (
      schema_name, proname, identity_args, definition, note
    )
    select
      n.nspname,
      p.proname,
      pg_get_function_identity_arguments(p.oid),
      pg_get_functiondef(p.oid),
      'pre sku_purity HESO before board 2026-12-15'
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'pos_private' and p.proname = 'sku_purity';
  end if;
end
$snap$;

create or replace function pos_private.sku_purity(p_sku_id uuid)
returns text
language sql
stable
security definer
set search_path to ''
as $function$
  select coalesce(
    (
      select rtrim(rtrim(to_char(p.gold_age, 'FM9990.000'), '0'), '.')
      from public.pos_skus s
      join public.products p on p.id = s.catalog_product_id
      where s.id = p_sku_id and p.gold_age is not null
    ),
    (
      select nullif(trim(bi.gold_age), '')
      from public.pos_buy_items bi
      join public.pos_skus s on s.id = bi.sku_id and s.is_market_gold
      where bi.sku_id = p_sku_id and nullif(trim(bi.gold_age), '') is not null
      limit 1
    ),
    (
      -- HESO đã lưu HL tính giá nhưng Excel sót products.gold_age → suy class trước board.
      select case
        when s.sell_pricing_mode = 'HESO'
          and s.sell_pricing_hl is not null
          and s.sell_pricing_hl >= 0.60
          and s.sell_pricing_hl <= 0.64
          then '610'
        when s.sell_pricing_mode = 'HESO'
          and s.sell_pricing_hl is not null
          and s.sell_pricing_hl >= 0.41
          and s.sell_pricing_hl <= 0.43
          then '420'
        else null
      end
      from public.pos_skus s
      where s.id = p_sku_id
    ),
    (
      select pos_private.price_row_purity(s.price_row_id)
      from public.pos_skus s
      where s.id = p_sku_id
    )
  );
$function$;

revoke all on function pos_private.sku_purity(uuid) from public, anon, authenticated;

-- Backfill: Excel import 610 hôm nay (và mọi SKU HESO 610-class) thiếu gold_age.
update public.products p
set gold_age = 610
from public.pos_skus sk
where sk.catalog_product_id = p.id
  and p.gold_age is null
  and sk.sell_pricing_mode = 'HESO'
  and sk.sell_pricing_hl is not null
  and sk.sell_pricing_hl >= 0.60
  and sk.sell_pricing_hl <= 0.64;
