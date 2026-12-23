-- Cursor - p18-voucher-amount-range - 23/12/2026
-- Bổ sung khoảng tiền áp dụng voucher (min_order_amount_dong, max_order_amount_dong)
-- so sánh theo tổng tiền hàng của nhóm áp dụng (group subtotal, trước giảm).

-- 1) Snapshot theo 00-BACKUP-ROLLBACK.md §3
create table if not exists tlkv_backup_20261110.pos_vouchers__p18_range as table public.pos_vouchers;
alter table tlkv_backup_20261110.pos_vouchers__p18_range enable row level security;
revoke all on tlkv_backup_20261110.pos_vouchers__p18_range from anon, authenticated;

create table if not exists tlkv_backup_20261110._routines__p18_voucher_range as
select n.nspname as schema_name,
       p.proname,
       pg_get_function_identity_arguments(p.oid) as identity_args,
       pg_get_functiondef(p.oid) as definition,
       now() as backed_up_at
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'pos_private' and p.proname = 'validate_and_record_sale_vouchers';
alter table tlkv_backup_20261110._routines__p18_voucher_range enable row level security;
revoke all on tlkv_backup_20261110._routines__p18_voucher_range from anon, authenticated;

-- 2) Mở rộng bảng public.pos_vouchers (nullable = không giới hạn)
alter table public.pos_vouchers
  add column if not exists min_order_amount_dong bigint null,
  add column if not exists max_order_amount_dong bigint null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.pos_vouchers'::regclass
       and conname = 'pos_vouchers_min_amount_check'
  ) then
    alter table public.pos_vouchers
      add constraint pos_vouchers_min_amount_check
      check (min_order_amount_dong is null or min_order_amount_dong >= 0);
  end if;

  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.pos_vouchers'::regclass
       and conname = 'pos_vouchers_max_amount_check'
  ) then
    alter table public.pos_vouchers
      add constraint pos_vouchers_max_amount_check
      check (max_order_amount_dong is null or max_order_amount_dong >= 0);
  end if;

  if not exists (
    select 1 from pg_constraint
     where conrelid = 'public.pos_vouchers'::regclass
       and conname = 'pos_vouchers_amount_range_check'
  ) then
    alter table public.pos_vouchers
      add constraint pos_vouchers_amount_range_check
      check (
        min_order_amount_dong is null
        or max_order_amount_dong is null
        or max_order_amount_dong >= min_order_amount_dong
      );
  end if;
end $$;

-- 3) Cập nhật validate_and_record_sale_vouchers: kiểm tra khoảng tiền theo tổng nhóm áp dụng
create or replace function pos_private.validate_and_record_sale_vouchers(
  p_sale_id uuid,
  p_order_total_before_dong bigint,
  p_vouchers jsonb
)
returns bigint
language plpgsql
security definer
set search_path to 'public', 'pos_private'
as $function$
declare
  v_entry jsonb;
  v_voucher public.pos_vouchers%rowtype;
  v_seen_groups text[] := '{}';
  v_target_sku_id uuid;
  v_actual bigint;
  v_group_subtotal bigint;
  v_base bigint;
  v_raw_max bigint;
  v_max bigint;
  v_item_id uuid;
  v_item_sku_id uuid;
  v_item_sku_snapshot text;
  v_item_name_snapshot text;
  v_item_quantity integer;
  v_item_unit_price bigint;
  v_item_labor_final bigint;
  v_total_discount bigint := 0;
  v_now timestamptz := now();
begin
  if p_vouchers is null or jsonb_typeof(p_vouchers) <> 'array' or jsonb_array_length(p_vouchers) = 0 then
    return 0;
  end if;

  if jsonb_array_length(p_vouchers) > 2 then
    raise exception 'Tối đa áp dụng 1 voucher Trang sức và 1 voucher Vàng tích trữ trên một hóa đơn.'
      using errcode = '22023';
  end if;

  for v_entry in select * from jsonb_array_elements(p_vouchers) loop
    select * into v_voucher
    from public.pos_vouchers
    where id = (v_entry->>'voucher_id')::uuid;

    if not found then
      raise exception 'Voucher không tồn tại.' using errcode = 'P0001';
    end if;
    if not v_voucher.is_active then
      raise exception 'Voucher % đã ngừng hoạt động.', v_voucher.code using errcode = '22023';
    end if;
    if v_now < v_voucher.starts_at then
      raise exception 'Voucher % chưa đến thời gian hiệu lực.', v_voucher.code using errcode = '22023';
    end if;
    if v_now > v_voucher.ends_at then
      raise exception 'Voucher % đã hết hạn sử dụng.', v_voucher.code using errcode = '22023';
    end if;
    if v_voucher.apply_group = any(v_seen_groups) then
      raise exception 'Không được áp dụng nhiều voucher cùng nhóm % trên một hóa đơn.', v_voucher.apply_group
        using errcode = '22023';
    end if;
    v_seen_groups := array_append(v_seen_groups, v_voucher.apply_group);

    v_actual := coalesce((v_entry->>'actual_discount_dong')::bigint, -1);
    if v_actual < 0 then
      raise exception 'Số tiền giảm thực tế không được âm.' using errcode = '22023';
    end if;

    -- Tổng tiền hàng thuộc nhóm áp dụng (trước giảm) để kiểm tra khoảng tiền voucher
    select coalesce(sum(si.total_price_dong), 0)
    into v_group_subtotal
    from public.pos_sale_items si
    join public.pos_skus s on s.id = si.sku_id
    left join public.products p on p.id = s.catalog_product_id
    where si.sale_id = p_sale_id
      and pos_private.resolve_voucher_group(p.metal_class) = v_voucher.apply_group;

    if v_voucher.min_order_amount_dong is not null and v_group_subtotal < v_voucher.min_order_amount_dong then
      raise exception 'Voucher % yêu cầu tổng tiền nhóm áp dụng tối thiểu % VNĐ.',
        v_voucher.code, v_voucher.min_order_amount_dong
        using errcode = '22023';
    end if;

    if v_voucher.max_order_amount_dong is not null and v_group_subtotal > v_voucher.max_order_amount_dong then
      raise exception 'Voucher % chỉ áp dụng cho tổng tiền nhóm tối đa % VNĐ.',
        v_voucher.code, v_voucher.max_order_amount_dong
        using errcode = '22023';
    end if;

    v_target_sku_id := nullif(trim(coalesce(v_entry->>'target_sku_id', '')), '')::uuid;
    v_item_id := null;
    v_item_sku_id := null;
    v_item_sku_snapshot := null;
    v_item_name_snapshot := null;
    v_item_quantity := null;
    v_item_unit_price := null;
    v_item_labor_final := null;

    if v_voucher.discount_scope = 'ORDER_TOTAL' then
      v_base := v_group_subtotal;

      if v_base <= 0 then
        raise exception 'Hóa đơn không có sản phẩm hợp lệ cho voucher %.', v_voucher.code using errcode = '22023';
      end if;

      if v_voucher.discount_type = 'PERCENT' then
        v_raw_max := round((v_base::numeric * v_voucher.discount_value) / 100.0)::bigint;
      else
        v_raw_max := round(v_voucher.discount_value)::bigint;
      end if;
      v_max := greatest(0, least(v_raw_max, v_base));
    else
      if v_target_sku_id is null then
        raise exception 'Voucher % yêu cầu chọn 1 sản phẩm áp dụng.', v_voucher.code using errcode = '22023';
      end if;

      select si.id, si.sku_id, si.sku_snapshot, si.product_name_snapshot,
             si.quantity, si.unit_price_dong, si.labor_final_dong
      into v_item_id, v_item_sku_id, v_item_sku_snapshot, v_item_name_snapshot,
           v_item_quantity, v_item_unit_price, v_item_labor_final
      from public.pos_sale_items si
      join public.pos_skus s on s.id = si.sku_id
      left join public.products p on p.id = s.catalog_product_id
      where si.sale_id = p_sale_id
        and si.sku_id = v_target_sku_id
        and pos_private.resolve_voucher_group(p.metal_class) = v_voucher.apply_group
      limit 1;

      if not found then
        raise exception 'Sản phẩm được chọn cho voucher % không tồn tại trong hóa đơn hoặc sai nhóm.', v_voucher.code
          using errcode = '22023';
      end if;

      if v_voucher.discount_scope = 'ITEM_UNIT_PRICE' then
        v_base := greatest(0, v_item_unit_price) * v_item_quantity;
      else
        v_base := greatest(0, coalesce(v_item_labor_final, 0)) * v_item_quantity;
      end if;

      if v_base <= 0 then
        raise exception 'Thành phần được giảm của sản phẩm bằng 0 cho voucher %.', v_voucher.code
          using errcode = '22023';
      end if;

      if v_voucher.discount_type = 'PERCENT' then
        v_raw_max := round((v_base::numeric * v_voucher.discount_value) / 100.0)::bigint;
      else
        v_raw_max := round(v_voucher.discount_value * v_item_quantity)::bigint;
      end if;
      v_max := greatest(0, least(v_raw_max, v_base));
    end if;

    if v_actual > v_max then
      raise exception 'Số tiền giảm vượt quá mức tối đa của voucher %. Mức giảm tối đa được phép là % VNĐ.',
        v_voucher.code, v_max
        using errcode = '22023';
    end if;

    v_total_discount := v_total_discount + v_actual;

    insert into public.pos_sale_voucher_snapshots (
      sale_id, voucher_id, voucher_code, voucher_name, apply_group,
      discount_scope, discount_type, discount_value,
      target_sale_item_id, target_sku_id, target_sku_snapshot, target_product_name_snapshot,
      base_amount_dong, max_discount_dong, actual_discount_dong,
      order_total_before_dong, order_total_after_dong, applied_at
    ) values (
      p_sale_id, v_voucher.id, v_voucher.code, v_voucher.name, v_voucher.apply_group,
      v_voucher.discount_scope, v_voucher.discount_type, v_voucher.discount_value,
      v_item_id, v_item_sku_id, v_item_sku_snapshot, v_item_name_snapshot,
      v_base, v_max, v_actual,
      p_order_total_before_dong, 0, v_now
    );
  end loop;

  if v_total_discount > p_order_total_before_dong then
    raise exception 'Tổng giảm giá voucher vượt tổng hóa đơn' using errcode = '22023';
  end if;

  update public.pos_sale_voucher_snapshots
  set order_total_after_dong = p_order_total_before_dong - v_total_discount
  where sale_id = p_sale_id;

  return v_total_discount;
end;
$function$;
