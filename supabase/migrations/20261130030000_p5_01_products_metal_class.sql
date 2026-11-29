-- P5-01: products.metal_class + Order receive + product admin list filter
-- Backup: tlkv_backup_20261110._routines__p5_01_metal_class

alter table public.products
  add column if not exists metal_class text;

do $$ begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'products_metal_class_check'
  ) then
    alter table public.products
      add constraint products_metal_class_check
      check (
        metal_class is null
        or metal_class in (
          'GOLD_INVESTMENT', 'GOLD_JEWELRY', 'SILVER_INVESTMENT', 'SILVER_JEWELRY'
        )
      );
  end if;
end $$;

comment on column public.products.metal_class is
  'P5-01 Loại vàng/bạc cố định; null = chưa biết. Không CRUD bảng.';

-- products already granted to authenticated/service_role; no new table (§32.1 N/A).

create or replace function pos_private.create_order_jewelry_sku(
  p_name text, p_brand_id uuid, p_category_id uuid, p_price_row_id text, p_price_note text,
  p_weight_chi numeric, p_sku_prefix text, p_visible boolean, p_product_type_id uuid,
  p_metal_class text
)
returns table(sku_id uuid, sku_code text)
language plpgsql
security definer
set search_path to 'public'
as $function$
#variable_conflict use_column
declare
  v_name text := nullif(trim(coalesce(p_name, '')), '');
  v_prefix text;
  v_next integer;
  v_code text;
  v_slug text;
  v_category text := '';
  v_board numeric := 1;
  v_row_id text := nullif(trim(coalesce(p_price_row_id, '')), '');
  v_weight numeric := p_weight_chi;
  v_sku_id uuid;
  v_visible boolean := coalesce(p_visible, false);
  v_metal text := nullif(upper(trim(coalesce(p_metal_class, ''))), '');
begin
  if v_name is null then
    raise exception 'Tên sản phẩm là bắt buộc' using errcode = '22023';
  end if;
  if p_brand_id is null or not exists (select 1 from public.brands b where b.id = p_brand_id) then
    raise exception 'Thương hiệu là bắt buộc' using errcode = '22023';
  end if;

  if v_metal is null then
    raise exception 'Loại vàng/bạc là bắt buộc' using errcode = '22023';
  end if;
  if v_metal not in ('GOLD_INVESTMENT', 'GOLD_JEWELRY', 'SILVER_INVESTMENT', 'SILVER_JEWELRY') then
    raise exception 'Loại vàng/bạc không hợp lệ' using errcode = '22023';
  end if;

  v_prefix := upper(regexp_replace(coalesce(nullif(trim(p_sku_prefix), ''), 'TLKVTS'), '[^A-Za-z0-9]', '', 'g'));
  if v_prefix is null or length(v_prefix) < 2 or length(v_prefix) > 12 then
    raise exception 'Mã đầu sản phẩm Order phải từ 2 đến 12 ký tự chữ hoặc số' using errcode = '22023';
  end if;

  if v_row_id is not null and not exists (select 1 from public.gold_price_rows g where g.id = v_row_id) then
    raise exception 'Dòng bảng giá không tồn tại' using errcode = '22023';
  end if;

  if p_category_id is not null then
    select c.name into v_category
    from public.categories c
    where c.id = p_category_id;
    if v_category is null then
      raise exception 'Danh mục không tồn tại' using errcode = '22023';
    end if;
    if not exists (
      select 1 from public.brand_categories bc
      where bc.brand_id = p_brand_id and bc.category_id = p_category_id
    ) then
      raise exception 'Danh mục "%" chưa được liên kết với thương hiệu này. Liên kết ở /admin website trước khi nhập.', v_category
        using errcode = '22023';
    end if;
  end if;

  if p_product_type_id is not null and not exists (
    select 1 from public.product_types t where t.id = p_product_type_id and t.is_active
  ) then
    raise exception 'Loại sản phẩm không tồn tại hoặc đã ngừng dùng' using errcode = '22023';
  end if;

  if v_weight is not null and v_weight < 0 then
    raise exception 'Định lượng không hợp lệ' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(hashtext('tlkv-order-jewelry-' || v_prefix)::bigint);

  select coalesce(max(substring(code from length(v_prefix) + 1)::integer), 0) + 1
  into v_next
  from (
    select s.sku as code
    from public.pos_skus s
    where s.sku ~ ('^' || v_prefix || '[0-9]{6}$')
    union all
    select p.id as code
    from public.products p
    where p.id ~ ('^' || v_prefix || '[0-9]{6}$')
  ) codes;

  v_code := v_prefix || lpad(v_next::text, 6, '0');
  v_slug := lower(v_code);

  if v_row_id is not null then
    select case when g.product ~* '0\.1[[:space:]]*chỉ' then 0.1 else 1 end
    into v_board
    from public.gold_price_rows g
    where g.id = v_row_id;
  end if;

  insert into public.products (
    id, name, slug, brand_id, category_id, category, product_type_id, metal_class,
    price_text, price_row_id, weight, image, is_active,
    is_featured, is_best_seller, is_hot
  ) values (
    v_code, v_name, v_slug, p_brand_id, p_category_id, coalesce(v_category, ''), p_product_type_id, v_metal,
    left(coalesce(p_price_note, ''), 500), v_row_id,
    case when v_weight is null or v_weight <= 0 then null else v_weight end,
    '', v_visible, false, false, false
  );

  select s.id into v_sku_id
  from public.pos_skus s
  where s.catalog_product_id = v_code
  limit 1;

  if v_sku_id is null then
    raise exception 'Không tạo được mã kho cho sản phẩm Order' using errcode = 'P0001';
  end if;

  update public.pos_skus s
  set sku = v_code, name = v_name, brand_id = p_brand_id, price_row_id = v_row_id,
      weight_chi = coalesce(nullif(v_weight, 0), 1), board_unit_chi = coalesce(v_board, 1),
      is_active = v_visible, is_order_jewelry = true, is_market_gold = false
  where s.id = v_sku_id;

  insert into public.pos_inventory_stock (sku_id, quantity)
  values (v_sku_id, 0)
  on conflict on constraint pos_inventory_stock_pkey do nothing;

  return query select v_sku_id, v_code;
end;
$function$;

create or replace function pos_private.create_order_jewelry_sku(
  p_name text, p_brand_id uuid, p_category_id uuid, p_price_row_id text, p_price_note text,
  p_weight_chi numeric, p_sku_prefix text, p_visible boolean, p_product_type_id uuid
)
returns table(sku_id uuid, sku_code text)
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  raise exception 'Loại vàng/bạc là bắt buộc khi tạo sản phẩm Order' using errcode = '22023';
end;
$function$;

revoke all on function pos_private.create_order_jewelry_sku(text, uuid, uuid, text, text, numeric, text, boolean, uuid, text) from public;
grant execute on function pos_private.create_order_jewelry_sku(text, uuid, uuid, text, text, numeric, text, boolean, uuid, text) to service_role;

CREATE OR REPLACE FUNCTION public.pos_receive_order_purchase(p_idempotency_key text, p_supplier_name text, p_reason text, p_items jsonb, p_paid_dong bigint DEFAULT NULL::bigint, p_payment_method text DEFAULT 'CASH'::text, p_goods_status text DEFAULT 'RECEIVED'::text, p_expected_receive_at date DEFAULT NULL::date, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_existing jsonb;
  v_item jsonb;
  v_order jsonb;
  v_out jsonb := '[]'::jsonb;
  v_codes jsonb := '[]'::jsonb;
  v_sku uuid;
  v_code text;
  v_weight numeric;
  v_result jsonb;
begin
  perform pos_private.require_admin();

  select k.response into v_existing
  from public.pos_idempotency_keys k
  where k.key = trim(p_idempotency_key);

  if v_existing is not null
     and coalesce(v_existing ->> 'status', '') <> 'pending'
     and v_existing ? 'receipt_id' then
    return v_existing;
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Danh sách hàng trống' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_order := v_item -> 'order_product';
    if v_order is not null and jsonb_typeof(v_order) = 'object' then
      v_weight := nullif(v_item ->> 'weight_chi', '')::numeric;
      select created.sku_id, created.sku_code
      into v_sku, v_code
      from pos_private.create_order_jewelry_sku(
        v_order ->> 'name',
        nullif(v_order ->> 'brand_id', '')::uuid,
        nullif(v_order ->> 'category_id', '')::uuid,
        nullif(v_order ->> 'price_row_id', ''),
        v_order ->> 'price_note',
        coalesce(nullif(v_order ->> 'weight_chi', '')::numeric, v_weight),
        v_order ->> 'sku_prefix',
        coalesce((v_order ->> 'visible')::boolean, false),
        nullif(v_order ->> 'product_type_id', '')::uuid,
        nullif(v_order ->> 'metal_class', '')
      ) as created;

      v_item := (v_item - 'order_product') || jsonb_build_object('sku_id', v_sku);
      v_codes := v_codes || jsonb_build_array(v_code);
    end if;
    v_out := v_out || jsonb_build_array(v_item);
  end loop;

  v_result := pos_private.receive_purchase(
    p_idempotency_key,
    p_supplier_name,
    p_reason,
    v_out,
    p_paid_dong,
    p_payment_method,
    p_goods_status,
    p_expected_receive_at,
    p_note
  );

  return v_result || jsonb_build_object('orderSkus', v_codes);
end;
$function$;

revoke all on function public.pos_receive_order_purchase(text, text, text, jsonb, bigint, text, text, date, text) from public, anon;
grant execute on function public.pos_receive_order_purchase(text, text, text, jsonb, bigint, text, text, date, text) to authenticated, service_role;

drop function if exists public.pos_list_product_admin(text, uuid, uuid, uuid, text, text, text, integer, integer, text, uuid);

CREATE OR REPLACE FUNCTION public.pos_list_product_admin(p_q text DEFAULT NULL::text, p_brand_id uuid DEFAULT NULL::uuid, p_category_id uuid DEFAULT NULL::uuid, p_product_type_id uuid DEFAULT NULL::uuid, p_metal_class text DEFAULT NULL::text, p_source text DEFAULT NULL::text, p_product_state text DEFAULT NULL::text, p_pos_state text DEFAULT NULL::text, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0, p_product_id text DEFAULT NULL::text, p_sku_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
declare
  v_q text := nullif(lower(trim(coalesce(p_q, ''))), '');
  v_metal_class text := nullif(upper(trim(coalesce(p_metal_class, ''))), '');
  v_source text := nullif(upper(trim(coalesce(p_source, ''))), '');
  v_product_state text := nullif(lower(trim(coalesce(p_product_state, ''))), '');
  v_pos_state text := nullif(lower(trim(coalesce(p_pos_state, ''))), '');
  v_limit integer := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_rows jsonb;
  v_total integer := 0;
  v_summary jsonb;
begin
  if not public.tlkv_can_admin_read() then
    raise exception 'Không đủ quyền xem danh sách sản phẩm.' using errcode = '42501';
  end if;

  if v_source is not null and v_source not in ('CATALOG', 'ORDER', 'ORPHAN_SKU') then
    raise exception 'Nguồn lọc không hợp lệ.' using errcode = '22023';
  end if;
  if v_product_state is not null and v_product_state not in ('active', 'hidden') then
    raise exception 'Trạng thái sản phẩm không hợp lệ.' using errcode = '22023';
  end if;
  if v_pos_state is not null and v_pos_state not in ('visible', 'hidden', 'none') then
    raise exception 'Trạng thái POS không hợp lệ.' using errcode = '22023';
  end if;

  select jsonb_build_object(
    'total',
      (select count(*)::int from public.products)
      + (
        select count(*)::int
        from public.pos_skus s
        where s.catalog_product_id is null
          and coalesce(s.is_market_gold, false) = false
      ),
    'hiddenProduct',
      (select count(*)::int from public.products p where coalesce(p.is_active, true) = false),
    'hiddenPos',
      (
        select count(*)::int
        from public.pos_skus s
        where coalesce(s.is_market_gold, false) = false
          and coalesce(s.is_active, true) = false
      ),
    'orphan',
      (
        select count(*)::int
        from public.pos_skus s
        where s.catalog_product_id is null
          and coalesce(s.is_market_gold, false) = false
      )
  )
  into v_summary;

  with linked_sku as (
    select distinct on (s.catalog_product_id)
      s.id,
      s.sku,
      s.catalog_product_id,
      s.brand_id,
      s.weight_chi,
      s.price_row_id,
      s.is_active,
      s.is_order_jewelry,
      s.created_at
    from public.pos_skus s
    where s.catalog_product_id is not null
      and coalesce(s.is_market_gold, false) = false
    order by s.catalog_product_id, s.created_at desc nulls last, s.id
  ),
  stock as (
    select sku_id, quantity, last_cost_dong
    from public.pos_inventory_stock
  ),
  united as (
    select
      ('product:' || p.id) as row_id,
      'PRODUCT'::text as kind,
      case
        when coalesce(ls.is_order_jewelry, false) then 'ORDER'
        else 'CATALOG'
      end as source,
      p.id as product_id,
      ls.id as sku_id,
      ls.sku as sku,
      coalesce(p.name, '') as name,
      p.slug,
      p.brand_id,
      b.name as brand_name,
      p.category_id,
      coalesce(c.name, nullif(p.category, ''), '') as category_name,
      p.product_type_id,
      pt.name as product_type_name,
      p.metal_class,
      p.price_row_id,
      coalesce(p.price_text, '') as price_text,
      p.price_numeric,
      coalesce(p.weight, ls.weight_chi) as weight_chi,
      p.gold_age,
      nullif(p.image, '') as image_url,
      p.sort_order,
      coalesce(p.is_featured, false) as is_featured,
      coalesce(p.is_best_seller, false) as is_best_seller,
      coalesce(p.is_hot, false) as is_hot,
      (coalesce(p.is_active, true)) as product_active,
      case when ls.id is null then null else coalesce(ls.is_active, true) end as sku_active,
      coalesce(st.quantity, 0)::numeric as quantity,
      st.last_cost_dong,
      p.updated_at,
      coalesce(p.created_at, p.updated_at) as created_at,
      coalesce(p.created_at, p.updated_at, timezone('utc', now())) as sort_at
    from public.products p
    left join linked_sku ls on ls.catalog_product_id = p.id
    left join public.brands b on b.id = p.brand_id
    left join public.categories c on c.id = p.category_id
    left join public.product_types pt on pt.id = p.product_type_id
    left join stock st on st.sku_id = ls.id

    union all

    select
      ('orphan:' || s.id::text) as row_id,
      'ORPHAN_SKU'::text as kind,
      'ORPHAN_SKU'::text as source,
      null::text as product_id,
      s.id as sku_id,
      s.sku,
      coalesce(s.name, '') as name,
      null::text as slug,
      s.brand_id,
      b.name as brand_name,
      null::uuid as category_id,
      'Khác'::text as category_name,
      null::uuid as product_type_id,
      null::text as product_type_name,
      null::text as metal_class,
      s.price_row_id,
      ''::text as price_text,
      null::numeric as price_numeric,
      s.weight_chi,
      null::numeric as gold_age,
      null::text as image_url,
      null::integer as sort_order,
      false as is_featured,
      false as is_best_seller,
      false as is_hot,
      null::boolean as product_active,
      coalesce(s.is_active, true) as sku_active,
      coalesce(st.quantity, 0)::numeric as quantity,
      st.last_cost_dong,
      null::timestamptz as updated_at,
      s.created_at,
      coalesce(s.created_at, timezone('utc', now())) as sort_at
    from public.pos_skus s
    left join public.brands b on b.id = s.brand_id
    left join stock st on st.sku_id = s.id
    where s.catalog_product_id is null
      and coalesce(s.is_market_gold, false) = false
  ),
  filtered as (
    select u.*
    from united u
    where
      (p_product_id is null or u.product_id = p_product_id)
      and (p_sku_id is null or u.sku_id = p_sku_id)
      and (
        v_q is null
        or lower(u.name) like '%' || v_q || '%'
        or lower(coalesce(u.sku, '')) like '%' || v_q || '%'
        or lower(coalesce(u.slug, '')) like '%' || v_q || '%'
      )
      and (p_brand_id is null or u.brand_id = p_brand_id)
      and (p_category_id is null or u.category_id = p_category_id)
      and (p_product_type_id is null or u.product_type_id = p_product_type_id)
      and (v_metal_class is null or u.metal_class = v_metal_class)
      and (
        v_source is null
        or u.source = v_source
        or (v_source = 'ORPHAN_SKU' and u.kind = 'ORPHAN_SKU')
      )
      and (
        v_product_state is null
        or (v_product_state = 'active' and coalesce(u.product_active, true) = true)
        or (v_product_state = 'hidden' and u.product_active = false)
      )
      and (
        v_pos_state is null
        or (v_pos_state = 'visible' and u.sku_active = true)
        or (v_pos_state = 'hidden' and u.sku_active = false)
        or (v_pos_state = 'none' and u.sku_active is null)
      )
  ),
  counted as (
    select count(*)::int as total_count from filtered
  ),
  page as (
    select
      f.*,
      c.total_count
    from filtered f
    cross join counted c
    order by f.sort_at desc nulls last, f.row_id desc
    limit v_limit
    offset v_offset
  )
  select
    coalesce((select total_count from counted), 0),
    coalesce(
      (
        select jsonb_agg(
          jsonb_build_object(
            'rowId', p.row_id,
            'kind', p.kind,
            'source', p.source,
            'productId', p.product_id,
            'skuId', p.sku_id,
            'sku', p.sku,
            'name', p.name,
            'slug', p.slug,
            'brandId', p.brand_id,
            'brandName', p.brand_name,
            'categoryId', p.category_id,
            'categoryName', p.category_name,
            'productTypeId', p.product_type_id,
            'productTypeName', p.product_type_name,
            'metalClass', p.metal_class,
            'priceRowId', p.price_row_id,
            'priceText', p.price_text,
            'priceNumeric', p.price_numeric,
            'weightChi', p.weight_chi,
            'goldAge', p.gold_age,
            'imageUrl', p.image_url,
            'sortOrder', p.sort_order,
            'isFeatured', p.is_featured,
            'isBestSeller', p.is_best_seller,
            'isHot', p.is_hot,
            'productActive', p.product_active,
            'skuActive', p.sku_active,
            'quantity', p.quantity,
            'lastCostDong', p.last_cost_dong,
            'updatedAt', p.updated_at,
            'createdAt', p.created_at
          )
          order by p.sort_at desc nulls last, p.row_id desc
        )
        from page p
      ),
      '[]'::jsonb
    )
  into v_total, v_rows;

  return jsonb_build_object(
    'totalCount', v_total,
    'rows', coalesce(v_rows, '[]'::jsonb),
    'summary', v_summary
  );
end;
$function$;

revoke all on function public.pos_list_product_admin(text, uuid, uuid, uuid, text, text, text, text, integer, integer, text, uuid) from public, anon;
grant execute on function public.pos_list_product_admin(text, uuid, uuid, uuid, text, text, text, text, integer, integer, text, uuid) to authenticated, service_role;

