-- P26 (28/12/2026) — Xác nhận trả vàng + in hóa đơn bởi Quỹ tiền.
-- 1) pos_employee_sale_list_awaiting_gold: đơn lập trên chính tài khoản đăng nhập (sale.actor_email)
--    cũng hiện — trigger P24 restamp đổi pos_invoices.actor_email sang chủ phiên QV nên quỹ chính
--    không thấy đơn do chủ phiên khác lập. Thêm canActGold (Admin hoặc chủ TK Quỹ vàng).
-- 2) employee_sale_confirm_gold: thông báo lỗi nêu SKU / tên hàng / mã quỹ; kiểm tồn kho cơ sở
--    trước khi trừ. Logic trừ kho + custody + audit giữ nguyên.
-- 3) pos_invoice_cash_fund_can_print: TK Quỹ tiền được xem/in hóa đơn bán khi đơn đã thanh toán đủ
--    và có YC-THU đã xác nhận. Không đổi trạng thái trả vàng.
-- Backup định nghĩa cũ: tlkv_backup_20261110._routines__p26_20261228.
-- Không tạo/sửa bảng → không cần GRANT bảng (§32.1); GRANT EXECUTE tường minh cho function mới.

create or replace function public.pos_employee_sale_list_awaiting_gold(p_limit integer default 50, p_offset integer default 0)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
 set row_security to 'off'
as $function$
declare
  v_is_admin boolean := public.tlkv_is_admin();
  v_email text := public.tlkv_current_email();
  v_staff_id uuid;
  v_can_act boolean;
  v_total integer;
  v_items jsonb;
begin
  perform pos_private.require_pos_user();
  if not pos_private.employee_fund_flag_on() then
    return jsonb_build_object('items', '[]'::jsonb, 'total', 0);
  end if;

  select s.id into v_staff_id from public.pos_staff s where lower(s.email) = lower(v_email) limit 1;

  v_can_act := v_is_admin or exists (
    select 1
    from public.pos_employee_gold_accounts a
    join public.pos_staff st on st.id = a.staff_id
    where a.kind = 'STAFF' and a.is_active and lower(st.email) = lower(v_email)
  );

  select count(*)::int into v_total
  from public.pos_sales s
  where s.branch_id = (select pos_private.require_current_branch_id())
    and s.status = 'COMPLETED'
    and s.transaction_type = 'SALE'
    and s.fulfillment_status = 'UNFULFILLED'
    and (
      v_is_admin
      or s.operator_staff_id = v_staff_id
      or lower(s.actor_email) = lower(v_email)
      or exists (
        select 1 from public.pos_invoices inv
        where inv.sale_id = s.id and lower(inv.actor_email) = lower(v_email)
      )
    );

  select coalesce(jsonb_agg(row_to_json(t)::jsonb), '[]'::jsonb)
  into v_items
  from (
    select
      s.id as "saleId",
      s.sale_no as "saleNo",
      i.invoice_no as "invoiceNo",
      s.total_dong as "totalDong",
      s.paid_dong as "paidDong",
      s.payment_status as "paymentStatus",
      s.fulfillment_status as "fulfillmentStatus",
      s.created_at as "createdAt",
      c.name as "customerName",
      (
        select count(*)::int from public.pos_employee_cash_requests r
        where r.source_type = 'sale' and r.source_id = s.id and r.kind = 'THU' and r.status = 'PENDING'
      ) as "pendingYcCount",
      (
        select count(*)::int from public.pos_employee_cash_requests r
        where r.source_type = 'sale' and r.source_id = s.id and r.kind = 'THU' and r.status = 'CONFIRMED'
      ) as "confirmedYcCount",
      (
        select count(*)::int from public.pos_employee_cash_requests r
        where r.source_type = 'sale' and r.source_id = s.id and r.kind = 'THU' and r.status = 'PENDING'
      ) = 0
      and (
        select count(*)::int from public.pos_employee_cash_requests r
        where r.source_type = 'sale' and r.source_id = s.id and r.kind = 'THU' and r.status = 'CONFIRMED'
      ) > 0 as "canConfirmGold",
      v_can_act as "canActGold"
    from public.pos_sales s
    left join lateral (
      select invoice_no from public.pos_invoices where sale_id = s.id order by issued_at desc limit 1
    ) i on true
    left join public.pos_customers c on c.id = s.customer_id
    where s.branch_id = (select pos_private.require_current_branch_id())
      and s.status = 'COMPLETED'
      and s.transaction_type = 'SALE'
      and s.fulfillment_status = 'UNFULFILLED'
      and (
        v_is_admin
        or s.operator_staff_id = v_staff_id
        or lower(s.actor_email) = lower(v_email)
        or exists (
          select 1 from public.pos_invoices inv
          where inv.sale_id = s.id and lower(inv.actor_email) = lower(v_email)
        )
      )
    order by s.created_at desc nulls last
    limit greatest(1, least(coalesce(p_limit, 50), 100))
    offset greatest(0, coalesce(p_offset, 0))
  ) t;

  return jsonb_build_object('items', v_items, 'total', v_total);
end;
$function$;

create or replace function pos_private.employee_sale_confirm_gold(p_sale_id uuid)
 returns jsonb
 language plpgsql
 security definer
 set search_path to ''
as $function$
declare
  v_actor text;
  v_sale public.pos_sales%rowtype;
  v_inv_no text;
  v_operator uuid;
  v_related_gold uuid;
  v_related_gold_code text;
  v_apply_custody boolean := false;
  v_pending int;
  v_confirmed int;
  v_item record;
  v_gold_stock integer;
  v_store_stock integer;
  v_is_admin boolean;
  v_my_gold uuid;
begin
  v_actor := pos_private.require_pos_user();
  if not pos_private.employee_fund_flag_on() then
    raise exception 'EMP_FUND_FLAG_OFF' using errcode = '22023';
  end if;

  select * into v_sale from public.pos_sales where id = p_sale_id for update;
  perform pos_private.assert_doc_branch(v_sale.branch_id);
  if v_sale.id is null then
    raise exception 'Không tìm thấy đơn bán' using errcode = 'P0002';
  end if;
  if v_sale.status <> 'COMPLETED' then
    raise exception 'Chỉ xác nhận trả vàng trên đơn đã lưu' using errcode = '22023';
  end if;
  if v_sale.fulfillment_status = 'DELIVERED' then
    select invoice_no into v_inv_no from public.pos_invoices where sale_id = p_sale_id order by issued_at desc limit 1;
    return jsonb_build_object('ok', true, 'alreadyConfirmed', true, 'saleId', p_sale_id, 'invoiceNo', v_inv_no);
  end if;
  if v_sale.fulfillment_status = 'CANCELLED' then
    raise exception 'Đơn đã hủy' using errcode = '22023';
  end if;
  if v_sale.transaction_type <> 'SALE' then
    raise exception 'Xác nhận trả vàng chỉ áp dụng đơn bán ngay (SALE)' using errcode = '22023';
  end if;

  v_is_admin := public.tlkv_is_admin();
  v_my_gold := null;
  begin
    select a.id into v_my_gold
    from public.pos_employee_gold_accounts a
    join public.pos_staff s on s.id = a.staff_id
    where a.kind = 'STAFF' and a.is_active
      and lower(s.email) = lower(v_actor)
    limit 1;
  exception when others then
    v_my_gold := null;
  end;
  if not v_is_admin and v_my_gold is null then
    raise exception 'Chỉ tài khoản Quỹ vàng hoặc Admin được xác nhận trả vàng' using errcode = '42501';
  end if;

  select count(*)::int into v_pending
  from public.pos_employee_cash_requests r
  where r.source_type = 'sale' and r.source_id = p_sale_id and r.kind = 'THU' and r.status = 'PENDING';
  if v_pending > 0 then
    raise exception 'Quỹ tiền chưa xác nhận đủ khoản thu (còn % YC chờ)', v_pending using errcode = '22023';
  end if;

  select count(*)::int into v_confirmed
  from public.pos_employee_cash_requests r
  where r.source_type = 'sale' and r.source_id = p_sale_id and r.kind = 'THU' and r.status = 'CONFIRMED';
  if v_confirmed < 1 and coalesce(v_sale.paid_dong, 0) > 0 then
    raise exception 'Chưa có YC thu đã xác nhận từ Quỹ tiền' using errcode = '22023';
  end if;

  select invoice_no into v_inv_no from public.pos_invoices where sale_id = p_sale_id order by issued_at desc limit 1;
  v_operator := v_sale.operator_staff_id;
  if v_operator is not null then
    select a.id into v_related_gold
    from public.pos_employee_gold_accounts a
    where a.kind = 'STAFF' and a.staff_id = v_operator and a.is_active
    limit 1;
  end if;

  if v_related_gold is null and v_my_gold is not null then
    v_related_gold := v_my_gold;
  end if;
  if v_my_gold is not null and v_related_gold is null then
    raise exception 'EMP_GOLD_NOT_ALLOCATED: Tài khoản Quỹ vàng chưa được Admin cấp vàng để bán'
      using errcode = '22023';
  end if;

  v_apply_custody := v_related_gold is not null
    and not pos_private.employee_gold_uses_store_inventory(v_related_gold);
  if v_related_gold is not null then
    select a.code into v_related_gold_code
    from public.pos_employee_gold_accounts a
    where a.id = v_related_gold;
  end if;

  perform s.sku_id
  from public.pos_inventory_stock s
  where s.branch_id = (select pos_private.require_current_branch_id())
    and s.sku_id in (select si.sku_id from public.pos_sale_items si where si.sale_id = p_sale_id)
  order by s.sku_id
  for update;

  if v_apply_custody then
    perform gs.sku_id
    from public.pos_employee_gold_stock gs
    where gs.account_id = v_related_gold
      and gs.sku_id in (select si.sku_id from public.pos_sale_items si where si.sale_id = p_sale_id)
    for update;
  end if;

  for v_item in
    select si.id as sale_item_id, si.sku_id, si.quantity,
           coalesce(nullif(si.sku_snapshot, ''), si.sku_id::text) as sku_code,
           coalesce(si.product_name_snapshot, '') as product_name
    from public.pos_sale_items si
    where si.sale_id = p_sale_id
    order by si.id
  loop
    if v_apply_custody then
      select coalesce(gs.quantity, 0) into v_gold_stock
      from public.pos_employee_gold_stock gs
      where gs.account_id = v_related_gold and gs.sku_id = v_item.sku_id;
      if coalesce(v_gold_stock, 0) < v_item.quantity then
        raise exception
          'EMP_GOLD_INSUFFICIENT_QTY: Quỹ vàng % chưa được cấp đủ % (%): cần %, có %',
          coalesce(v_related_gold_code, '?'), v_item.sku_code, v_item.product_name,
          v_item.quantity, coalesce(v_gold_stock, 0)
          using errcode = '22023';
      end if;
    end if;

    select coalesce(sum(s.quantity), 0)::int into v_store_stock
    from public.pos_inventory_stock s
    where s.branch_id = (select pos_private.require_current_branch_id())
      and s.sku_id = v_item.sku_id;
    if v_store_stock < v_item.quantity then
      raise exception
        'EMP_STORE_INSUFFICIENT_QTY: Kho cơ sở không đủ tồn % (%): cần %, có %',
        v_item.sku_code, v_item.product_name, v_item.quantity, v_store_stock
        using errcode = 'P0001';
    end if;

    perform pos_private.apply_stock_change(
      v_item.sku_id, - v_item.quantity,
      'SALE', 'Ban hang (xac nhan tra vang)', 'SALE', p_sale_id, v_actor
    );

    if v_apply_custody then
      perform pos_private.employee_gold_post(
        v_related_gold, v_item.sku_id, 'SALE_CUSTODY', 'OUT', v_item.quantity,
        'Tra vang ' || coalesce(v_inv_no, v_sale.sale_no),
        v_actor, now(), null,
        'sale', p_sale_id, coalesce(v_inv_no, v_sale.sale_no),
        'pos_sale_items', v_item.sale_item_id, null
      );
    end if;
  end loop;

  update public.pos_sale_items
  set qty_delivered = quantity, item_status = 'DELIVERED'
  where sale_id = p_sale_id;

  update public.pos_sales
  set fulfillment_status = 'DELIVERED'
  where id = p_sale_id;

  insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
  values (
    v_actor, 'FUND_GOLD_CONFIRM', 'sale', p_sale_id, 'Quy vang xac nhan tra vang',
    jsonb_build_object(
      'sale_no', v_sale.sale_no,
      'invoice_no', v_inv_no,
      'operator_staff_id', v_operator,
      'use_store_inventory', not v_apply_custody and v_related_gold is not null
    )
  );

  return jsonb_build_object(
    'ok', true,
    'alreadyConfirmed', false,
    'saleId', p_sale_id,
    'saleNo', v_sale.sale_no,
    'invoiceNo', v_inv_no,
    'fulfillmentStatus', 'DELIVERED'
  );
end;
$function$;

create or replace function public.pos_invoice_cash_fund_can_print(p_invoice_no text)
 returns boolean
 language plpgsql
 stable security definer
 set search_path to 'public'
 set row_security to 'off'
as $function$
declare
  v_email text := public.tlkv_current_email();
begin
  perform pos_private.require_pos_user();
  if not pos_private.employee_fund_flag_on() then
    return false;
  end if;

  if not exists (
    select 1
    from public.pos_employee_cash_accounts a
    join public.pos_staff st on st.id = a.staff_id
    where a.kind = 'STAFF' and a.is_active and st.is_active
      and lower(st.email) = lower(v_email)
  ) then
    return false;
  end if;

  return exists (
    select 1
    from public.pos_invoices i
    join public.pos_sales s on s.id = i.sale_id
    where i.invoice_no = trim(coalesce(p_invoice_no, ''))
      and i.status <> 'VOIDED'
      and s.status = 'COMPLETED'
      and s.voided_at is null
      and s.payment_status = 'PAID'
      and coalesce(s.remaining_dong, 0) <= 0
      and public.tlkv_branch_visible(i.branch_id)
      and exists (
        select 1 from public.pos_employee_cash_requests r
        where r.source_type = 'sale' and r.source_id = s.id
          and r.kind = 'THU' and r.status = 'CONFIRMED'
      )
  );
end;
$function$;

revoke all on function public.pos_invoice_cash_fund_can_print(text) from public, anon;
grant execute on function public.pos_invoice_cash_fund_can_print(text) to authenticated, service_role;
