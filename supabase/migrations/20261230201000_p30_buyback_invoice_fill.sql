-- P30 — Kiểm tra HĐ điền phiếu mua, voucher theo ngày mua, sửa intake mua thường.
-- Backup function trước khi replace. Không tạo bảng mới.

insert into tlkv_backup_20261110._routines (schema_name, proname, args, definition)
select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid), pg_get_functiondef(p.oid)
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where (n.nspname, p.proname) in (
  ('public', 'pos_check_buyback_invoice'),
  ('pos_private', 'create_buy_intake')
)
and not exists (
  select 1
  from tlkv_backup_20261110._routines r
  where r.schema_name = n.nspname
    and r.proname = p.proname
    and r.args = pg_get_function_identity_arguments(p.oid)
    and r.definition = pg_get_functiondef(p.oid)
);

create or replace function pos_private.p30_assert_buyback_items(p_sale_id uuid, p_items jsonb)
returns void
language plpgsql
stable
security definer
set search_path to 'public'
as $fn$
declare
  v_sale record;
  v_buy record;
begin
  if p_sale_id is null then
    raise exception 'Hóa đơn mua lại không hợp lệ.' using errcode = '22023';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Danh sách hàng mua trống' using errcode = '22023';
  end if;

  for v_sale in
    select si.sku_id, sum(si.quantity)::integer as quantity
    from public.pos_sale_items si
    where si.sale_id = p_sale_id
    group by si.sku_id
  loop
    if v_sale.sku_id is null then
      raise exception 'Hóa đơn có dòng không gắn sản phẩm.' using errcode = '22023';
    end if;
    select coalesce(sum((item->>'quantity')::integer), 0) as quantity
      into v_buy
    from jsonb_array_elements(p_items) item
    where nullif(item->>'sku_id', '')::uuid = v_sale.sku_id;
    if v_buy.quantity is distinct from v_sale.quantity then
      raise exception 'Phiếu mua phải đủ sản phẩm và số lượng trên hóa đơn.' using errcode = '22023';
    end if;
  end loop;

  for v_buy in
    select nullif(item->>'sku_id', '')::uuid as sku_id, sum((item->>'quantity')::integer) as quantity
    from jsonb_array_elements(p_items) item
    group by 1
  loop
    if v_buy.sku_id is null then
      raise exception 'Mua lại phải giữ đúng sản phẩm trên hóa đơn.' using errcode = '22023';
    end if;
    if not exists (
      select 1 from public.pos_sale_items si
      where si.sale_id = p_sale_id and si.sku_id = v_buy.sku_id
    ) then
      raise exception 'Phiếu mua có sản phẩm không thuộc hóa đơn.' using errcode = '22023';
    end if;
  end loop;
end;
$fn$;

revoke all on function pos_private.p30_assert_buyback_items(uuid, jsonb) from public, anon, authenticated;
grant execute on function pos_private.p30_assert_buyback_items(uuid, jsonb) to service_role;

create or replace function public.pos_check_buyback_invoice(p_invoice_no text)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_inv record;
  v_vouchers jsonb;
  v_lines jsonb;
  v_customer_id uuid;
  v_customer_no text;
  v_customer_name text;
  v_customer_phone text;
  v_walk_in boolean;
  v_used boolean;
begin
  perform pos_private.require_pos_user();
  if nullif(trim(coalesce(p_invoice_no, '')), '') is null then
    raise exception 'Nhập mã hóa đơn' using errcode = '22023';
  end if;

  select * into v_inv from pos_private.buyback_invoice_base(p_invoice_no);
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'Không tìm thấy hóa đơn.');
  end if;
  if v_inv.invoice_status is distinct from 'ISSUED' or v_inv.sale_status is distinct from 'COMPLETED' then
    return jsonb_build_object(
      'ok', false,
      'reason', 'Hóa đơn không còn hiệu lực.',
      'invoiceNo', v_inv.invoice_no,
      'issuedAt', v_inv.issued_at,
      'baseDong', v_inv.base_dong
    );
  end if;
  if v_inv.base_dong is null or v_inv.base_dong <= 0 then
    return jsonb_build_object('ok', false, 'reason', 'Hóa đơn không có tổng tiền gốc.');
  end if;

  select exists (
    select 1
    from public.pos_buys b
    where b.buyback_invoice_id = v_inv.invoice_id
      and b.status not in ('CANCELLED', 'VOIDED', 'FAILED')
  ) into v_used;
  if v_used then
    return jsonb_build_object(
      'ok', false,
      'reason', 'Hóa đơn này đã được dùng cho phiếu mua lại.',
      'invoiceNo', v_inv.invoice_no,
      'issuedAt', v_inv.issued_at,
      'baseDong', v_inv.base_dong
    );
  end if;

  select s.customer_id, c.customer_no, c.name, c.phone, c.is_walk_in
    into v_customer_id, v_customer_no, v_customer_name, v_customer_phone, v_walk_in
  from public.pos_sales s
  left join public.pos_customers c on c.id = s.customer_id
  where s.id = v_inv.sale_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'skuId', si.sku_id,
    'sku', coalesce(si.sku_snapshot, sk.sku),
    'name', coalesce(si.product_name_snapshot, sk.name),
    'quantity', si.quantity,
    'weightChi', si.weight_chi,
    'isMarketGold', coalesce(sk.is_market_gold, false),
    'jewelryBuyClass', sk.jewelry_buy_class,
    'marketClass', sk.market_purity_class,
    'metalClass', coalesce(si.tier_metal_class, p.metal_class),
    'goldAge', p.gold_age,
    'goldType', coalesce(p.metal_class, sk.name),
    'allowDirectBuy', coalesce(sk.allow_direct_buy, false),
    'stoneWeightChi', coalesce(si.stone_weight_chi, 0),
    'stoneQuantity', coalesce(si.stone_quantity, 0),
    'stoneUnitPriceDong', coalesce(si.stone_unit_price_dong, 0)
  ) order by si.id), '[]'::jsonb)
  into v_lines
  from public.pos_sale_items si
  left join public.pos_skus sk on sk.id = si.sku_id
  left join public.products p on p.id = sk.catalog_product_id
  where si.sale_id = v_inv.sale_id;

  if v_lines = '[]'::jsonb then
    return jsonb_build_object('ok', false, 'reason', 'Hóa đơn không có sản phẩm.');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', v.id,
    'code', v.code,
    'name', v.name,
    'discountValue', v.discount_value,
    'invoiceWindowMonths', v.invoice_window_months,
    'buybackAmountDong', round(v_inv.base_dong::numeric * v.discount_value / 100.0)::bigint
  ) order by v.code), '[]'::jsonb)
  into v_vouchers
  from public.pos_vouchers v
  where v.branch_id = pos_private.require_current_branch_id()
    and v.usage_scope = 'BUY'
    and v.is_active
    and v.discount_type = 'PERCENT'
    and v.starts_at <= now()
    and v.ends_at >= now()
    and pos_private.invoice_within_buyback_window(v_inv.issued_at, v.invoice_window_months);

  return jsonb_build_object(
    'ok', true,
    'invoiceId', v_inv.invoice_id,
    'invoiceNo', v_inv.invoice_no,
    'issuedAt', v_inv.issued_at,
    'baseDong', v_inv.base_dong,
    'customerId', v_customer_id,
    'customerNo', v_customer_no,
    'customerName', v_customer_name,
    'customerPhone', v_customer_phone,
    'customerWalkIn', coalesce(v_walk_in, false),
    'lines', v_lines,
    'voucherEligible', v_vouchers <> '[]'::jsonb,
    'vouchers', v_vouchers,
    'reason', case
      when v_vouchers = '[]'::jsonb then 'Không có voucher mua hàng phù hợp với ngày mua.'
      else null
    end
  );
end;
$function$;

revoke all on function public.pos_check_buyback_invoice(text) from public, anon;
grant execute on function public.pos_check_buyback_invoice(text) to authenticated, service_role;

CREATE OR REPLACE FUNCTION pos_private.create_buy_intake(p_idempotency_key text, p_customer_id uuid, p_payment_method text, p_items jsonb, p_note text DEFAULT NULL::text, p_paid_dong bigint DEFAULT NULL::bigint, p_due_date date DEFAULT NULL::date, p_approve_price_exception boolean DEFAULT false, p_price_exception_reason text DEFAULT NULL::text, p_bank_account text DEFAULT NULL::text, p_bank_account_holder text DEFAULT NULL::text, p_charges jsonb DEFAULT '[]'::jsonb, p_buyback jsonb DEFAULT NULL::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_actor text;
  v_is_admin boolean;
  v_cached jsonb;
  v_customer public.pos_customers%rowtype;
  v_buy_id uuid;
  v_buy_no text;
  v_item record;
  v_sku_id uuid;
  v_total bigint := 0;
  v_line_total bigint;
  v_gold_total bigint;
  v_stone_w numeric;
  v_stone_p bigint;
  v_stone_q integer;
  v_stone_u bigint;
  v_per_chi bigint;
  v_ref bigint;
  v_diff bigint;
  v_exception boolean;
  v_is_market boolean;
  v_jewelry_class text;
  v_intended bigint;
  v_due date := p_due_date;
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_result jsonb;
  v_name text;
  v_brand_id uuid;
  v_brand_name text;
  v_bank text;
  v_holder text;
  v_charge record;
  v_charges_total bigint := 0;
  v_has_market boolean := false;
  v_charge_name text;
  v_charge_amt bigint;
  v_buyback record;
  v_has_buyback boolean := false;
  v_metal text;
  v_bb_invoice_id uuid;
  v_bb_invoice_no text;
  v_bb_voucher_id uuid;
  v_bb_base bigint;
  v_bb_amount bigint;
  v_bb_sale_id uuid;
  v_bb_line_no integer := 0;
  v_sale_customer uuid;
begin
  v_actor := pos_private.require_pos_user();
  v_is_admin := public.tlkv_is_admin();
  v_cached := pos_private.begin_idempotency(p_idempotency_key, 'create_buy_intake');
  if v_cached is not null then
    return v_cached;
  end if;

  begin
    if p_payment_method not in ('CASH', 'TRANSFER', 'CARD') then
      raise exception 'Phương thức thanh toán không hợp lệ' using errcode = '22023';
    end if;
    if p_customer_id is null then
      raise exception 'Phải chọn khách hàng khi mua vào' using errcode = '22023';
    end if;
    if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
      raise exception 'Danh sách hàng mua trống' using errcode = '22023';
    end if;

    select * into v_customer from public.pos_customers where id = p_customer_id for share;
    if not found then
      raise exception 'Khách hàng không tồn tại' using errcode = 'P0001';
    end if;
    if v_customer.is_walk_in then
      raise exception 'Không dùng khách lẻ cho giao dịch mua vào' using errcode = '22023';
    end if;

    v_bank := nullif(trim(coalesce(p_bank_account, v_customer.bank_account, '')), '');
    v_holder := nullif(trim(coalesce(p_bank_account_holder, v_customer.bank_account_holder, '')), '');

    if p_buyback is not null and jsonb_typeof(p_buyback) = 'object' then
      select * into v_buyback from pos_private.p30_resolve_buyback(p_buyback);
      if not found then
        raise exception 'Không kiểm tra được hóa đơn mua lại' using errcode = '22023';
      end if;
      v_has_buyback := true;
      v_bb_invoice_id := v_buyback.invoice_id;
      v_bb_invoice_no := v_buyback.invoice_no;
      v_bb_voucher_id := v_buyback.voucher_id;
      v_bb_base := v_buyback.base_dong;
      v_bb_amount := v_buyback.amount_dong;
      select i.sale_id, s.customer_id
        into v_bb_sale_id, v_sale_customer
      from public.pos_invoices i
      join public.pos_sales s on s.id = i.sale_id
      where i.id = v_bb_invoice_id;
      if v_sale_customer is distinct from p_customer_id then
        raise exception 'Khách mua lại phải trùng khách trên hóa đơn.' using errcode = '22023';
      end if;
      perform pos_private.p30_assert_buyback_items(v_bb_sale_id, p_items);
    end if;

    for v_item in
      select *
      from jsonb_to_recordset(p_items) as x(
        sku_id uuid,
        is_market_gold boolean,
        product_name text,
        gold_type text,
        gold_age text,
        quantity integer,
        weight_chi numeric,
        unit_price_dong bigint,
        reference_price_dong_per_chi bigint,
        price_row_id text,
        stone_weight_chi numeric,
        stone_price_dong bigint,
        stone_quantity integer,
        stone_unit_price_dong bigint,
        metal_class text,
        jewelry_buy_class text
      )
    loop
      if v_item.quantity is null or v_item.quantity <= 0 then
        raise exception 'Số lượng mua phải > 0' using errcode = '22023';
      end if;
      if v_item.weight_chi is null or v_item.weight_chi <= 0 then
        raise exception 'Trọng lượng phải > 0' using errcode = '22023';
      end if;
      v_jewelry_class := nullif(trim(coalesce(v_item.jewelry_buy_class, '')), '');
      if v_jewelry_class is not null and v_jewelry_class not in ('9999', '999') then
        raise exception 'Nhóm card vàng trang sức không hợp lệ' using errcode = '22023';
      end if;
      if v_jewelry_class is not null and v_item.sku_id is not null and not v_has_buyback then
        raise exception 'Card trang sức không gắn SKU catalog' using errcode = '22023';
      end if;
      if v_jewelry_class is not null then
        v_per_chi := pos_private.jewelry_card_unit_dong(v_jewelry_class, nullif(trim(coalesce(v_item.gold_age, '')), ''));
      else
        if v_item.unit_price_dong is null or v_item.unit_price_dong < 0 then
          raise exception 'Giá mua không hợp lệ' using errcode = '22023';
        end if;
        v_per_chi := v_item.unit_price_dong;
      end if;
      v_stone_w := coalesce(v_item.stone_weight_chi, 0);
      v_stone_q := coalesce(v_item.stone_quantity, 0);
      v_stone_u := coalesce(v_item.stone_unit_price_dong, 0);
      if v_stone_w < 0 then
        raise exception 'Trọng lượng đá không hợp lệ' using errcode = '22023';
      end if;
      if v_stone_q < 0 then
        raise exception 'Số lượng đá không hợp lệ' using errcode = '22023';
      end if;
      if v_stone_u < 0 then
        raise exception 'Đơn giá đá không hợp lệ' using errcode = '22023';
      end if;
      if v_item.stone_quantity is null and v_item.stone_unit_price_dong is null then
        v_stone_p := coalesce(v_item.stone_price_dong, 0);
      else
        v_stone_p := v_stone_u * v_stone_q;
      end if;
      if v_stone_p < 0 then
        raise exception 'Giá tiền đá không hợp lệ' using errcode = '22023';
      end if;

      v_is_market := coalesce(v_item.is_market_gold, false);
      if v_is_market then
        v_has_market := true;
      end if;
      if v_jewelry_class is not null and v_is_market then
        raise exception 'Card trang sức không phải vàng thị trường' using errcode = '22023';
      end if;

      if v_has_buyback then
        if v_item.sku_id is null then
          raise exception 'Mua lại phải giữ đúng sản phẩm trên hóa đơn.' using errcode = '22023';
        end if;
      elsif not v_is_market and v_jewelry_class is null then
        if v_item.sku_id is null then
          raise exception 'SKU bắt buộc với hàng catalog' using errcode = '22023';
        end if;
        v_ref := v_item.reference_price_dong_per_chi;
        if v_ref is null then
          raise exception 'Thiếu giá tham chiếu cho sản phẩm catalog' using errcode = '22023';
        end if;
        perform pos_private.assert_price_within_or_exception(
          v_per_chi, v_ref, p_approve_price_exception, v_is_admin, p_price_exception_reason
        );
      end if;

      if v_has_buyback then
        v_bb_line_no := v_bb_line_no + 1;
        if v_bb_line_no = 1 then
          v_gold_total := v_bb_amount;
          v_line_total := v_bb_amount;
        else
          v_gold_total := 0;
          v_line_total := 0;
        end if;
      else
        v_gold_total := (v_per_chi::numeric * v_item.weight_chi * v_item.quantity)::bigint;
        v_line_total := v_gold_total + v_stone_p * v_item.quantity;
      end if;
      v_total := v_total + v_line_total;
    end loop;
    if v_has_buyback then
      v_total := v_bb_amount;
    end if;

    if p_charges is not null and jsonb_typeof(p_charges) = 'array' and jsonb_array_length(p_charges) > 0 then
      if v_has_buyback then
        raise exception 'Mua lại không dùng khoản thu thêm' using errcode = '22023';
      end if;
      if not v_has_market then
        raise exception 'Khoản thu thêm chỉ dùng khi mua vàng/bạc thị trường' using errcode = '22023';
      end if;
      for v_charge in
        select * from jsonb_to_recordset(p_charges) as x(name text, amount_dong bigint, reason text)
      loop
        v_charge_name := nullif(trim(coalesce(v_charge.name, '')), '');
        v_charge_amt := v_charge.amount_dong;
        if v_charge_name is null then
          raise exception 'Khoản thu thêm phải có tên' using errcode = '22023';
        end if;
        if v_charge_amt is null or v_charge_amt <= 0 then
          raise exception 'Khoản thu thêm phải lớn hơn 0. Không dùng khoản âm để giảm giá.' using errcode = '22023';
        end if;
        v_charges_total := v_charges_total + v_charge_amt;
      end loop;
      v_total := v_total + v_charges_total;
    end if;

    if p_paid_dong is null then
      v_intended := v_total;
    else
      v_intended := p_paid_dong;
    end if;
    if v_intended < 0 or v_intended > v_total then
      raise exception 'Số tiền dự kiến trả không hợp lệ' using errcode = '22023';
    end if;
    if v_intended < v_total and v_due is null then
      raise exception 'Phải có ngày hẹn trả khi chưa trả đủ' using errcode = '22023';
    end if;
    if v_intended = v_total then
      v_due := null;
    end if;

    v_buy_no := pos_private.next_doc_no('BUY');

    insert into public.pos_buys (
      buy_no, customer_id, status, workflow_status, payment_method,
      total_dong, paid_dong, remaining_dong, payment_status, due_date,
      intended_paid_dong, note, idempotency_key, actor_email, completed_at, created_at,
      customer_name_snapshot, customer_phone_snapshot, customer_citizen_id_snapshot,
      customer_address_snapshot, customer_bank_account_snapshot, customer_bank_holder_snapshot,
      buyback_invoice_id, buyback_invoice_no, buyback_voucher_id, buyback_base_dong, buyback_amount_dong
    ) values (
      v_buy_no, p_customer_id, 'PROCESSING', 'INTAKE', p_payment_method,
      v_total, 0, v_total, 'UNPAID', v_due,
      v_intended, v_note, trim(p_idempotency_key), v_actor, null, now(),
      v_customer.name, v_customer.phone, v_customer.citizen_id,
      v_customer.address, v_bank, v_holder,
      v_bb_invoice_id,
      v_bb_invoice_no,
      v_bb_voucher_id,
      v_bb_base,
      v_bb_amount
    )
    returning id into v_buy_id;

    v_bb_line_no := 0;

    for v_item in
      select *
      from jsonb_to_recordset(p_items) as x(
        sku_id uuid,
        is_market_gold boolean,
        product_name text,
        gold_type text,
        gold_age text,
        quantity integer,
        weight_chi numeric,
        unit_price_dong bigint,
        reference_price_dong_per_chi bigint,
        price_row_id text,
        stone_weight_chi numeric,
        stone_price_dong bigint,
        stone_quantity integer,
        stone_unit_price_dong bigint,
        metal_class text,
        jewelry_buy_class text
      )
    loop
      v_is_market := coalesce(v_item.is_market_gold, false);
      v_jewelry_class := nullif(trim(coalesce(v_item.jewelry_buy_class, '')), '');
      if v_jewelry_class is not null then
        v_per_chi := pos_private.jewelry_card_unit_dong(v_jewelry_class, nullif(trim(coalesce(v_item.gold_age, '')), ''));
      else
        v_per_chi := v_item.unit_price_dong;
      end if;
      v_stone_w := coalesce(v_item.stone_weight_chi, 0);
      v_stone_q := coalesce(v_item.stone_quantity, 0);
      v_stone_u := coalesce(v_item.stone_unit_price_dong, 0);
      if v_item.stone_quantity is null and v_item.stone_unit_price_dong is null then
        v_stone_p := coalesce(v_item.stone_price_dong, 0);
      else
        v_stone_p := v_stone_u * v_stone_q;
      end if;
      if v_has_buyback then
        v_bb_line_no := v_bb_line_no + 1;
        if v_bb_line_no = 1 then
          v_gold_total := v_bb_amount;
          v_line_total := v_bb_amount;
        else
          v_gold_total := 0;
          v_line_total := 0;
        end if;
      else
        v_gold_total := (v_per_chi::numeric * v_item.weight_chi * v_item.quantity)::bigint;
        v_line_total := v_gold_total + v_stone_p * v_item.quantity;
      end if;
      v_name := nullif(trim(coalesce(v_item.product_name, '')), '');

      if v_has_buyback then
        v_sku_id := v_item.sku_id;
        v_ref := v_item.reference_price_dong_per_chi;
        v_diff := null;
        v_exception := false;
        select name into v_name from public.pos_skus where id = v_sku_id;
        if v_name is null then
          raise exception 'SKU không tồn tại' using errcode = 'P0001';
        end if;
        insert into public.pos_inventory_stock (branch_id, sku_id, quantity, updated_at)
        values (pos_private.require_current_branch_id(), v_sku_id, 0, now())
        on conflict (branch_id, sku_id) do nothing;
      elsif v_is_market then
        v_ref := null;
        v_diff := null;
        v_exception := false;
        v_sku_id := pos_private.ensure_market_gold_sku(
          v_name, v_item.gold_type, v_item.gold_age, v_item.weight_chi, v_item.price_row_id
        );
        if v_stone_w > 0 or v_stone_p > 0 or v_stone_q > 0 then
          update public.pos_skus
          set stone_weight_chi = v_stone_w,
              stone_price_dong = v_stone_p,
              stone_quantity = v_stone_q,
              stone_unit_price_dong = v_stone_u
          where id = v_sku_id;
        end if;
        if v_name is null then
          select name into v_name from public.pos_skus where id = v_sku_id;
        end if;
      elsif v_jewelry_class is not null then
        v_ref := pos_private.jewelry_card_buy_dong(v_jewelry_class);
        v_diff := null;
        v_exception := false;
        v_sku_id := pos_private.ensure_jewelry_buy_sku(
          v_name, v_item.gold_age, v_item.weight_chi, v_jewelry_class
        );
        if v_stone_w > 0 or v_stone_p > 0 or v_stone_q > 0 then
          update public.pos_skus
          set stone_weight_chi = v_stone_w,
              stone_price_dong = v_stone_p,
              stone_quantity = v_stone_q,
              stone_unit_price_dong = v_stone_u
          where id = v_sku_id;
        end if;
        if v_name is null then
          select name into v_name from public.pos_skus where id = v_sku_id;
        end if;
      else
        v_sku_id := v_item.sku_id;
        v_ref := v_item.reference_price_dong_per_chi;
        v_diff := case when v_has_buyback then null else v_per_chi - v_ref end;
        v_exception := (not v_has_buyback) and v_ref is not null and abs(v_per_chi - v_ref) > 300000;
        select name into v_name from public.pos_skus where id = v_sku_id and is_active;
        if v_name is null then
          raise exception 'SKU không tồn tại hoặc đã ngừng' using errcode = 'P0001';
        end if;
        insert into public.pos_inventory_stock (branch_id, sku_id, quantity, updated_at)
        values (pos_private.require_current_branch_id(), v_sku_id, 0, now())
        on conflict (branch_id, sku_id) do nothing;
        perform pos_private.p29_apply_catalog_metal_class(
          v_sku_id,
          nullif(trim(coalesce(v_item.metal_class, '')), '')
        );
      end if;

      select s.brand_id, b.name into v_brand_id, v_brand_name
      from public.pos_skus s
      left join public.brands b on b.id = s.brand_id
      where s.id = v_sku_id;

      if v_brand_name is null and v_is_market then
        v_brand_name := 'Vàng thị trường';
      end if;
      if v_brand_name is null and v_jewelry_class is not null then
        v_brand_name := 'Vàng trang sức';
      end if;

      insert into public.pos_buy_items (
        buy_id, sku_id, product_name_snapshot, gold_type, gold_age,
        quantity, weight_chi, weight_before_chi, weight_after_chi,
        unit_price_dong, total_price_dong,
        reference_price_dong_per_chi, price_row_id, is_market_gold,
        price_exception, difference_per_chi, brand_id, brand_name,
        stone_weight_chi, stone_price_dong, gold_amount_dong,
        stone_quantity, stone_unit_price_dong
      ) values (
        v_buy_id, v_sku_id, v_name, nullif(trim(coalesce(v_item.gold_type, '')), ''),
        nullif(trim(coalesce(v_item.gold_age, '')), ''),
        v_item.quantity, v_item.weight_chi, v_item.weight_chi, null,
        v_per_chi, v_line_total,
        v_ref, nullif(trim(coalesce(v_item.price_row_id, '')), ''),
        v_is_market, v_exception, v_diff, v_brand_id, v_brand_name,
        v_stone_w, v_stone_p, v_gold_total,
        v_stone_q, v_stone_u
      );

      if v_exception then
        insert into public.pos_price_exceptions (
          transaction_type, transaction_id, reference_price_dong_per_chi,
          actual_price_dong_per_chi, difference_per_chi, weight_chi,
          reason, created_by, approved_by, approved_at
        ) values (
          'BUY', v_buy_id, v_ref, v_per_chi, v_diff, v_item.weight_chi,
          nullif(trim(coalesce(p_price_exception_reason, '')), ''),
          v_actor, v_actor, now()
        );
      end if;
    end loop;

    if v_has_buyback then
      v_total := v_bb_amount;
    end if;

    if v_charges_total > 0 then
      insert into public.pos_buy_charges (buy_id, name, amount_dong, reason, created_by)
      select
        v_buy_id,
        nullif(trim(coalesce(x.name, '')), ''),
        x.amount_dong,
        nullif(trim(coalesce(x.reason, '')), ''),
        v_actor
      from jsonb_to_recordset(p_charges) as x(name text, amount_dong bigint, reason text)
      where nullif(trim(coalesce(x.name, '')), '') is not null
        and x.amount_dong is not null
        and x.amount_dong > 0;
    end if;

    if v_has_buyback then
      insert into public.pos_buy_voucher_snapshots (
        buy_id, voucher_id, voucher_code, voucher_name, discount_value,
        invoice_id, invoice_no, invoice_issued_at, invoice_window_months,
        base_amount_dong, buyback_amount_dong
      ) values (
        v_buy_id, v_buyback.voucher_id, v_buyback.voucher_code, v_buyback.voucher_name, v_buyback.discount_value,
        v_bb_invoice_id, v_bb_invoice_no, v_buyback.issued_at, v_buyback.invoice_window_months,
        v_bb_base, v_bb_amount
      );
    end if;

    insert into public.pos_audit_log (actor_email, action, entity_type, entity_id, reason, payload)
    values (
      v_actor, 'BUY_INTAKE', 'buy', v_buy_id,
      'Tiếp nhận mua vàng ' || v_buy_no,
      jsonb_build_object(
        'buy_no', v_buy_no,
        'total_dong', v_total,
        'charges_dong', v_charges_total,
        'intended_paid_dong', v_intended,
        'workflow_status', 'INTAKE',
        'buyback_invoice_no', v_bb_invoice_no
      )
    );

    v_result := jsonb_build_object(
      'buyId', v_buy_id,
      'buyNo', v_buy_no,
      'totalDong', v_total,
      'paidDong', 0,
      'remainingDong', v_total,
      'paymentStatus', 'UNPAID',
      'dueDate', v_due,
      'customerId', p_customer_id,
      'status', 'PROCESSING',
      'workflowStatus', 'INTAKE'
    );
    return pos_private.finish_idempotency(p_idempotency_key, v_result);
  exception when others then
    perform pos_private.clear_pending_idempotency(p_idempotency_key);
    raise;
  end;
end;
$function$;

-- Giữ EXECUTE hiện có của create_buy_intake. CREATE OR REPLACE không đổi grant.
