-- PO 2026-12-15 (refine): Hàm lượng = tuổi/HL món khi đã nhập;
-- chỉ khi SP không có products.gold_age (vd Bông Lúa 0.1 Chỉ) mới lấy purity bảng giá link.
-- Giữ: export bán dùng sku_purity (không ưu tiên board trước HL món) — đã chốt ở 20261215143000.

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
      'pre sku_purity board fallback when no item HL 2026-12-15'
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'pos_private'
      and p.proname = 'sku_purity';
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
      -- Chỉ khi chưa nhập HL món: dùng purity dòng bảng giá đang gắn (vd Bông Lúa 0.1 Chỉ).
      select pos_private.price_row_purity(s.price_row_id)
      from public.pos_skus s
      where s.id = p_sku_id
    )
  );
$function$;

revoke all on function pos_private.sku_purity(uuid) from public, anon, authenticated;
