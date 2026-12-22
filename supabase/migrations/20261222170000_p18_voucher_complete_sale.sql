-- P18 (phần 2): Áp dụng voucher trong pos_complete_sale (Bán hàng thường).
-- Rollback: tlkv_backup_20261110._routines_p18_voucher_sale (định nghĩa cũ của complete_sale + wrapper).
--
-- Nguyên tắc:
--   * Không có voucher (p_vouchers rỗng / không gửi) => hành vi giữ nguyên 100%.
--   * Backend tính lại mức giảm tối đa (validate_and_record_sale_vouchers); không tin số từ client.
--   * Giảm trừ vào total_dong trước khi tính paid / remaining / payment splits / phiếu thu / công nợ.
--   * Không tạo bảng mới (§32.1 không phát sinh GRANT bảng). GRANT EXECUTE wrapper giữ như cũ.
--   * Đổi chữ ký 13 -> 14 tham số: drop bản 13 tham số để tránh overload mơ hồ trên PostgREST.

-- 0. Snapshot hàm sẽ thay đổi --------------------------------------------------
do $snap$
begin
  create table if not exists tlkv_backup_20261110._routines_p18_voucher_sale (
    captured_at timestamptz not null default now(),
    schema_name text not null,
    proname text not null,
    identity_args text not null,
    definition text not null
  );
  insert into tlkv_backup_20261110._routines_p18_voucher_sale (schema_name, proname, identity_args, definition)
  select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid), pg_get_functiondef(p.oid)
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where (n.nspname, p.proname) in (
    ('pos_private', 'complete_sale'),
    ('public', 'pos_complete_sale'),
    ('pos_private', 'validate_and_record_sale_vouchers')
  );
end
$snap$;

-- 1. Snapshot voucher: order_total_after_dong = tổng sau toàn bộ voucher của hóa đơn --------
create or replace function pos_private.validate_and_record_sale_vouchers(
  p_sale_id uuid,
  p_order_total_before_dong bigint,
  p_vouchers jsonb
)
returns bigint
language plpgsql
security definer
set search_path = public, pos_private
as $$
declare
  v_entry jsonb;
  v_voucher public.pos_vouchers%rowtype;
  v_seen_groups text[] := '{}';
  v_target_sku_id uuid;
  v_actual bigint;
  v_base bigint;
  v_raw_max bigint;
  v_max bigint;
  v_target_item record;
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

    v_target_sku_id := nullif(trim(coalesce(v_entry->>'target_sku_id', '')), '')::uuid;
    v_target_item := null;

    if v_voucher.discount_scope = 'ORDER_TOTAL' then
      select coalesce(sum(si.total_price_dong), 0)
      into v_base
      from public.pos_sale_items si
      join public.pos_skus s on s.id = si.sku_id
      left join public.products p on p.id = s.catalog_product_id
      where si.sale_id = p_sale_id
        and pos_private.resolve_voucher_group(p.metal_class) = v_voucher.apply_group;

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
      into v_target_item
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
        v_base := greatest(0, v_target_item.unit_price_dong) * v_target_item.quantity;
      else
        v_base := greatest(0, coalesce(v_target_item.labor_final_dong, 0)) * v_target_item.quantity;
      end if;

      if v_base <= 0 then
        raise exception 'Thành phần được giảm của sản phẩm bằng 0 cho voucher %.', v_voucher.code
          using errcode = '22023';
      end if;

      if v_voucher.discount_type = 'PERCENT' then
        v_raw_max := round((v_base::numeric * v_voucher.discount_value) / 100.0)::bigint;
      else
        v_raw_max := round(v_voucher.discount_value * v_target_item.quantity)::bigint;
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
      case when v_voucher.discount_scope <> 'ORDER_TOTAL' then v_target_item.id else null end,
      case when v_voucher.discount_scope <> 'ORDER_TOTAL' then v_target_item.sku_id else null end,
      case when v_voucher.discount_scope <> 'ORDER_TOTAL' then v_target_item.sku_snapshot else null end,
      case when v_voucher.discount_scope <> 'ORDER_TOTAL' then v_target_item.product_name_snapshot else null end,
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
$$;

-- 2. complete_sale: 13 -> 14 tham số (p_vouchers) ----------------------------------
drop function if exists pos_private.complete_sale(
  text, text, text, text, jsonb, uuid, text, bigint, date, jsonb, uuid, timestamp with time zone, jsonb
);

CREATE OR REPLACE FUNCTION pos_private.complete_sale(p_idempotency_key text, p_customer_name text, p_customer_phone text, p_payment_method text, p_items jsonb, p_customer_id uuid DEFAULT NULL::uuid, p_note text DEFAULT NULL::text, p_paid_dong bigint DEFAULT NULL::bigint, p_due_date date DEFAULT NULL::date, p_charges jsonb DEFAULT '[]'::jsonb, p_operator_staff_id uuid DEFAULT NULL::uuid, p_pickup_due_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_payment_splits jsonb DEFAULT NULL::jsonb, p_vouchers jsonb DEFAULT '[]'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_actor text;
  v_cached jsonb;
  v_customer_id uuid;
  v_sale_id uuid;
  v_sale_no text;
  v_invoice_id uuid;
  v_invoice_no text;
  v_item record;
  v_charge record;
  v_sku public.pos_skus%rowtype;
  v_gold record;
  v_total bigint := 0;
  v_sku_ids uuid[];
  v_stock integer;
  v_result jsonb;
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_paid bigint;
  v_remaining bigint;
  v_pay_status text;
  v_due date := p_due_date;
  v_operator uuid;
  v_tx_type text := 'SALE';
  v_fulfill text := 'DELIVERED';
  v_any_short boolean := false;
  v_adj bigint;
  v_gold_unit bigint;
  v_stone_default bigint;
  v_stone_unit bigint;
  v_stone_qty integer;
  v_stone_unit_price bigint;
  v_labor_base bigint;
  v_labor_adj bigint;
  v_labor_final bigint;
  v_actual_unit bigint;
  v_line_total bigint;
  v_line_edits jsonb := '[]'::jsonb;
  v_today date := (timezone('Asia/Ho_Chi_Minh', now()))::date;
  v_pickup timestamptz := p_pickup_due_at;
  v_charge_name text;
  v_deposit_wf text := null;
  v_avail integer;
  v_item_status text;
  v_split record;
  v_split_sum bigint := 0;
  v_sale_method text := p_payment_method;
  v_fund_on boolean := false;
  v_fund_codes text[] := array[]::text[];
  v_cust_name text;
  v_cust_cccd text;
  v_staff_name text;
  v_related_gold uuid;
  v_yc_lines jsonb;
  v_yc jsonb;
  v_yc_note text;
  v_gold_stock integer;
  v_sale_item_id uuid;
  v_subtotal_before bigint := 0;
  v_voucher_discount bigint := 0;
begin
  v_actor := pos_private.require_pos_user();
  v_cached := pos_private.begin_idempotency(p_idempotency_key, 'complete_sale');
  if v_cached is not null then
    return v_cached;
  end if;

  begin
    v_operator := pos_private.resolve_operator_staff_id(p_operator_staff_id);
    v_fund_on := pos_private.employee_fund_flag_on();

    if p_payment_method not in ('CASH', 'TRANSFER', 'CARD', 'MIXED') then
      raise exception 'Phương thức thanh toán không hợp lệ' using errcode = '22023';
    end if;
    if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
      raise exception 'Giỏ hàng trống' using errcode = '22023';
    end if;

    select array_agg(x.sku_id order by x.sku_id) into v_sku_ids
    from jsonb_to_recordset(p_items) as x(sku_id uuid, quantity integer, price_adjustment_per_chi bigint);

    if exists (
      select 1 from jsonb_to_recordset(p_items) as x(sku_id uuid, quantity integer, price_adjustment_per_chi bigint)
      group by x.sku_id having count(*) > 1
    ) then
      raise exception 'SKU trùng trong giỏ hàng' using errcode = '22023';
    end if;

    perform s.sku_id
    from public.pos_inventory_stock s
    where s.sku_id = any(v_sku_ids)
    order by s.sku_id
    for update;

    for v_item in
      select * from jsonb_to_recordset(p_items) as x(sku_id uuid, quantity integer, price_adjustment_per_chi bigint)
    loop
      if v_item.quantity is null or v_item.quantity <= 0 then
        raise exception 'Số lượng bán phải > 0' using errcode = '22023';
      end if;
      select quantity into v_stock from public.pos_inventory_stock where sku_id = v_item.sku_id;
      if v_stock is null then
        raise exception 'SKU không tồn tại trên sổ kho' using errcode = 'P0001';
      end if;
      if v_stock < v_item.quantity then
        v_any_short := true;
      end if;
    end loop;

    if v_any_short then
      v_tx_type := 'PREORDER';
      v_fulfill := 'UNFULFILLED';
      if v_pickup is null then
        raise exception 'Đơn đặt hàng phải có ngày giờ hẹn lấy hàng' using errcode = '22023';
      end if;
      if v_pickup < now() then
        raise exception 'Hẹn lấy hàng không được trước thời điểm đặt' using errcode = '22023';
      end if;
    end if;

    if p_customer_id is not null then
      select c.id into v_customer_id from public.pos_customers c where c.id = p_customer_id;
      if v_customer_id is null then
        raise exception 'Không tìm thấy khách hàng' using errcode = 'P0002';
      end if;
    else
      v_customer_id := pos_private.upsert_customer(p_customer_name, p_customer_phone);
    end if;

    if v_tx_type = 'PREORDER' then
      v_sale_no := 'PRE-' || lpad(nextval('public.pos_preorder_seq')::text, 6, '0');
      v_invoice_no := 'DH' || lpad(nextval('public.pos_invoice_seq')::text, 6, '0');
    else
      v_sale_no := 'SALE-' || lpad(nextval('public.pos_sale_seq')::text, 6, '0');
      v_invoice_no := 'HD' || lpad(nextval('public.pos_invoice_seq')::text, 6, '0');
    end if;

    insert into public.pos_sales (
      sale_no, customer_id, status, payment_method, total_dong,
      idempotency_key, actor_email, completed_at, note,
      transaction_type, operator_staff_id, pickup_due_at, fulfillment_status,
      deposit_workflow_status, deposit_price_locked
    ) values (
      v_sale_no, v_customer_id, 'COMPLETED', p_payment_method, 0,
      trim(p_idempotency_key), v_actor, now(), v_note,
      v_tx_type, v_operator, v_pickup, v_fulfill,
      null, true
    )
    returning id into v_sale_id;

    for v_item in
      select * from jsonb_to_recordset(p_items) as x(
        sku_id uuid,
        quantity integer,
        price_adjustment_per_chi bigint,
        stone_price_dong bigint,
        labor_adjust_dong bigint,
        stone_quantity integer,
        stone_unit_price_dong bigint
      )
    loop
      v_sku := pos_private.require_saleable_sku(v_item.sku_id);
      if v_sku.weight_chi is null or v_sku.weight_chi <= 0 then
        raise exception 'Trọng lượng sản phẩm không hợp lệ' using errcode = '22023';
      end if;

      -- P9_SILVER_MANUAL_SELL_ALL_IN
      select * into v_gold from pos_private.compute_gold_unit(v_sku);
      v_adj := coalesce(v_item.price_adjustment_per_chi, 0);

      if upper(trim(coalesce(v_sku.receive_metal_kind, ''))) = 'SILVER' then
        v_gold_unit := v_gold.gold_unit_dong + round(v_adj * v_sku.weight_chi)::bigint;
        if v_gold_unit < 0 then
          raise exception 'Giá giao dịch không hợp lệ' using errcode = '22023';
        end if;
        v_stone_default := 0;
        v_stone_qty := 0;
        v_stone_unit_price := 0;
        v_stone_unit := 0;
        v_labor_base := 0;
        v_labor_adj := 0;
        v_labor_final := 0;
        v_actual_unit := v_gold_unit;
      else
        -- P9.4: no board sell for unlinked GOLD manual — skip ±300k/chỉ assert.
        if not coalesce(v_sku.is_market_gold, false)
           and coalesce(v_gold.gold_sell_dong, 0) > 0 then
          perform pos_private.assert_price_within_or_exception(
            round(v_gold.gold_sell_dong::numeric / v_sku.board_unit_chi)::bigint + v_adj,
            round(v_gold.gold_sell_dong::numeric / v_sku.board_unit_chi)::bigint,
            false, false, null
          );
        end if;

        v_gold_unit := v_gold.gold_unit_dong + round(v_adj * v_sku.weight_chi)::bigint;
        if v_gold_unit < 0 then
          raise exception 'Giá giao dịch không hợp lệ' using errcode = '22023';
        end if;

        v_stone_default := coalesce(v_sku.stone_price_dong, 0);
        if v_item.stone_quantity is not null or v_item.stone_unit_price_dong is not null then
          -- BC-3: tiền đá / chiếc = đơn giá đá × số lượng đá. Thiếu vế nào thì lấy mặc định của SKU.
          v_stone_qty := coalesce(v_item.stone_quantity, v_sku.stone_quantity, 0);
          v_stone_unit_price := coalesce(v_item.stone_unit_price_dong, v_sku.stone_unit_price_dong, 0);
          if v_stone_qty < 0 then
            raise exception 'Số lượng đá không hợp lệ' using errcode = '22023';
          end if;
          if v_stone_unit_price < 0 then
            raise exception 'Đơn giá đá không hợp lệ' using errcode = '22023';
          end if;
          v_stone_unit := v_stone_unit_price * v_stone_qty;
        elsif v_item.stone_price_dong is not null and v_item.stone_price_dong <> v_stone_default then
          -- Client cũ sửa tay tiền đá / chiếc: không có số lượng, đơn giá.
          v_stone_qty := 0;
          v_stone_unit_price := 0;
          v_stone_unit := v_item.stone_price_dong;
        else
          v_stone_qty := coalesce(v_sku.stone_quantity, 0);
          v_stone_unit_price := coalesce(v_sku.stone_unit_price_dong, 0);
          v_stone_unit := v_stone_default;
        end if;
        if v_stone_unit < 0 then
          raise exception 'Giá đá không hợp lệ' using errcode = '22023';
        end if;

        v_labor_base := coalesce(v_sku.labor_fee_dong, 0);
        v_labor_adj := coalesce(v_item.labor_adjust_dong, 0);
        v_labor_final := v_labor_base + v_labor_adj;
        if v_labor_final < 0 then
          raise exception 'Tiền công sau điều chỉnh không được nhỏ hơn 0 (%)', v_sku.sku using errcode = '22023';
        end if;

        v_actual_unit := v_gold_unit + v_stone_unit + v_labor_final;
      end if;
      v_line_total := v_actual_unit * v_item.quantity;

      select quantity into v_stock from public.pos_inventory_stock where sku_id = v_item.sku_id;
      v_avail := least(greatest(coalesce(v_stock, 0), 0), v_item.quantity);
      if v_avail >= v_item.quantity then
        v_item_status := 'IN_STOCK';
      else
        v_item_status := 'BACKORDER';
      end if;

      insert into public.pos_sale_items (
        sale_id, sku_id, quantity, unit_price_dong, total_price_dong,
        gold_sell_dong, weight_chi, board_unit_chi, labor_fee_dong, price_row_id,
        product_name_snapshot, sku_snapshot, reference_unit_price_dong, price_adjustment_per_chi,
        qty_available_at_order, qty_delivered, item_status,
        gold_amount_dong, stone_weight_chi, stone_price_dong, stone_price_default_dong,
        labor_adjust_dong, labor_final_dong,
        stone_quantity, stone_unit_price_dong,
        invoice_show_labor_line
      ) values (
        v_sale_id, v_sku.id, v_item.quantity, v_actual_unit, v_line_total,
        v_gold.gold_sell_dong, v_sku.weight_chi, v_sku.board_unit_chi,
        v_labor_base, coalesce(v_gold.price_row_id, v_sku.price_row_id, ''),
        v_sku.name, v_sku.sku, v_gold.gold_unit_dong + v_stone_default + v_labor_base, v_adj,
        v_avail, 0, v_item_status,
        v_gold_unit, coalesce(v_sku.stone_weight_chi, 0), v_stone_unit, v_stone_default,
        v_labor_adj, v_labor_final,
        v_stone_qty, v_stone_unit_price,
        coalesce(v_sku.invoice_show_labor_line, true)
      );

      if v_adj <> 0 then
        insert into public.pos_price_exceptions (
          transaction_type, transaction_id, line_id,
          reference_price_dong_per_chi, actual_price_dong_per_chi,
          difference_per_chi, weight_chi, reason, created_by
        )
        select
          'SALE', v_sale_id, si.id,
          round(v_gold.gold_sell_dong::numeric / v_sku.board_unit_chi)::bigint,
          round(v_gold.gold_sell_dong::numeric / v_sku.board_unit_chi)::bigint + v_adj,
          v_adj, v_sku.weight_chi,
          'Điều chỉnh giá POS ±300.000đ/chỉ', v_actor
        from public.pos_sale_items si
        where si.sale_id = v_sale_id and si.sku_id = v_sku.id
        order by si.id desc
        limit 1;
      end if;

      if v_stone_unit <> v_stone_default or v_labor_adj <> 0
         or v_stone_qty <> coalesce(v_sku.stone_quantity, 0)
         or v_stone_unit_price <> coalesce(v_sku.stone_unit_price_dong, 0) then
        v_line_edits := v_line_edits || jsonb_build_array(jsonb_build_object(
          'sku', v_sku.sku,
          'stone_price_default_dong', v_stone_default,
          'stone_price_dong', v_stone_unit,
          'stone_quantity_default', coalesce(v_sku.stone_quantity, 0),
          'stone_quantity', v_stone_qty,
          'stone_unit_price_default_dong', coalesce(v_sku.stone_unit_price_dong, 0),
          'stone_unit_price_dong', v_stone_unit_price,
          'labor_fee_dong', v_labor_base,
          'labor_adjust_dong', v_labor_adj,
          'labor_final_dong', v_labor_final
        ));
      end if;

      v_total := v_total + v_line_total;
    end loop;

    if p_charges is not null and jsonb_typeof(p_charges) = 'array' then
      for v_charge in
        select * from jsonb_to_recordset(p_charges) as x(name text, amount_dong bigint, reason text)
      loop
        v_charge_name := nullif(trim(coalesce(v_charge.name, '')), '');
        if v_charge_name is null then
          raise exception 'Khoản phải thu phải có tên' using errcode = '22023';
        end if;
        if v_charge.amount_dong is null or v_charge.amount_dong <= 0 then
          raise exception 'Số tiền khoản phải thu phải > 0' using errcode = '22023';
        end if;
        insert into public.pos_sale_charges (sale_id, name, amount_dong, reason, created_by)
        values (
          v_sale_id, v_charge_name, v_charge.amount_dong,
          nullif(trim(coalesce(v_charge.reason, '')), ''), v_actor
        );
        v_total := v_total + v_charge.amount_dong;
      end loop;
    end if;

    -- P18: voucher trừ vào tổng hóa đơn trước khi tính thanh toán / công nợ
    v_subtotal_before := v_total;
    v_voucher_discount := pos_private.validate_and_record_sale_vouchers(v_sale_id, v_total, p_vouchers);
    if v_voucher_discount > v_total then
      raise exception 'Tổng giảm giá voucher vượt tổng hóa đơn' using errcode = '22023';
    end if;
    v_total := v_total - v_voucher_discount;
    update public.pos_sales
    set subtotal_before_discount_dong = v_subtotal_before,
        voucher_discount_dong = v_voucher_discount
    where id = v_sale_id;

    v_paid := coalesce(p_paid_dong, v_total);
    if v_paid < 0 then
      raise exception 'Số tiền thanh toán không hợp lệ' using errcode = '22023';
    end if;
    if v_paid > v_total then
      raise exception 'Số tiền thanh toán vượt tổng đơn' using errcode = '22023';
    end if;
    v_remaining := v_total - v_paid;
    if v_remaining > 0 then
      if v_due is null then
        raise exception 'Đơn còn nợ phải có ngày hẹn trả' using errcode = '22023';
      end if;
      if v_due < v_today then
        raise exception 'Ngày hẹn thanh toán không được trong quá khứ' using errcode = '22023';
      end if;
    else
      v_due := null;
    end if;
    v_pay_status := pos_private.derive_sale_payment_status(v_paid, v_total, v_due);

    if v_tx_type = 'SALE' and (v_remaining > 0 or v_pickup is not null) then
      v_tx_type := 'DEPOSIT';
      v_fulfill := 'UNFULFILLED';
      v_deposit_wf := 'AWAITING_AGREEMENT';
      if v_pickup is null then
        raise exception 'Đặt cọc / giữ vàng phải có thời gian dự kiến giao vàng' using errcode = '22023';
      end if;
      if v_pickup < now() then
        raise exception 'Thời gian dự kiến giao vàng không được trước thời điểm đặt' using errcode = '22023';
      end if;
      v_sale_no := 'PRE-' || lpad(nextval('public.pos_preorder_seq')::text, 6, '0');
      v_invoice_no := 'DH' || lpad(nextval('public.pos_invoice_seq')::text, 6, '0');
    elsif v_tx_type = 'PREORDER' and v_remaining > 0 then
      v_deposit_wf := 'AWAITING_AGREEMENT';
    elsif v_tx_type = 'SALE' then
      v_pickup := null;
    end if;

    -- P10-03: Flag ON + bán ngay → lưu đơn chờ QT/QV; chưa giao vàng
    if v_fund_on and v_tx_type = 'SALE' then
      v_fulfill := 'UNFULFILLED';
    end if;

    update public.pos_sales
    set
      sale_no = v_sale_no,
      total_dong = v_total,
      paid_dong = v_paid,
      remaining_dong = v_remaining,
      payment_status = v_pay_status,
      due_date = v_due,
      transaction_type = v_tx_type,
      fulfillment_status = v_fulfill,
      pickup_due_at = v_pickup,
      deposit_workflow_status = v_deposit_wf
    where id = v_sale_id;

    insert into public.pos_invoices (
      invoice_no, sale_id, customer_id, status, total_dong, issued_at, actor_email
    ) values (
      v_invoice_no, v_sale_id, v_customer_id, 'ISSUED', v_total, now(), v_actor
    )
    returning id into v_invoice_id;

    if v_paid > 0 then
      if v_fund_on then
        select c.name, c.citizen_id into v_cust_name, v_cust_cccd
        from public.pos_customers c where c.id = v_customer_id;
        if v_operator is not null then
          select s.full_name into v_staff_name from public.pos_staff s where s.id = v_operator;
          select a.id into v_related_gold
          from public.pos_employee_gold_accounts a
          where a.kind = 'STAFF' and a.staff_id = v_operator and a.is_active
          limit 1;
        end if;
        select coalesce(jsonb_agg(jsonb_build_object(
          'name', coalesce(si.product_name_snapshot, si.sku_snapshot, 'Hàng'),
          'purity', null,
          'unit', 'chiếc',
          'weight', si.weight_chi,
          'unitPriceDong', si.unit_price_dong,
          'amountDong', si.total_price_dong
        ) order by si.id), '[]'::jsonb)
        into v_yc_lines
        from public.pos_sale_items si where si.sale_id = v_sale_id;
        v_yc_note := case when v_deposit_wf is not null then 'Tiền đặt cọc lúc bán' else 'Thanh toán lúc bán' end;
        if p_payment_splits is not null
           and jsonb_typeof(p_payment_splits) = 'array'
           and jsonb_array_length(p_payment_splits) > 0 then
          for v_split in
            select * from jsonb_to_recordset(p_payment_splits) as x(method text, amount_dong bigint, receive_account_kind text, receive_account_note text)
          loop
            if v_split.method not in ('CASH', 'TRANSFER') then
              raise exception 'Hình thức thanh toán không hợp lệ' using errcode = '22023';
            end if;
            if v_split.amount_dong is null or v_split.amount_dong <= 0 then
              raise exception 'Số tiền theo hình thức phải > 0' using errcode = '22023';
            end if;
            v_split_sum := v_split_sum + v_split.amount_dong;
            v_yc := pos_private.employee_cash_request_create(
              'THU', v_split.amount_dong, v_split.method,
              'Thu tiền hóa đơn ' || v_invoice_no,
              'sale', v_sale_id, v_invoice_no,
              v_customer_id, v_cust_name, v_cust_cccd,
              v_operator, v_staff_name, v_related_gold,
              v_yc_note, v_yc_lines, v_actor,
              v_split.receive_account_kind, v_split.receive_account_note
            );
            if v_yc->>'code' is not null then
              v_fund_codes := array_append(v_fund_codes, v_yc->>'code');
            end if;
          end loop;
          if v_split_sum <> v_paid then
            raise exception 'Tổng các khoản thanh toán phải khớp số tiền thu' using errcode = '22023';
          end if;
          if (
            select count(distinct x.method)
            from jsonb_to_recordset(p_payment_splits) as x(method text, amount_dong bigint, receive_account_kind text, receive_account_note text)
          ) > 1 then
            v_sale_method := 'MIXED';
          else
            select x.method into v_sale_method
            from jsonb_to_recordset(p_payment_splits) as x(method text, amount_dong bigint, receive_account_kind text, receive_account_note text)
            limit 1;
          end if;
          update public.pos_sales set payment_method = v_sale_method where id = v_sale_id;
        else
          if p_payment_method = 'MIXED' then
            raise exception 'Thanh toán hỗn hợp cần tách số tiền từng hình thức' using errcode = '22023';
          end if;
          v_yc := pos_private.employee_cash_request_create(
            'THU', v_paid, p_payment_method,
            'Thu tiền hóa đơn ' || v_invoice_no,
            'sale', v_sale_id, v_invoice_no,
            v_customer_id, v_cust_name, v_cust_cccd,
            v_operator, v_staff_name, v_related_gold,
            v_yc_note, v_yc_lines, v_actor,
            null::text, null::text
          );
          if v_yc->>'code' is not null then
            v_fund_codes := array_append(v_fund_codes, v_yc->>'code');
          end if;
        end if;
      else
        if p_payment_splits is not null
           and jsonb_typeof(p_payment_splits) = 'array'
           and jsonb_array_length(p_payment_splits) > 0 then
          for v_split in
            select * from jsonb_to_recordset(p_payment_splits) as x(method text, amount_dong bigint, receive_account_kind text, receive_account_note text)
          loop
            if v_split.method not in ('CASH', 'TRANSFER') then
              raise exception 'Hình thức thanh toán không hợp lệ' using errcode = '22023';
            end if;
            if v_split.amount_dong is null or v_split.amount_dong <= 0 then
              raise exception 'Số tiền theo hình thức phải > 0' using errcode = '22023';
            end if;
            v_split_sum := v_split_sum + v_split.amount_dong;
            insert into public.pos_sale_payments (
              sale_id, amount_dong, payment_method, paid_at, actor_email, note,
              idempotency_key, received_by_staff_id,
              receive_account_kind, receive_account_note
            )
            select
              v_sale_id, v_split.amount_dong, v_split.method, now(), v_actor,
              case when v_deposit_wf is not null then 'Tiền đặt cọc lúc bán' else 'Thanh toán lúc bán' end,
              'sale-open:' || trim(p_idempotency_key) || ':' || v_split.method,
              v_operator,
              m.kind, m.note
            from pos_private.normalize_receive_account(
              v_split.method, v_split.receive_account_kind, v_split.receive_account_note, true
            ) as m;
          end loop;
          if v_split_sum <> v_paid then
            raise exception 'Tổng các khoản thanh toán phải khớp số tiền thu' using errcode = '22023';
          end if;
          if (
            select count(distinct x.method)
            from jsonb_to_recordset(p_payment_splits) as x(method text, amount_dong bigint, receive_account_kind text, receive_account_note text)
          ) > 1 then
            v_sale_method := 'MIXED';
          else
            select x.method into v_sale_method
            from jsonb_to_recordset(p_payment_splits) as x(method text, amount_dong bigint, receive_account_kind text, receive_account_note text)
            limit 1;
          end if;
          update public.pos_sales set payment_method = v_sale_method where id = v_sale_id;
        else
          if p_payment_method = 'MIXED' then
            raise exception 'Thanh toán hỗn hợp cần tách số tiền từng hình thức' using errcode = '22023';
          end if;
          if p_payment_method = 'TRANSFER' then
            raise exception 'Chuyển khoản phải chọn tài khoản công ty hoặc cá nhân (gửi payment_splits)'
              using errcode = '22023';
          end if;
          insert into public.pos_sale_payments (
            sale_id, amount_dong, payment_method, paid_at, actor_email, note,
            idempotency_key, received_by_staff_id,
            receive_account_kind, receive_account_note
          ) values (
            v_sale_id, v_paid, p_payment_method, now(), v_actor,
            case when v_deposit_wf is not null then 'Tiền đặt cọc lúc bán' else 'Thanh toán lúc bán' end,
            'sale-open:' || trim(p_idempotency_key),
            v_operator,
            null, null
          );
        end if;
      end if;
    end if;

    if v_tx_type = 'SALE' then
      if v_fund_on then
        -- P10-03: chưa trừ kho / custody; chờ QT confirm rồi QV xác nhận trả vàng
        update public.pos_sale_items
        set qty_delivered = 0
        where sale_id = v_sale_id;
        perform pos_private.sync_sale_fulfillment_header(v_sale_id);
      else
        if v_operator is not null then
          select a.id into v_related_gold
          from public.pos_employee_gold_accounts a
          where a.kind = 'STAFF' and a.staff_id = v_operator and a.is_active
          limit 1;
        end if;
        for v_item in
          select * from jsonb_to_recordset(p_items) as x(sku_id uuid, quantity integer, price_adjustment_per_chi bigint)
        loop
          perform pos_private.apply_stock_change(
            v_item.sku_id, - v_item.quantity,
            'SALE', 'Bán hàng', 'SALE', v_sale_id, v_actor
          );
        end loop;
        update public.pos_sale_items
        set qty_delivered = quantity, item_status = 'DELIVERED'
        where sale_id = v_sale_id;
      end if;
    else
      perform pos_private.sync_sale_fulfillment_header(v_sale_id);
    end if;

    insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
    values (
      v_actor,
      case
        when v_tx_type = 'PREORDER' then 'PREORDER_CREATE'
        when v_tx_type = 'DEPOSIT' then 'DEPOSIT_CREATE'
        else 'SALE'
      end,
      'sale', v_sale_id,
      case
        when v_tx_type = 'PREORDER' then 'Tạo đơn đặt hàng'
        when v_tx_type = 'DEPOSIT' then 'Tạo đơn đặt cọc / TT một phần'
        else 'Bán hàng'
      end,
      jsonb_build_object(
        'sale_no', v_sale_no,
        'invoice_no', v_invoice_no,
        'invoice_id', v_invoice_id,
        'customer_id', v_customer_id,
        'total_dong', v_total,
        'paid_dong', v_paid,
        'remaining_dong', v_remaining,
        'payment_status', v_pay_status,
        'due_date', v_due,
        'transaction_type', v_tx_type,
        'fulfillment_status', v_fulfill,
        'pickup_due_at', v_pickup,
        'deposit_workflow_status', v_deposit_wf,
        'payment_method', v_sale_method,
        'operator_staff_id', v_operator,
        'login_account', v_actor,
        'line_edits', v_line_edits,
        'subtotal_before_discount_dong', v_subtotal_before,
        'voucher_discount_dong', v_voucher_discount
      )
    );

    v_result := jsonb_build_object(
      'ok', true,
      'sale_id', v_sale_id,
      'sale_no', v_sale_no,
      'invoice_id', v_invoice_id,
      'invoice_no', v_invoice_no,
      'customer_id', v_customer_id,
      'total_dong', v_total,
      'paid_dong', v_paid,
      'remaining_dong', v_remaining,
      'payment_status', v_pay_status,
      'due_date', v_due,
      'status', 'COMPLETED',
      'transaction_type', v_tx_type,
      'fulfillment_status', (
        select fulfillment_status from public.pos_sales where id = v_sale_id
      ),
      'pickup_due_at', v_pickup,
      'deposit_workflow_status', v_deposit_wf,
      'payment_method', v_sale_method,
      'operator_staff_id', v_operator,
      'subtotal_before_discount_dong', v_subtotal_before,
      'voucher_discount_dong', v_voucher_discount,
      'fund_request_codes', case when coalesce(array_length(v_fund_codes, 1), 0) > 0 then to_jsonb(v_fund_codes) else '[]'::jsonb end
    );
    return pos_private.finish_idempotency(p_idempotency_key, v_result);
  exception when others then
    perform pos_private.clear_pending_idempotency(p_idempotency_key);
    raise;
  end;
end;
$function$;

-- 3. Wrapper public: 13 -> 14 tham số ------------------------------------------------
drop function if exists public.pos_complete_sale(
  text, text, text, text, jsonb, uuid, text, bigint, date, jsonb, uuid, timestamp with time zone, jsonb
);

create or replace function public.pos_complete_sale(
  p_idempotency_key text,
  p_customer_name text,
  p_customer_phone text,
  p_payment_method text,
  p_items jsonb,
  p_customer_id uuid default null,
  p_note text default null,
  p_paid_dong bigint default null,
  p_due_date date default null,
  p_charges jsonb default '[]'::jsonb,
  p_operator_staff_id uuid default null,
  p_pickup_due_at timestamptz default null,
  p_payment_splits jsonb default null,
  p_vouchers jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
begin
  perform pos_private.require_real_customer_id(p_customer_id);
  return pos_private.complete_sale(
    p_idempotency_key, p_customer_name, p_customer_phone, p_payment_method,
    p_items, p_customer_id, p_note, p_paid_dong, p_due_date,
    p_charges, p_operator_staff_id, p_pickup_due_at, p_payment_splits,
    coalesce(p_vouchers, '[]'::jsonb)
  );
end;
$function$;

revoke all on function public.pos_complete_sale(
  text, text, text, text, jsonb, uuid, text, bigint, date, jsonb, uuid, timestamptz, jsonb, jsonb
) from public, anon;
grant execute on function public.pos_complete_sale(
  text, text, text, text, jsonb, uuid, text, bigint, date, jsonb, uuid, timestamptz, jsonb, jsonb
) to authenticated, service_role;

notify pgrst, 'reload schema';
