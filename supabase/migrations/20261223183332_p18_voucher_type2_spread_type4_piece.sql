-- Cursor - p18-voucher-type2-type4 - 24/12/2026
-- SRS P18 Type 2 / Type 4 (PO 2026-12-24):
-- * Type 2 (ITEM_UNIT_PRICE): áp nhiều sản phẩm (SKU khác nhau) trên 1 hóa đơn, mỗi SP tính độc lập
--   trên đơn giá 1 chiếc (không nhân số lượng). Tùy chọn discount_on_spread (chỉ PERCENT):
--   giảm tối đa = (giá bán 1 chiếc - giá mua 1 chiếc theo bảng giá liên kết) × %.
--   Giá mua 1 chiếc = weight_chi × gold_price_rows.buy / board_unit_chi (không dùng giá vốn bình quân).
-- * Type 4 (ITEM_PIECE_DISCOUNT): chỉ SP hiển thị đơn vị MÓN (cùng logic card POS), nhiều SP,
--   mỗi SP tính độc lập trên 1 chiếc; PERCENT hoặc FIXED_AMOUNT (chặn ở giá bán).
-- * Trần max_discount_amount_dong (PERCENT) áp riêng cho từng sản phẩm.
-- * Type 1 (ORDER_TOTAL) và Type 3 (ITEM_LABOR_FEE) giữ nguyên.

-- 1) Backup theo 00-BACKUP-ROLLBACK.md §3
create table if not exists tlkv_backup_20261110.pos_vouchers__p18_type2_type4 as table public.pos_vouchers;
alter table tlkv_backup_20261110.pos_vouchers__p18_type2_type4 enable row level security;
revoke all on tlkv_backup_20261110.pos_vouchers__p18_type2_type4 from anon, authenticated;

create table if not exists tlkv_backup_20261110._routines__p18_voucher_type2_type4 as
select n.nspname as schema_name,
       p.proname,
       pg_get_function_identity_arguments(p.oid) as identity_args,
       pg_get_functiondef(p.oid) as definition,
       now() as backed_up_at
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'pos_private' and p.proname = 'validate_and_record_sale_vouchers';
alter table tlkv_backup_20261110._routines__p18_voucher_type2_type4 enable row level security;
revoke all on tlkv_backup_20261110._routines__p18_voucher_type2_type4 from anon, authenticated;

-- 2) pos_vouchers: cờ chênh lệch + scope Type 4
alter table public.pos_vouchers
  add column if not exists discount_on_spread boolean not null default false;

alter table public.pos_vouchers drop constraint if exists pos_vouchers_discount_scope_check;
alter table public.pos_vouchers
  add constraint pos_vouchers_discount_scope_check
  check (discount_scope = any (array['ORDER_TOTAL', 'ITEM_UNIT_PRICE', 'ITEM_LABOR_FEE', 'ITEM_PIECE_DISCOUNT']));

alter table public.pos_vouchers drop constraint if exists pos_vouchers_spread_scope_check;
alter table public.pos_vouchers
  add constraint pos_vouchers_spread_scope_check
  check (not discount_on_spread or (discount_scope = 'ITEM_UNIT_PRICE' and discount_type = 'PERCENT'));

-- 3) pos_sale_voucher_snapshots: scope Type 4 + vết giá mua khi giảm theo chênh lệch
alter table public.pos_sale_voucher_snapshots
  add column if not exists discount_on_spread boolean not null default false,
  add column if not exists buy_amount_dong bigint null;

alter table public.pos_sale_voucher_snapshots drop constraint if exists pos_sale_voucher_snapshots_discount_scope_check;
alter table public.pos_sale_voucher_snapshots
  add constraint pos_sale_voucher_snapshots_discount_scope_check
  check (discount_scope = any (array['ORDER_TOTAL', 'ITEM_UNIT_PRICE', 'ITEM_LABOR_FEE', 'ITEM_PIECE_DISCOUNT']));

-- Type 2 / Type 4 ghi 1 dòng snapshot cho mỗi sản phẩm; "1 voucher mỗi nhóm" do validate_and_record_sale_vouchers chặn.
drop index if exists public.idx_pos_sale_voucher_one_per_group;
create unique index if not exists idx_pos_sale_voucher_one_per_group_item
  on public.pos_sale_voucher_snapshots (sale_id, apply_group, target_sku_id) nulls not distinct;

-- 4) Đơn vị hiển thị MÓN/CHỈ — đồng bộ src/shared/lib/weight-display.ts displayAsPiece (card POS):
--    Bạc: có products.weight > 0 → chỉ, không → món. Vàng: luôn chỉ. Khác: weight_chi <= 0 → món.
create or replace function pos_private.voucher_is_piece_display(
  p_metal_class text,
  p_product_weight numeric,
  p_weight_chi numeric,
  p_has_product boolean
)
returns boolean
language sql
immutable
set search_path to 'public', 'pos_private'
as $function$
  select case
    when upper(trim(coalesce(p_metal_class, ''))) like 'SILVER%' then
      case
        when not coalesce(p_has_product, false) then coalesce(p_weight_chi, 0) <= 0
        else not (coalesce(p_product_weight, 0) > 0)
      end
    when upper(trim(coalesce(p_metal_class, ''))) like 'GOLD%' then false
    else coalesce(p_weight_chi, 0) <= 0
  end
$function$;

revoke all on function pos_private.voucher_is_piece_display(text, numeric, numeric, boolean) from public, anon, authenticated;

-- 5) validate_and_record_sale_vouchers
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
  v_items jsonb;
  v_item jsonb;
  v_seen_skus uuid[];
  v_metal_class text;
  v_product_weight numeric;
  v_has_product boolean;
  v_weight_chi numeric;
  v_board_unit numeric;
  v_price_row_id text;
  v_buy numeric;
  v_buy_piece numeric;
  v_spread numeric;
  v_buy_amount bigint;
  v_on_spread boolean;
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

    if v_voucher.discount_scope in ('ITEM_UNIT_PRICE', 'ITEM_PIECE_DISCOUNT') then
      -- Type 2 / Type 4: nhiều sản phẩm, mỗi sản phẩm tính độc lập trên 1 chiếc.
      v_on_spread := v_voucher.discount_scope = 'ITEM_UNIT_PRICE'
        and v_voucher.discount_on_spread
        and v_voucher.discount_type = 'PERCENT';

      v_items := v_entry->'items';
      if v_items is null or jsonb_typeof(v_items) <> 'array' then
        if nullif(trim(coalesce(v_entry->>'target_sku_id', '')), '') is null then
          raise exception 'Voucher % yêu cầu chọn ít nhất 1 sản phẩm áp dụng.', v_voucher.code using errcode = '22023';
        end if;
        v_items := jsonb_build_array(jsonb_build_object(
          'target_sku_id', v_entry->>'target_sku_id',
          'actual_discount_dong', v_entry->'actual_discount_dong'
        ));
      end if;
      if jsonb_array_length(v_items) = 0 then
        raise exception 'Voucher % yêu cầu chọn ít nhất 1 sản phẩm áp dụng.', v_voucher.code using errcode = '22023';
      end if;

      v_seen_skus := '{}';
      for v_item in select * from jsonb_array_elements(v_items) loop
        v_target_sku_id := nullif(trim(coalesce(v_item->>'target_sku_id', '')), '')::uuid;
        if v_target_sku_id is null then
          raise exception 'Voucher % yêu cầu chọn sản phẩm áp dụng.', v_voucher.code using errcode = '22023';
        end if;
        if v_target_sku_id = any(v_seen_skus) then
          raise exception 'Một sản phẩm chỉ được áp dụng voucher % một lần.', v_voucher.code using errcode = '22023';
        end if;
        v_seen_skus := array_append(v_seen_skus, v_target_sku_id);

        v_actual := coalesce((v_item->>'actual_discount_dong')::bigint, -1);
        if v_actual < 0 then
          raise exception 'Số tiền giảm thực tế không được âm.' using errcode = '22023';
        end if;

        select si.id, si.sku_id, si.sku_snapshot, si.product_name_snapshot, si.unit_price_dong,
               p.metal_class, p.weight, (p.id is not null),
               s.weight_chi, s.board_unit_chi, s.price_row_id, gpr.buy
        into v_item_id, v_item_sku_id, v_item_sku_snapshot, v_item_name_snapshot, v_item_unit_price,
             v_metal_class, v_product_weight, v_has_product,
             v_weight_chi, v_board_unit, v_price_row_id, v_buy
        from public.pos_sale_items si
        join public.pos_skus s on s.id = si.sku_id
        left join public.products p on p.id = s.catalog_product_id
        left join public.gold_price_rows gpr on gpr.id = s.price_row_id
        where si.sale_id = p_sale_id
          and si.sku_id = v_target_sku_id
          and pos_private.resolve_voucher_group(p.metal_class) = v_voucher.apply_group
        limit 1;

        if not found then
          raise exception 'Sản phẩm được chọn cho voucher % không tồn tại trong hóa đơn hoặc sai nhóm.', v_voucher.code
            using errcode = '22023';
        end if;

        if v_voucher.discount_scope = 'ITEM_PIECE_DISCOUNT'
           and not pos_private.voucher_is_piece_display(v_metal_class, v_product_weight, v_weight_chi, v_has_product) then
          raise exception 'Sản phẩm % hiển thị theo chỉ, không áp dụng được voucher %.', v_item_sku_snapshot, v_voucher.code
            using errcode = '22023';
        end if;

        v_base := greatest(0, coalesce(v_item_unit_price, 0));
        v_buy_amount := null;

        if v_on_spread then
          if v_price_row_id is null or coalesce(v_buy, 0) <= 0 then
            raise exception 'Sản phẩm % chưa liên kết bảng giá mua vào, không áp dụng được voucher %.',
              v_item_sku_snapshot, v_voucher.code
              using errcode = '22023';
          end if;
          v_buy_piece := coalesce(v_weight_chi, 0) * v_buy
            / (case when coalesce(v_board_unit, 0) > 0 then v_board_unit else 1 end);
          v_spread := v_base - v_buy_piece;
          if v_spread <= 0 then
            raise exception 'Giá bán sản phẩm % không lớn hơn giá mua vào, không áp dụng được voucher %.',
              v_item_sku_snapshot, v_voucher.code
              using errcode = '22023';
          end if;
          v_buy_amount := round(v_buy_piece)::bigint;
          v_raw_max := round((v_spread * v_voucher.discount_value) / 100.0)::bigint;
          v_base := round(v_spread)::bigint;
        else
          if v_base <= 0 then
            raise exception 'Đơn giá sản phẩm % bằng 0, không áp dụng được voucher %.', v_item_sku_snapshot, v_voucher.code
              using errcode = '22023';
          end if;
          if v_voucher.discount_type = 'PERCENT' then
            v_raw_max := round((v_base::numeric * v_voucher.discount_value) / 100.0)::bigint;
          else
            v_raw_max := round(v_voucher.discount_value)::bigint;
          end if;
        end if;

        if v_voucher.discount_type = 'PERCENT' and v_voucher.max_discount_amount_dong is not null then
          v_raw_max := least(v_raw_max, v_voucher.max_discount_amount_dong);
        end if;
        v_max := greatest(0, least(v_raw_max, v_base));

        if v_actual > v_max then
          raise exception 'Số tiền giảm vượt quá số tiền giảm tối đa của voucher % cho sản phẩm % (tối đa % VNĐ). Vui lòng chọn voucher khác.',
            v_voucher.code, v_item_sku_snapshot, v_max
            using errcode = '22023';
        end if;

        v_total_discount := v_total_discount + v_actual;

        insert into public.pos_sale_voucher_snapshots (
          sale_id, voucher_id, voucher_code, voucher_name, apply_group,
          discount_scope, discount_type, discount_value,
          target_sale_item_id, target_sku_id, target_sku_snapshot, target_product_name_snapshot,
          base_amount_dong, max_discount_dong, actual_discount_dong,
          order_total_before_dong, order_total_after_dong, applied_at,
          discount_on_spread, buy_amount_dong
        ) values (
          p_sale_id, v_voucher.id, v_voucher.code, v_voucher.name, v_voucher.apply_group,
          v_voucher.discount_scope, v_voucher.discount_type, v_voucher.discount_value,
          v_item_id, v_item_sku_id, v_item_sku_snapshot, v_item_name_snapshot,
          v_base, v_max, v_actual,
          p_order_total_before_dong, 0, v_now,
          v_on_spread, v_buy_amount
        );
      end loop;
      continue;
    end if;

    -- Type 1 (ORDER_TOTAL) / Type 3 (ITEM_LABOR_FEE): giữ nguyên logic cũ.
    v_actual := coalesce((v_entry->>'actual_discount_dong')::bigint, -1);
    if v_actual < 0 then
      raise exception 'Số tiền giảm thực tế không được âm.' using errcode = '22023';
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
        if v_voucher.max_discount_amount_dong is not null then
          v_raw_max := least(v_raw_max, v_voucher.max_discount_amount_dong);
        end if;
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

      v_base := greatest(0, coalesce(v_item_labor_final, 0)) * v_item_quantity;

      if v_base <= 0 then
        raise exception 'Thành phần được giảm của sản phẩm bằng 0 cho voucher %.', v_voucher.code
          using errcode = '22023';
      end if;

      if v_voucher.discount_type = 'PERCENT' then
        v_raw_max := round((v_base::numeric * v_voucher.discount_value) / 100.0)::bigint;
        if v_voucher.max_discount_amount_dong is not null then
          v_raw_max := least(v_raw_max, v_voucher.max_discount_amount_dong);
        end if;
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
