-- PO 2026-12-18 (t179u): bạc không dùng Hàm lượng.
--  (1) Hủy backfill gold_age = weight_chi của 20261218223000: trả products.gold_age về giá trị cũ (backup),
--      chỉ dòng chưa bị sửa sau backfill.
--  (2) pos_private.sku_is_silver: receive_metal_kind (chốt lúc nhập) thắng metal_class — có SKU vàng 10K
--      bị gán nhầm SILVER_*; thêm bạc thị trường (market_purity_class = SILVER). Dùng cho "isSilver"
--      của pos_export_documents (Excel bỏ trống HL bạc).

update public.products p
set gold_age = b.old_gold_age
from tlkv_backup_20261110.products_gold_age_silver_20261218 b
where p.id = b.product_id
  and p.gold_age = b.new_gold_age;

insert into tlkv_backup_20261110._routine_snapshots (schema_name, proname, identity_args, definition, note)
select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid), pg_get_functiondef(p.oid),
  'pre sku_is_silver receive-kind-first 2026-12-18'
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'pos_private' and p.proname = 'sku_is_silver';

create or replace function pos_private.sku_is_silver(p_sku_id uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select coalesce((
    select case upper(coalesce(s.receive_metal_kind, ''))
      when 'SILVER' then true
      when 'GOLD' then false
      else upper(coalesce(p.metal_class, '')) like 'SILVER%'
        or upper(coalesce(s.market_purity_class, '')) = 'SILVER'
    end
    from public.pos_skus s
    left join public.products p on p.id = s.catalog_product_id
    where s.id = p_sku_id
  ), false);
$function$;

revoke all on function pos_private.sku_is_silver(uuid) from public, anon, authenticated;
