-- PO 2026-12-18:
--  (1) Bạc import Excel: products.gold_age = «Định lượng kim loại (chỉ)» (= weight_chi dòng nhập).
--      Backfill phiếu «Nhập hàng Excel» từ 16/12/2026 (bỏ phiếu hủy), dòng weight > 0, gold_age null,
--      weight tối đa 3 chữ số thập phân (PO: dòng > 3 số lẻ phải sửa file, không cắt).
--  (2) Xuất Excel hóa đơn: thêm "isSilver" để client in HL bạc nguyên giá trị (không quy đổi 417/610).
--  (3) pos_export_transactions: gỡ lại fallback gold_price_rows.purity bị 20261216193000 đưa trở lại
--      (rule 20261215143000: HL = HL món, cấm board purity).

-- Snapshot routines trước khi đổi.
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
      'pre silver-import-gold-age-from-weight 2026-12-18'
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname, p.proname) in (
      ('public', 'pos_export_documents'),
      ('public', 'pos_export_transactions')
    );
  end if;
end
$snap$;

-- (1) Backfill gold_age bạc import, có bảng backup để rollback / truy vết.
create table if not exists tlkv_backup_20261110.products_gold_age_silver_20261218 (
  product_id text primary key,
  sku text not null,
  receipt_no text not null,
  old_gold_age numeric,
  new_gold_age numeric not null,
  backed_up_at timestamptz not null default now()
);
-- Backup schema không expose Data API.
revoke all on tlkv_backup_20261110.products_gold_age_silver_20261218 from public, anon, authenticated;

with targets as (
  select distinct on (sk.catalog_product_id)
    sk.catalog_product_id as product_id,
    sk.sku,
    r.receipt_no,
    p.gold_age as old_gold_age,
    pi.weight_chi as new_gold_age
  from public.pos_purchase_receipts r
  join public.pos_purchase_items pi on pi.receipt_id = r.id
  join public.pos_skus sk on sk.id = pi.sku_id
  join public.products p on p.id = sk.catalog_product_id
  where r.created_at >= timestamptz '2026-12-16 00:00:00+07'
    and r.reason = 'Nhập hàng Excel'
    and r.status is distinct from 'CANCELLED'
    and r.voided_at is null
    and (
      upper(coalesce(p.metal_class, '')) like 'SILVER%'
      or upper(coalesce(sk.receive_metal_kind, '')) = 'SILVER'
    )
    and p.gold_age is null
    and pi.weight_chi > 0
    and pi.weight_chi <= 1000
    and pi.weight_chi = round(pi.weight_chi, 3)
  order by sk.catalog_product_id, r.created_at desc
)
insert into tlkv_backup_20261110.products_gold_age_silver_20261218 (
  product_id, sku, receipt_no, old_gold_age, new_gold_age
)
select product_id, sku, receipt_no, old_gold_age, new_gold_age
from targets
on conflict (product_id) do nothing;

update public.products p
set gold_age = b.new_gold_age
from tlkv_backup_20261110.products_gold_age_silver_20261218 b
where p.id = b.product_id
  and p.gold_age is null;

-- (2) Helper: SKU là bạc (metal_class SILVER_* hoặc receive_metal_kind SILVER).
create or replace function pos_private.sku_is_silver(p_sku_id uuid)
returns boolean
language sql
stable
security definer
set search_path to ''
as $function$
  select coalesce((
    select upper(coalesce(p.metal_class, '')) like 'SILVER%'
        or upper(coalesce(s.receive_metal_kind, '')) = 'SILVER'
    from public.pos_skus s
    left join public.products p on p.id = s.catalog_product_id
    where s.id = p_sku_id
  ), false);
$function$;

revoke all on function pos_private.sku_is_silver(uuid) from public, anon, authenticated;

do $patch$
declare
  def text;
  next_def text;
  v_step text;
begin
  -- pos_export_documents: thêm cột is_silver vào mọi nhánh union + output "isSilver".
  def := pg_get_functiondef('public.pos_export_documents'::regproc);
  next_def := def;

  v_step := 'sale';
  next_def := replace(
    next_def,
    'pos_private.sku_purity(si.sku_id) as purity,',
    'pos_private.sku_purity(si.sku_id) as purity,
      pos_private.sku_is_silver(si.sku_id) as is_silver,'
  );
  v_step := 'buy';
  next_def := replace(
    next_def,
    'coalesce(nullif(trim(bi.gold_age), ''''), pos_private.sku_purity(bi.sku_id)),',
    'coalesce(nullif(trim(bi.gold_age), ''''), pos_private.sku_purity(bi.sku_id)),
      pos_private.sku_is_silver(bi.sku_id),'
  );
  v_step := 'receipt';
  next_def := replace(
    next_def,
    'pos_private.sku_purity(pi.sku_id),',
    'pos_private.sku_purity(pi.sku_id),
      pos_private.sku_is_silver(pi.sku_id),'
  );
  v_step := 'empty';
  next_def := replace(
    next_def,
    'null::text,
      0
    from limited_enriched d',
    'null::text,
      false,
      0
    from limited_enriched d'
  );
  v_step := 'output';
  next_def := replace(
    next_def,
    'l.purity as "purity"',
    'l.purity as "purity",
      l.is_silver as "isSilver"'
  );

  if (length(next_def) - length(replace(next_def, 'sku_is_silver', ''))) / length('sku_is_silver') <> 3
     or position('l.is_silver as "isSilver"' in next_def) = 0
     or position('false,
      0
    from limited_enriched d' in next_def) = 0 then
    raise exception 'pos_export_documents patch không khớp định nghĩa hiện tại';
  end if;
  execute next_def;

  -- pos_export_transactions: bỏ board purity (giống 20261215143000).
  def := pg_get_functiondef('public.pos_export_transactions'::regproc);
  next_def := replace(
    def,
    'coalesce(pos_private.price_row_purity(si.price_row_id), pos_private.sku_purity(si.sku_id))',
    'pos_private.sku_purity(si.sku_id)'
  );
  next_def := replace(
    next_def,
    'coalesce(nullif(trim(bi.gold_age), ''''), pos_private.price_row_purity(bi.price_row_id), pos_private.sku_purity(bi.sku_id))',
    'coalesce(nullif(trim(bi.gold_age), ''''), pos_private.sku_purity(bi.sku_id))'
  );
  if position('price_row_purity' in next_def) > 0 then
    raise exception 'pos_export_transactions vẫn còn price_row_purity sau patch';
  end if;
  if next_def is distinct from def then
    execute next_def;
  end if;
end
$patch$;
