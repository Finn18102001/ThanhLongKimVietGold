-- P29: quỹ tiền chính/phụ (phiên đang mở) + admin xem/hủy YC; lý do hủy bắt buộc; giữ REJECTED.

create or replace function public.pos_employee_cash_request_list(
  p_status text default null::text,
  p_limit integer default 50,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
set row_security to 'off'
as $function$
declare
  v_is_admin boolean := public.tlkv_is_admin();
  v_staff_cash uuid;
  v_fund_stamp jsonb;
  v_gold public.pos_employee_gold_accounts%rowtype;
  v_status text := nullif(upper(trim(coalesce(p_status, ''))), '');
  v_total integer;
  v_items jsonb;
  v_gold_only boolean := false;
begin
  perform pos_private.require_pos_user();
  v_fund_stamp := pos_private.cash_fund_stamp();
  if not v_is_admin then
    v_staff_cash := pos_private.employee_cash_my_staff_account_id();
    if v_staff_cash is null and v_fund_stamp is null then
      v_gold := pos_private.gold_fund_my_account();
      if v_gold.id is null then
        raise exception 'Forbidden' using errcode = '42501';
      end if;
      v_gold_only := true;
    end if;
  end if;
  if v_status is not null and v_status not in ('PENDING', 'CONFIRMED', 'REJECTED') then
    raise exception 'EMP_CASH_YC_STATUS_INVALID';
  end if;

  select count(*)::integer into v_total
  from public.pos_employee_cash_requests r
  where (v_status is null or r.status = v_status)
    and (not v_gold_only or r.related_gold_account_id = v_gold.id);

  select coalesce(jsonb_agg(row_to_json(t)::jsonb), '[]'::jsonb)
  into v_items
  from (
    select
      r.id, r.code, r.kind, r.status,
      r.amount_dong as "amountDong",
      r.payment_method as "paymentMethod",
      r.content, r.note,
      r.source_type as "sourceType",
      r.source_id as "sourceId",
      r.source_code as "sourceCode",
      r.customer_id as "customerId", r.customer_name as "customerName",
      r.customer_cccd as "customerCccd",
      r.related_staff_name as "relatedStaffName",
      ga.code as "relatedGoldAccountCode",
      r.requested_by_email as "requestedByEmail",
      r.created_at as "createdAt",
      ca.code as "cashAccountCode",
      r.confirmed_by_email as "confirmedByEmail",
      r.confirmed_at as "confirmedAt",
      r.rejected_by_email as "rejectedByEmail",
      r.rejected_at as "rejectedAt",
      r.reject_reason as "rejectReason",
      r.lines_json as "lines",
      (r.status = 'PENDING' and not v_gold_only) as "canConfirm",
      (r.status = 'PENDING') as "canReject"
    from public.pos_employee_cash_requests r
    left join public.pos_employee_cash_accounts ca on ca.id = r.cash_account_id
    left join public.pos_employee_gold_accounts ga on ga.id = r.related_gold_account_id
    where (v_status is null or r.status = v_status)
      and (not v_gold_only or r.related_gold_account_id = v_gold.id)
    order by r.created_at desc
    limit greatest(1, least(coalesce(p_limit, 50), 200))
    offset greatest(0, coalesce(p_offset, 0))
  ) t;

  return jsonb_build_object(
    'items', v_items, 'total', v_total,
    'limit', greatest(1, least(coalesce(p_limit, 50), 200)),
    'offset', greatest(0, coalesce(p_offset, 0))
  );
end;
$function$;

create or replace function public.pos_employee_cash_request_reject(
  p_request_id uuid,
  p_reason text default null::text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $function$
declare
  v_email text;
  v_is_admin boolean := public.tlkv_is_admin();
  v_req public.pos_employee_cash_requests%rowtype;
  v_staff_cash uuid;
  v_fund_stamp jsonb;
  v_gold_actor boolean := false;
  v_reason text;
  v_invoice_id uuid;
  v_voided jsonb;
  v_buy public.pos_buys%rowtype;
  v_key text;
  v_stamp jsonb;
begin
  perform pos_private.require_pos_user();
  v_email := public.tlkv_current_email();
  v_staff_cash := pos_private.employee_cash_my_staff_account_id();
  v_fund_stamp := pos_private.cash_fund_stamp();

  select * into v_req from public.pos_employee_cash_requests where id = p_request_id;
  if not found then raise exception 'EMP_CASH_YC_NOT_FOUND'; end if;

  if not v_is_admin and v_staff_cash is null and v_fund_stamp is null then
    if v_req.related_gold_account_id is null
       or not pos_private.employee_gold_owns_account(v_req.related_gold_account_id) then
      raise exception 'Forbidden' using errcode = '42501';
    end if;
    v_gold_actor := true;
  end if;
  v_stamp := v_fund_stamp;

  v_reason := nullif(trim(coalesce(p_reason, '')), '');
  if v_reason is null then
    raise exception 'Hủy YC bắt buộc nhập lý do' using errcode = '22023';
  end if;

  if v_req.status = 'REJECTED' then
    return jsonb_build_object('ok', true, 'code', v_req.code, 'alreadyRejected', true);
  end if;
  if v_req.status <> 'PENDING' then raise exception 'EMP_CASH_YC_NOT_PENDING'; end if;

  if v_req.source_type = 'buy' and v_req.source_id is not null then
    select * into v_buy from public.pos_buys where id = v_req.source_id;
    if found and v_buy.status = 'PROCESSING' then
      v_voided := pos_private.cancel_buy_awaiting_payment(v_req.source_id, v_reason, v_email);
      if v_stamp is not null then
        update public.pos_employee_cash_requests
        set fund_session_id = (v_stamp->>'sessionId')::uuid,
            fund_owner_email = v_stamp->>'ownerEmail'
        where id = v_req.id;
      end if;
      return jsonb_build_object(
        'ok', true,
        'code', v_req.code,
        'alreadyRejected', false,
        'voided', coalesce(v_voided, 'null'::jsonb),
        'sourceType', v_req.source_type,
        'sourceId', v_req.source_id
      );
    end if;
  end if;

  select * into v_req from public.pos_employee_cash_requests where id = p_request_id for update;
  if not found then raise exception 'EMP_CASH_YC_NOT_FOUND'; end if;
  if v_req.status = 'REJECTED' then
    return jsonb_build_object('ok', true, 'code', v_req.code, 'alreadyRejected', true);
  end if;
  if v_req.status <> 'PENDING' then raise exception 'EMP_CASH_YC_NOT_PENDING'; end if;

  update public.pos_employee_cash_requests
  set status = 'REJECTED',
      rejected_by_email = v_email,
      rejected_at = now(),
      reject_reason = v_reason,
      fund_session_id = (v_stamp->>'sessionId')::uuid,
      fund_owner_email = v_stamp->>'ownerEmail',
      updated_at = now()
  where id = v_req.id
    and status = 'PENDING';
  if not found then
    raise exception 'EMP_CASH_YC_NOT_PENDING';
  end if;

  v_key := 'yc-reject-void:' || v_req.id::text;
  begin
    if v_req.source_type = 'sale' then
      select i.id into v_invoice_id
      from public.pos_invoices i
      where i.sale_id = v_req.source_id
      order by i.issued_at desc nulls last
      limit 1;
      if v_invoice_id is not null then
        v_voided := pos_private.void_sale_invoice(v_invoice_id, v_reason, v_key);
      end if;
    elsif v_req.source_type = 'buy' then
      v_voided := pos_private.void_buy(v_req.source_id, v_reason, v_key);
    end if;
  exception when others then
    insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
    values (
      v_email, 'EMP_CASH_YC_REJECT_VOID_SOFT', 'employee_cash_request', v_req.id,
      'Reject YC ok nhưng void chứng từ lỗi: ' || sqlerrm,
      jsonb_build_object('sourceType', v_req.source_type, 'sourceId', v_req.source_id, 'code', v_req.code)
    );
  end;

  return jsonb_build_object(
    'ok', true,
    'code', v_req.code,
    'alreadyRejected', false,
    'voided', coalesce(v_voided, 'null'::jsonb),
    'sourceType', v_req.source_type,
    'sourceId', v_req.source_id
  );
end;
$function$;

revoke all on function public.pos_employee_cash_request_list(text, integer, integer) from public, anon;
grant execute on function public.pos_employee_cash_request_list(text, integer, integer) to authenticated, service_role;
revoke all on function public.pos_employee_cash_request_reject(uuid, text) from public, anon;
grant execute on function public.pos_employee_cash_request_reject(uuid, text) to authenticated, service_role;