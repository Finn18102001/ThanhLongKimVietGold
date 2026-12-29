-- YC thu: thành tiền dòng = giá SP trước voucher; giảm chỉ ở tổng kết (Tổng đề xuất = tạm tính - voucher).

do $snap$
begin
  if to_regclass('tlkv_backup_20261110._routine_snapshots') is not null then
    insert into tlkv_backup_20261110._routine_snapshots (schema_name, proname, identity_args, definition, note)
    select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid), pg_get_functiondef(p.oid),
      'pre yc voucher gross line amounts 2026-12-29'
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname, p.proname) in (
      ('pos_private', 'employee_cash_yc_lines_from_sale'),
      ('pos_private', 'employee_cash_yc_hydrate_lines')
    )
    on conflict do nothing;
  end if;
end
$snap$;

create or replace function pos_private.employee_cash_yc_lines_from_sale(p_sale_id uuid)
returns jsonb
language sql
stable
security definer
set search_path to ''
as $function$
  select coalesce(jsonb_agg(
    jsonb_build_object(
      'name', coalesce(si.product_name_snapshot, si.sku_snapshot, 'Hàng'),
      'skuId', si.sku_id,
      'msp', coalesce(
        (select lp.msp from public.pos_label_pieces lp
          where lp.sku_id = si.sku_id and lp.msp is not null
          order by lp.created_at desc limit 1),
        (select u.shared_product_code from public.pos_inventory_units u
          where u.sku_id = si.sku_id and u.shared_product_code is not null
          order by u.created_at desc limit 1)
      ),
      'purity', pos_private.sku_purity(si.sku_id),
      'unit', 'chiếc',
      'quantity', coalesce(si.quantity, 1),
      'weight', si.weight_chi,
      'unitPriceDong', si.unit_price_dong,
      'amountDong', si.total_price_dong
    ) order by si.id
  ), '[]'::jsonb)
  from public.pos_sale_items si
  where si.sale_id = p_sale_id;
$function$;

create or replace function pos_private.employee_cash_yc_hydrate_lines(
  p_source_type text,
  p_source_id uuid,
  p_snapshot jsonb,
  p_content text default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_fresh jsonb;
  v_need boolean := false;
  v_elem jsonb;
begin
  if p_source_id is null then
    return coalesce(p_snapshot, '[]'::jsonb);
  end if;
  if coalesce(p_content, '') ilike '%NET đổi hàng%' then
    return coalesce(p_snapshot, '[]'::jsonb);
  end if;

  if p_source_type = 'sale' then
    v_fresh := pos_private.employee_cash_yc_lines_from_sale(p_source_id);
    if v_fresh is not null and jsonb_array_length(v_fresh) > 0 then
      return v_fresh;
    end if;
    return coalesce(p_snapshot, '[]'::jsonb);
  elsif p_source_type = 'buy' then
    v_fresh := pos_private.employee_cash_yc_lines_from_buy(p_source_id);
    if v_fresh is null or jsonb_array_length(v_fresh) = 0 then
      return coalesce(p_snapshot, '[]'::jsonb);
    end if;
    if p_snapshot is null or jsonb_array_length(p_snapshot) = 0 then
      return v_fresh;
    end if;
    for v_elem in select * from jsonb_array_elements(p_snapshot) loop
      if v_elem->>'quantity' is null
        or nullif(trim(coalesce(v_elem->>'purity', '')), '') is null
      then
        v_need := true;
        exit;
      end if;
    end loop;
    if v_need then
      return v_fresh;
    end if;
    return p_snapshot;
  end if;

  return coalesce(p_snapshot, '[]'::jsonb);
end;
$function$;

revoke all on function pos_private.employee_cash_yc_lines_from_sale(uuid) from public, anon, authenticated;
revoke all on function pos_private.employee_cash_yc_hydrate_lines(text, uuid, jsonb, text) from public, anon, authenticated;