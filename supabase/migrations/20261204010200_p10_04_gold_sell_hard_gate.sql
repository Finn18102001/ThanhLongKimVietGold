-- P10-04 G4: hard-gate custody when confirming trả vàng (P10-03).

create or replace function pos_private.employee_sale_confirm_gold(p_sale_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor text;
  v_sale public.pos_sales%rowtype;
  v_inv_no text;
  v_operator uuid;
  v_related_gold uuid;
  v_pending int;
  v_confirmed int;
  v_item record;
  v_gold_stock integer;
  v_is_admin boolean;
  v_my_gold uuid;
begin
  v_actor := pos_private.require_pos_user();
  if not pos_private.employee_fund_flag_on() then
    raise exception 'EMP_FUND_FLAG_OFF' using errcode = '22023';
  end if;

  select * into v_sale from public.pos_sales where id = p_sale_id for update;
  if v_sale.id is null then
    raise exception 'Khong tim thay don ban' using errcode = 'P0002';
  end if;
  if v_sale.status <> 'COMPLETED' then
    raise exception 'Chi xac nhan tra vang tren don da luu' using errcode = '22023';
  end if;
  if v_sale.fulfillment_status = 'DELIVERED' then
    select invoice_no into v_inv_no from public.pos_invoices where sale_id = p_sale_id order by issued_at desc limit 1;
    return jsonb_build_object('ok', true, 'alreadyConfirmed', true, 'saleId', p_sale_id, 'invoiceNo', v_inv_no);
  end if;
  if v_sale.fulfillment_status = 'CANCELLED' then
    raise exception 'Don da huy' using errcode = '22023';
  end if;
  if v_sale.transaction_type <> 'SALE' then
    raise exception 'Xac nhan tra vang P10-03 hien chi ap dung ban ngay (SALE)' using errcode = '22023';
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
    raise exception 'Chi Quy vang hoac Admin duoc xac nhan tra vang' using errcode = '42501';
  end if;

  select count(*)::int into v_pending
  from public.pos_employee_cash_requests r
  where r.source_type = 'sale' and r.source_id = p_sale_id and r.kind = 'THU' and r.status = 'PENDING';
  if v_pending > 0 then
    raise exception 'Quy tien chua xac nhan du khoan thu (con % YC cho)', v_pending using errcode = '22023';
  end if;

  select count(*)::int into v_confirmed
  from public.pos_employee_cash_requests r
  where r.source_type = 'sale' and r.source_id = p_sale_id and r.kind = 'THU' and r.status = 'CONFIRMED';
  if v_confirmed < 1 and coalesce(v_sale.paid_dong, 0) > 0 then
    raise exception 'Chua co YC thu da xac nhan tu Quy tien' using errcode = '22023';
  end if;

  select invoice_no into v_inv_no from public.pos_invoices where sale_id = p_sale_id order by issued_at desc limit 1;
  v_operator := v_sale.operator_staff_id;
  if v_operator is not null then
    select a.id into v_related_gold
    from public.pos_employee_gold_accounts a
    where a.kind = 'STAFF' and a.staff_id = v_operator and a.is_active
    limit 1;
  end if;

  -- P10-04: QV actor must sell under a gold account (operator or self).
  if v_related_gold is null and v_my_gold is not null then
    v_related_gold := v_my_gold;
  end if;
  if v_my_gold is not null and v_related_gold is null then
    raise exception 'EMP_GOLD_NOT_ALLOCATED: Tai khoan Quỹ vàng chưa được Admin cấp vàng để bán'
      using errcode = '22023';
  end if;

  perform s.sku_id
  from public.pos_inventory_stock s
  where s.sku_id in (select si.sku_id from public.pos_sale_items si where si.sale_id = p_sale_id)
  order by s.sku_id
  for update;

  if v_related_gold is not null then
    perform gs.sku_id
    from public.pos_employee_gold_stock gs
    where gs.account_id = v_related_gold
      and gs.sku_id in (select si.sku_id from public.pos_sale_items si where si.sale_id = p_sale_id)
    for update;
  end if;

  for v_item in
    select si.id as sale_item_id, si.sku_id, si.quantity
    from public.pos_sale_items si
    where si.sale_id = p_sale_id
    order by si.id
  loop
    -- P10-04 hard gate before stock out when custody account applies.
    if v_related_gold is not null then
      select coalesce(gs.quantity, 0) into v_gold_stock
      from public.pos_employee_gold_stock gs
      where gs.account_id = v_related_gold and gs.sku_id = v_item.sku_id;
      if coalesce(v_gold_stock, 0) < v_item.quantity then
        raise exception
          'EMP_GOLD_INSUFFICIENT_QTY: SKU chưa được cấp đủ (cần %, có %)',
          v_item.quantity, coalesce(v_gold_stock, 0)
          using errcode = '22023';
      end if;
    end if;

    perform pos_private.apply_stock_change(
      v_item.sku_id, - v_item.quantity,
      'SALE', 'Ban hang (xac nhan tra vang)', 'SALE', p_sale_id, v_actor
    );

    if v_related_gold is not null then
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
    jsonb_build_object('sale_no', v_sale.sale_no, 'invoice_no', v_inv_no, 'operator_staff_id', v_operator)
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
$$;
