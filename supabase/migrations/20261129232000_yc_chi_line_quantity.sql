-- YC-CHI lines_json: include per-item quantity from pos_buy_items.
-- Snapshot: tlkv_backup_20261110._routines pos_buy_issue_fund_request before this change.

CREATE OR REPLACE FUNCTION public.pos_buy_issue_fund_request(p_buy_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
declare
  v_actor text;
  v_buy public.pos_buys%rowtype;
  v_amount bigint;
  v_cust_name text;
  v_cust_cccd text;
  v_staff_id uuid;
  v_staff_name text;
  v_related_gold uuid;
  v_yc_lines jsonb;
  v_yc jsonb;
  v_existing record;
begin
  v_actor := pos_private.require_pos_user();
  if not pos_private.employee_fund_flag_on() then
    raise exception 'Feature Flag Quỹ nhân viên đang TẮT' using errcode = 'P0001';
  end if;

  select * into v_buy from public.pos_buys where id = p_buy_id for update;
  if not found then raise exception 'Phiếu mua không tồn tại' using errcode = 'P0001'; end if;
  if v_buy.status <> 'PROCESSING' then
    raise exception 'Giao dịch không còn đang xử lý' using errcode = 'P0001';
  end if;
  if v_buy.workflow_status not in ('INVOICE_ISSUED', 'FORM02_READY') then
    raise exception 'Chỉ phát hành YC-CHI khi đã có hóa đơn mua (chờ Phiếu 02)' using errcode = 'P0001';
  end if;

  v_amount := coalesce(nullif(v_buy.intended_paid_dong, 0), v_buy.total_dong);
  if v_amount is null or v_amount <= 0 then
    raise exception 'Số tiền chi không hợp lệ' using errcode = '22023';
  end if;

  select id, code, status, amount_dong
  into v_existing
  from public.pos_employee_cash_requests
  where source_type = 'buy'
    and source_id = v_buy.id
    and kind = 'CHI'
    and status in ('PENDING', 'CONFIRMED')
  order by case when status = 'CONFIRMED' then 0 else 1 end, created_at desc
  limit 1;

  if v_existing.id is not null then
    return jsonb_build_object(
      'ok', true,
      'id', v_existing.id,
      'code', v_existing.code,
      'status', v_existing.status,
      'amountDong', v_existing.amount_dong,
      'alreadyExists', true,
      'buyNo', v_buy.buy_no
    );
  end if;

  v_cust_name := v_buy.customer_name_snapshot;
  v_cust_cccd := v_buy.customer_citizen_id_snapshot;
  if v_buy.customer_id is not null then
    select coalesce(c.name, v_cust_name), coalesce(c.citizen_id, v_cust_cccd)
      into v_cust_name, v_cust_cccd
    from public.pos_customers c where c.id = v_buy.customer_id;
  end if;

  if nullif(trim(coalesce(v_buy.actor_email, '')), '') is not null then
    select s.id, s.full_name into v_staff_id, v_staff_name
    from public.pos_staff s
    where lower(s.email) = lower(v_buy.actor_email) and s.is_active
    limit 1;
    if v_staff_id is not null then
      select a.id into v_related_gold
      from public.pos_employee_gold_accounts a
      where a.kind = 'STAFF' and a.staff_id = v_staff_id and a.is_active
      limit 1;
    end if;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'name', coalesce(bi.product_name_snapshot, 'Hàng mua'),
    'purity', bi.gold_age,
    'unit', 'chiếc',
    'quantity', coalesce(bi.quantity, 1),
    'weight', coalesce(bi.weight_after_chi, bi.weight_chi),
    'unitPriceDong', bi.unit_price_dong,
    'amountDong', bi.total_price_dong
  ) order by bi.id), '[]'::jsonb)
  into v_yc_lines
  from public.pos_buy_items bi
  where bi.buy_id = v_buy.id;

  v_yc := pos_private.employee_cash_request_create(
    'CHI',
    v_amount,
    coalesce(v_buy.payment_method, 'CASH'),
    'Chi tiền phiếu mua ' || coalesce(v_buy.buy_no, p_buy_id::text),
    'buy',
    v_buy.id,
    v_buy.buy_no,
    v_buy.customer_id,
    v_cust_name,
    v_cust_cccd,
    v_staff_id,
    v_staff_name,
    v_related_gold,
    'YC-CHI in phiếu từ QV (Flag ON) — chờ QT xác nhận trước Phiếu 02',
    v_yc_lines,
    v_actor
  );

  insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
  values (
    v_actor, 'BUY_FUND_YC_ISSUED', 'buy', v_buy.id,
    'In phiếu YC-CHI ' || coalesce(v_yc->>'code', '') || ' cho ' || v_buy.buy_no,
    v_yc
  );

  return jsonb_build_object(
    'ok', true,
    'id', v_yc->'id',
    'code', v_yc->>'code',
    'status', 'PENDING',
    'amountDong', v_amount,
    'alreadyExists', coalesce((v_yc->>'alreadyExists')::boolean, false),
    'buyNo', v_buy.buy_no
  );
end;
$function$;

comment on function public.pos_buy_issue_fund_request(uuid) is
  'Issue YC-CHI for buy before Phiếu 02; lines include quantity.';
