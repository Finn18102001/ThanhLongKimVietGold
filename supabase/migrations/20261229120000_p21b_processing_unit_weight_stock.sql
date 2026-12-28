-- P21b: chỉ gia công dùng KL bạc (products.weight); tồn cơ sở đích đủ catalog như Tồn kho hiện tại.
-- Snapshot defs: pos_private.create_processing_out, pos_private.list_processing_target_stock

create or replace function pos_private.sku_inventory_unit_weight_chi(
  p_weight_chi numeric,
  p_metal_class text,
  p_product_weight numeric,
  p_catalog_product_id text
)
returns numeric
language sql
immutable
set search_path to ''
as $$
  select case
    when upper(trim(coalesce(p_metal_class, ''))) like 'SILVER%' then
      case
        when coalesce(btrim(p_catalog_product_id), '') <> ''
          and coalesce(p_product_weight, 0) > 0
        then p_product_weight
        else coalesce(p_weight_chi, 0)
      end
    else coalesce(p_weight_chi, 0)
  end;
$$;

revoke all on function pos_private.sku_inventory_unit_weight_chi(numeric, text, numeric, text)
  from public, anon, authenticated;

create or replace function pos_private.list_processing_target_stock(p_branch_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
begin
  perform pos_private.require_processing_facility();
  if p_branch_id is null then
    raise exception 'Chọn cơ sở đích trước khi tải tồn' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.pos_branches b
    where b.id = p_branch_id and upper(b.code) = 'GCONG'
  ) then
    raise exception 'Cơ sở đích phải là cơ sở bán hàng, không phải xưởng' using errcode = 'P0001';
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'skuId', s.id,
      'sku', s.sku,
      'name', s.name,
      'brandName', br.name,
      'brandId', s.brand_id,
      'category', coalesce(nullif(trim(p.category), ''), 'Khác'),
      'productTypeId', p.product_type_id,
      'metalClass', p.metal_class,
      'marketPurityClass', s.market_purity_class,
      'isMarketGold', coalesce(s.is_market_gold, false),
      'quantity', coalesce(st.quantity, 0),
      'weightChi', pos_private.sku_inventory_unit_weight_chi(
        s.weight_chi, p.metal_class, p.weight, s.catalog_product_id
      ),
      'measuredWeightChi', case
        when p.weight is not null and p.weight::numeric > 0 then p.weight::numeric
        else null
      end,
      'imageUrl', p.image
    ) order by s.name asc, s.id asc)
    from public.pos_skus s
    left join public.pos_inventory_stock st
      on st.sku_id = s.id and st.branch_id = p_branch_id
    left join public.brands br on br.id = s.brand_id
    left join public.products p on p.id::text = s.catalog_product_id
    where (coalesce(s.is_active, false) = true or coalesce(s.is_market_gold, false) = true)
      and upper(coalesce(p.metal_class, '')) <> 'ACCESSORY'
  ), '[]'::jsonb);
end;
$$;

create or replace function pos_private.create_processing_out(
  p_lines jsonb,
  p_note text,
  p_facility_receiver_staff_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_actor text;
  v_note text := btrim(coalesce(p_note, ''));
  v_source uuid;
  v_facility uuid := pos_private.processing_facility_branch_id();
  v_gc_no text;
  v_order_id uuid;
  v_line jsonb;
  v_sku_id uuid;
  v_qty integer;
  v_sku record;
  v_unit_chi numeric(14,4);
  v_line_chi numeric(14,4);
  v_total_qty integer := 0;
  v_total_chi numeric(14,4) := 0;
  v_receiver public.pos_staff%rowtype;
begin
  v_actor := pos_private.require_admin();
  v_source := pos_private.require_current_branch_id();

  if p_facility_receiver_staff_id is null then
    raise exception 'Chọn tài khoản tiếp nhận tại xưởng gia công' using errcode = 'P0001';
  end if;

  select * into v_receiver
  from public.pos_staff s
  where s.id = p_facility_receiver_staff_id
    and s.is_active
    and s.role = 'PROCESSING_FACILITY'
    and s.branch_id = v_facility;

  if not found then
    raise exception 'Tài khoản tiếp nhận không hợp lệ hoặc không thuộc xưởng gia công' using errcode = 'P0001';
  end if;

  if v_note = '' then
    raise exception 'Vui lòng nhập ghi chú cho phiếu xuất gia công' using errcode = 'P0001';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Phiếu xuất gia công phải có ít nhất 1 sản phẩm' using errcode = 'P0001';
  end if;

  v_gc_no := pos_private.next_doc_no('PROCESSING');

  insert into public.pos_processing_orders (
    branch_id, source_branch_id, facility_branch_id, facility_receiver_staff_id,
    gc_no, status, note, actor_email
  )
  values (
    v_source, v_source, v_facility, p_facility_receiver_staff_id,
    v_gc_no, 'AT_FACILITY', v_note, v_actor
  )
  returning id into v_order_id;

  for v_line in select * from jsonb_array_elements(p_lines)
  loop
    v_sku_id := (v_line->>'skuId')::uuid;
    v_qty := coalesce((v_line->>'quantity')::integer, 0);
    if v_sku_id is null or v_qty <= 0 then
      raise exception 'Số lượng xuất gia công phải > 0' using errcode = 'P0001';
    end if;

    select
      s.id, s.sku, s.name, s.weight_chi,
      b.name as brand_name,
      p.metal_class,
      p.weight as product_weight,
      s.catalog_product_id as catalog_product_id
    into v_sku
    from public.pos_skus s
    left join public.brands b on b.id = s.brand_id
    left join public.products p on p.id::text = s.catalog_product_id
    where s.id = v_sku_id;

    if not found then
      raise exception 'Không tìm thấy mã hàng xuất gia công' using errcode = 'P0001';
    end if;
    if upper(coalesce(v_sku.metal_class, '')) = 'ACCESSORY' then
      raise exception 'Sản phẩm phụ (ACCESSORY) không được xuất đi gia công: %', v_sku.sku using errcode = 'P0001';
    end if;

    v_unit_chi := pos_private.sku_inventory_unit_weight_chi(
      v_sku.weight_chi, v_sku.metal_class, v_sku.product_weight, v_sku.catalog_product_id
    );
    v_line_chi := round((v_qty::numeric * v_unit_chi::numeric), 4);

    perform pos_private.apply_stock_change_at(
      v_source, v_sku_id, -v_qty, 'GC_OUT',
      'Xuất đi gia công ' || v_gc_no || ': ' || v_note,
      'PROCESSING_ORDER', v_order_id, v_actor, null, v_sku.brand_name
    );

    perform pos_private.ensure_inventory_stock_row(v_facility, v_sku_id);
    perform pos_private.apply_stock_change_at(
      v_facility, v_sku_id, v_qty, 'GC_FACILITY_IN',
      'Chuyển xưởng gia công ' || v_gc_no,
      'PROCESSING_ORDER', v_order_id, v_actor, null, v_sku.brand_name
    );

    insert into public.pos_processing_out_lines (
      order_id, sku_id, sku_snapshot, product_name_snapshot, brand_name_snapshot,
      quantity, weight_chi_snapshot, total_chi
    ) values (
      v_order_id, v_sku_id, v_sku.sku, v_sku.name, v_sku.brand_name,
      v_qty, v_unit_chi, v_line_chi
    );

    v_total_qty := v_total_qty + v_qty;
    v_total_chi := v_total_chi + v_line_chi;
  end loop;

  update public.pos_processing_orders
  set total_out_qty = v_total_qty,
      total_out_chi = round(v_total_chi, 4)
  where id = v_order_id;

  return pos_private.processing_order_json(v_order_id);
end;
$$;