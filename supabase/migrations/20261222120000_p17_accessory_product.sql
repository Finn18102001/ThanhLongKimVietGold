-- P17: Sản phẩm phụ (metal_class / receive_metal_kind = 'ACCESSORY').
-- DRAFT 2026-12-22 — chưa áp production. Chưa chạy được SQL trên local (không có Supabase CLI / Docker).
-- Rollback: tlkv_backup_20261110._routines__p17 + products__p17 / pos_skus__p17 / pos_inventory_stock__p17.
--
-- Nguyên tắc:
--   * Không tạo bảng mới (§32.1 không phát sinh GRANT bảng).
--   * Không đổi receive_purchase / apply_stock_change / pos_list_product_admin.
--   * SKU phụ vẫn is_active = true để hiện ở Kho (Kho lọc is_active).
--   * Chặn bán / mua / đổi / gán quỹ vàng bằng TRIGGER trên bảng dòng: lỗi làm rollback cả giao dịch
--     (không có outcome một nửa). Không viết lại các RPC mua/bán lớn.

-- 0. Snapshot hàm sẽ thay đổi (rollback record) ------------------------------
do $snap$
begin
  create table if not exists tlkv_backup_20261110._routines_p17_accessory (
    captured_at timestamptz not null default now(),
    schema_name text not null,
    proname text not null,
    identity_args text not null,
    definition text not null
  );
  insert into tlkv_backup_20261110._routines_p17_accessory (schema_name, proname, identity_args, definition)
  select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid), pg_get_functiondef(p.oid)
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where (n.nspname, p.proname) in (
    ('public', 'pos_receive_order_purchase'),
    ('public', 'pos_employee_gold_search_skus')
  );
end
$snap$;

-- 1. Ràng buộc phân loại ----------------------------------------------------
alter table public.products drop constraint if exists products_metal_class_check;
alter table public.products
  add constraint products_metal_class_check
  check (
    metal_class is null
    or metal_class in (
      'GOLD_INVESTMENT', 'GOLD_JEWELRY', 'SILVER_INVESTMENT', 'SILVER_JEWELRY', 'ACCESSORY'
    )
  );

alter table public.pos_skus drop constraint if exists pos_skus_receive_metal_kind_chk;
alter table public.pos_skus
  add constraint pos_skus_receive_metal_kind_chk
  check (receive_metal_kind is null or receive_metal_kind in ('GOLD', 'SILVER', 'ACCESSORY'));

comment on column public.products.metal_class is
  'P5-01 Loại vàng/bạc cố định; null = chưa biết. P17: ACCESSORY = sản phẩm phụ (không tính giá vàng/bạc).';

-- 2. Trigger chặn dòng bán / mua / đổi / lưu đơn / gán quỹ vàng ------------------
create or replace function pos_private.forbid_accessory_sku_line()
returns trigger
language plpgsql
security definer
set search_path to ''
as $fn$
begin
  if exists (
    select 1
    from public.pos_skus s
    where s.id = new.sku_id
      and s.receive_metal_kind = 'ACCESSORY'
  ) then
    raise exception 'Sản phẩm phụ không được bán, mua vào, đổi hoặc gán quỹ vàng' using errcode = 'P0001';
  end if;
  return new;
end;
$fn$;

drop trigger if exists trg_p17_forbid_accessory_sale_line on public.pos_sale_items;
create trigger trg_p17_forbid_accessory_sale_line
  before insert or update of sku_id on public.pos_sale_items
  for each row execute function pos_private.forbid_accessory_sku_line();

drop trigger if exists trg_p17_forbid_accessory_buy_line on public.pos_buy_items;
create trigger trg_p17_forbid_accessory_buy_line
  before insert or update of sku_id on public.pos_buy_items
  for each row execute function pos_private.forbid_accessory_sku_line();

drop trigger if exists trg_p17_forbid_accessory_held_line on public.pos_held_order_items;
create trigger trg_p17_forbid_accessory_held_line
  before insert or update of sku_id on public.pos_held_order_items
  for each row execute function pos_private.forbid_accessory_sku_line();

drop trigger if exists trg_p17_forbid_accessory_gold_stock on public.pos_employee_gold_stock;
create trigger trg_p17_forbid_accessory_gold_stock
  before insert or update of sku_id on public.pos_employee_gold_stock
  for each row execute function pos_private.forbid_accessory_sku_line();

-- 3. Không đổi loại SKU vào/ra ACCESSORY sau khi đã gắn loại vàng/bạc ----------------
create or replace function pos_private.guard_accessory_kind_change()
returns trigger
language plpgsql
security definer
set search_path to ''
as $fn$
begin
  if old.receive_metal_kind = 'ACCESSORY'
     and new.receive_metal_kind is distinct from old.receive_metal_kind then
    raise exception 'Sản phẩm phụ không được đổi sang vàng/bạc' using errcode = '22023';
  end if;
  if new.receive_metal_kind = 'ACCESSORY'
     and old.receive_metal_kind is not null
     and old.receive_metal_kind is distinct from new.receive_metal_kind then
    raise exception 'Không chuyển SKU vàng/bạc thành sản phẩm phụ' using errcode = '22023';
  end if;
  return new;
end;
$fn$;

drop trigger if exists trg_p17_guard_accessory_kind on public.pos_skus;
create trigger trg_p17_guard_accessory_kind
  before update of receive_metal_kind on public.pos_skus
  for each row execute function pos_private.guard_accessory_kind_change();

-- 4. Tạo SKU sản phẩm phụ (không dùng create_order_jewelry_sku: hàm đó chỉ cho vàng/bạc) -----
create or replace function pos_private.create_accessory_sku(
  p_name text,
  p_brand_id uuid,
  p_category_id uuid,
  p_sku_prefix text,
  p_product_type_id uuid,
  p_sell_dong bigint,
  p_note text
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
  v_sku_id uuid;
begin
  if v_name is null then
    raise exception 'Tên sản phẩm là bắt buộc' using errcode = '22023';
  end if;
  if p_brand_id is null or not exists (select 1 from public.brands b where b.id = p_brand_id) then
    raise exception 'Thương hiệu là bắt buộc' using errcode = '22023';
  end if;
  if p_sell_dong is null or p_sell_dong <= 0 then
    raise exception 'Giá bán sản phẩm phụ phải là số nguyên VND > 0' using errcode = '22023';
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

  v_prefix := upper(regexp_replace(coalesce(nullif(trim(p_sku_prefix), ''), 'TLKVPP'), '[^A-Za-z0-9]', '', 'g'));
  if v_prefix is null or length(v_prefix) < 2 or length(v_prefix) > 12 then
    raise exception 'Mã đầu sản phẩm phải từ 2 đến 12 ký tự chữ hoặc số' using errcode = '22023';
  end if;

  -- Cùng khóa với create_order_jewelry_sku để không trùng mã cùng tiền tố.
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

  -- products.is_active = false: không hiện trên Website (R7).
  insert into public.products (
    id, name, slug, brand_id, category_id, category, product_type_id, metal_class,
    price_text, price_numeric, price_row_id, weight, image, is_active,
    is_featured, is_best_seller, is_hot
  ) values (
    v_code, v_name, v_slug, p_brand_id, p_category_id, coalesce(v_category, ''), p_product_type_id, 'ACCESSORY',
    left(coalesce(p_note, ''), 500), p_sell_dong, null, null, '', false,
    false, false, false
  );

  -- Trigger sync_pos_sku_from_product đã tạo dòng pos_skus (có thể gắn bảng giá theo tên).
  -- Ghi đè toàn bộ để sản phẩm phụ KHÔNG bao giờ có bảng giá / công / hệ số vàng.
  select s.id into v_sku_id
  from public.pos_skus s
  where s.catalog_product_id = v_code
  limit 1;

  if v_sku_id is null then
    raise exception 'Không tạo được mã kho cho sản phẩm phụ' using errcode = 'P0001';
  end if;

  update public.pos_skus s
  set sku = v_code,
      name = v_name,
      brand_id = p_brand_id,
      price_row_id = null,
      weight_chi = 1,
      board_unit_chi = 1,
      labor_fee_dong = 0,
      is_active = true,
      is_order_jewelry = true,
      is_market_gold = false,
      allow_direct_buy = false,
      receive_metal_kind = 'ACCESSORY',
      manual_sell_dong = p_sell_dong,
      sell_pricing_mode = null,
      sell_pricing_hl = null,
      sell_pricing_multiplier = null,
      market_purity_class = null,
      stone_weight_chi = 0,
      stone_price_dong = 0,
      stone_quantity = 0,
      stone_unit_price_dong = 0,
      invoice_show_labor_line = false
  where s.id = v_sku_id;

  insert into public.pos_inventory_stock (sku_id, quantity)
  values (v_sku_id, 0)
  on conflict on constraint pos_inventory_stock_pkey do nothing;

  return query select v_sku_id, v_code;
end;
$function$;

revoke all on function pos_private.create_accessory_sku(text, uuid, uuid, text, uuid, bigint, text) from public;
grant execute on function pos_private.create_accessory_sku(text, uuid, uuid, text, uuid, bigint, text) to service_role;

-- 5. pos_receive_order_purchase: nhánh ACCESSORY (vàng/bạc giữ nguyên) ------------------
-- Nguồn: 20261215170000_receive_order_persist_gold_age.sql (phiên bản live đã đọc).
create or replace function public.pos_receive_order_purchase(
  p_idempotency_key text,
  p_supplier_name text,
  p_reason text,
  p_items jsonb,
  p_paid_dong bigint default null,
  p_payment_method text default 'CASH',
  p_goods_status text default 'RECEIVED',
  p_expected_receive_at date default null,
  p_note text default null,
  p_paid_cash_dong bigint default null,
  p_paid_transfer_dong bigint default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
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
  v_gold_age_raw text;
  v_gold_age numeric;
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
      if upper(trim(coalesce(v_order ->> 'metal_class', ''))) = 'ACCESSORY' then
        -- P17: sản phẩm phụ — không tuổi vàng, không trọng lượng, không bảng giá.
        select created.sku_id, created.sku_code
        into v_sku, v_code
        from pos_private.create_accessory_sku(
          v_order ->> 'name',
          nullif(v_order ->> 'brand_id', '')::uuid,
          nullif(v_order ->> 'category_id', '')::uuid,
          v_order ->> 'sku_prefix',
          nullif(v_order ->> 'product_type_id', '')::uuid,
          nullif(v_order ->> 'sell_price_dong', '')::bigint,
          v_order ->> 'price_note'
        ) as created;

        v_item := (v_item - 'order_product' - 'weight_chi') || jsonb_build_object('sku_id', v_sku);
        v_codes := v_codes || jsonb_build_array(v_code);
      else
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

        -- Ghi tuổi vàng từ order_product (Excel / form nhận).
        v_gold_age_raw := nullif(trim(coalesce(v_order ->> 'gold_age', '')), '');
        v_gold_age := null;
        if v_gold_age_raw is not null then
          if v_gold_age_raw !~ '^[0-9]{1,4}(\.[0-9]{1,3})?$' then
            raise exception 'Tuổi vàng là số, tối đa 3 chữ số thập phân' using errcode = '22023';
          end if;
          v_gold_age := v_gold_age_raw::numeric;
          if v_gold_age <= 0 or v_gold_age > 1000 then
            raise exception 'Tuổi vàng phải lớn hơn 0 và không quá 1000' using errcode = '22023';
          end if;
          update public.products
          set gold_age = v_gold_age
          where id = v_code;
        end if;

        v_item := (v_item - 'order_product') || jsonb_build_object('sku_id', v_sku);
        v_codes := v_codes || jsonb_build_array(v_code);
      end if;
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
    p_note,
    p_paid_cash_dong,
    p_paid_transfer_dong
  );

  return v_result || jsonb_build_object('orderSkus', v_codes);
end;
$function$;

revoke all on function public.pos_receive_order_purchase(text, text, text, jsonb, bigint, text, text, date, text, bigint, bigint)
  from public, anon;
grant execute on function public.pos_receive_order_purchase(text, text, text, jsonb, bigint, text, text, date, text, bigint, bigint)
  to authenticated, service_role;

-- 6. Set giá bán sản phẩm phụ (không qua pos_set_sku_manual_sell: hàm đó chỉ GOLD/SILVER) ---
create or replace function public.pos_set_accessory_sku_price(
  p_sku_id uuid,
  p_sell_dong bigint
)
returns void
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  if p_sell_dong is null or p_sell_dong <= 0 then
    raise exception 'Giá bán sản phẩm phụ phải là số nguyên VND > 0' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.pos_skus s
    where s.id = p_sku_id and s.receive_metal_kind = 'ACCESSORY'
  ) then
    raise exception 'SKU không phải sản phẩm phụ' using errcode = '22023';
  end if;
  update public.pos_skus
  set manual_sell_dong = p_sell_dong
  where id = p_sku_id;
  update public.products
  set price_numeric = p_sell_dong
  where id = (select catalog_product_id from public.pos_skus where id = p_sku_id);
end;
$function$;

revoke all on function public.pos_set_accessory_sku_price(uuid, bigint) from public, anon;
grant execute on function public.pos_set_accessory_sku_price(uuid, bigint) to authenticated, service_role;

-- 7. Quỹ vàng: tìm SKU không lấy sản phẩm phụ (nguồn: 20261130220000) ------------------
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
  -- P17: loại sản phẩm phụ khỏi quỹ vàng.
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
      and coalesce(sk.receive_metal_kind, '') <> 'ACCESSORY'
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
