-- PO 2026-12-15: Hàm lượng (HĐ in + Excel) = HL/tuổi vàng của món, KHÔNG lấy purity bảng giá link.
-- Root cause: P1-04 (2026-11-11) dùng gold_price_rows.purity làm nguồn phủ cột — sai nghiệp vụ trang sức link Vàng Ta.

-- Snapshot routines trước khi đổi (rollback đối chiếu).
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
      'pre item-HL-not-board-purity 2026-12-15'
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname, p.proname) in (
      ('pos_private', 'sku_purity'),
      ('public', 'pos_export_documents'),
      ('public', 'pos_export_transactions'),
      ('public', 'pos_list_form02')
    );
  end if;
end
$snap$;

-- Hàm lượng hiện tại của 1 mã hàng: tuổi vàng SP → (vàng thị trường) tuổi vàng dòng mua.
-- CẤM fallback gold_price_rows.purity (nhãn dòng giá ≠ HL món).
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
    )
  );
$function$;

revoke all on function pos_private.sku_purity(uuid) from public, anon, authenticated;

-- Patch export / form02: bỏ ưu tiên / fallback price_row_purity trên cột Hàm lượng.
do $patch$
declare
  r record;
  def text;
  next_def text;
begin
  for r in
    select p.oid, n.nspname, p.proname
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname, p.proname) in (
      ('public', 'pos_export_documents'),
      ('public', 'pos_export_transactions'),
      ('public', 'pos_list_form02')
    )
  loop
    def := pg_get_functiondef(r.oid);
    next_def := def;

    -- Sale lines: was board purity first → item HL via sku_purity only.
    next_def := replace(
      next_def,
      'coalesce(pos_private.price_row_purity(si.price_row_id), pos_private.sku_purity(si.sku_id))',
      'pos_private.sku_purity(si.sku_id)'
    );

    -- Buy / form02 lines: typed gold_age → sku (no board).
    next_def := replace(
      next_def,
      'coalesce(nullif(trim(bi.gold_age), ''''), pos_private.price_row_purity(bi.price_row_id), pos_private.sku_purity(bi.sku_id))',
      'coalesce(nullif(trim(bi.gold_age), ''''), pos_private.sku_purity(bi.sku_id))'
    );
    next_def := replace(
      next_def,
      'coalesce(nullif(trim(i.gold_age), ''''), pos_private.price_row_purity(i.price_row_id), pos_private.sku_purity(i.sku_id))',
      'coalesce(nullif(trim(i.gold_age), ''''), pos_private.sku_purity(i.sku_id))'
    );

    if next_def is distinct from def then
      execute next_def;
    else
      raise notice 'No price_row_purity coalesce patch applied for %.%', r.nspname, r.proname;
    end if;
  end loop;
end
$patch$;

-- Keep list RPC grants (body unchanged; still calls sku_purity).
revoke all on function public.pos_list_sku_purity(uuid[]) from public, anon;
grant execute on function public.pos_list_sku_purity(uuid[]) to authenticated;
grant execute on function public.pos_list_sku_purity(uuid[]) to service_role;
