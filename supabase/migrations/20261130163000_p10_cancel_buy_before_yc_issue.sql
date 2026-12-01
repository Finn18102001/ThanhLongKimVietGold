-- P10: Hủy phiếu mua PROCESSING khi chưa In phiếu YC-CHI (không có YC PENDING).
-- Trước đây bắt buộc có YC PENDING → lỗi «đã thay đổi trạng thái» dù chưa phát hành YC.
-- Có YC PENDING → REJECT YC + CANCEL buy (như cũ). Có YC CONFIRMED → vẫn chặn.
-- Không tạo bảng (§32.1 N/A).

create or replace function pos_private.cancel_buy_awaiting_payment(
  p_buy_id uuid,
  p_reason text,
  p_actor_email text
)
returns jsonb
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_buy public.pos_buys%rowtype;
  v_req public.pos_employee_cash_requests%rowtype;
  v_reason text;
  v_updated int;
  v_has_pending boolean := false;
begin
  if p_buy_id is null then
    raise exception 'BUY_CANCEL_AWAITING_ID_REQUIRED' using errcode = '22023';
  end if;

  v_reason := nullif(trim(coalesce(p_reason, '')), '');
  if v_reason is null or length(v_reason) < 3 then
    raise exception 'Phải nhập lý do hủy (tối thiểu 3 ký tự).' using errcode = '22023';
  end if;

  perform pg_advisory_xact_lock(87201428, hashtext(p_buy_id::text));

  select * into v_buy
  from public.pos_buys
  where id = p_buy_id
  for update;
  if not found then
    raise exception 'Phiếu mua không tồn tại' using errcode = 'P0001';
  end if;

  if v_buy.status in ('CANCELLED', 'VOIDED') then
    return jsonb_build_object(
      'ok', true,
      'alreadyCancelled', true,
      'buyId', v_buy.id,
      'buyNo', v_buy.buy_no,
      'status', v_buy.status
    );
  end if;

  if v_buy.status = 'COMPLETED'
     or coalesce(v_buy.workflow_status, '') = 'COMPLETED'
     or coalesce(v_buy.payment_status, '') in ('PAID', 'PARTIAL', 'DEPOSIT', 'PARTIALLY_PAID') then
    raise exception 'Hóa đơn đã được thay đổi trạng thái. Vui lòng kiểm tra lại.'
      using errcode = '22023';
  end if;

  if exists (
    select 1
    from public.pos_employee_cash_requests
    where source_type = 'buy'
      and source_id = v_buy.id
      and status = 'CONFIRMED'
  ) then
    raise exception 'Hóa đơn đã được thay đổi trạng thái. Vui lòng kiểm tra lại.'
      using errcode = '22023';
  end if;

  select * into v_req
  from public.pos_employee_cash_requests
  where source_type = 'buy'
    and source_id = v_buy.id
    and status = 'PENDING'
  order by created_at desc nulls last
  limit 1
  for update;

  v_has_pending := found;

  if v_has_pending then
    update public.pos_employee_cash_requests
    set status = 'REJECTED',
        rejected_by_email = coalesce(nullif(trim(p_actor_email), ''), rejected_by_email),
        rejected_at = now(),
        reject_reason = v_reason,
        updated_at = now()
    where id = v_req.id
      and status = 'PENDING';
    get diagnostics v_updated = row_count;
    if v_updated = 0 then
      raise exception 'Hóa đơn đã được thay đổi trạng thái. Vui lòng kiểm tra lại.'
        using errcode = '22023';
    end if;
  end if;

  update public.pos_buys
  set status = 'CANCELLED',
      workflow_status = 'CANCELLED',
      void_reason = v_reason,
      voided_at = now(),
      voided_by = coalesce(nullif(trim(p_actor_email), ''), voided_by)
  where id = v_buy.id
    and status = 'PROCESSING';
  get diagnostics v_updated = row_count;
  if v_updated = 0 then
    raise exception 'Hóa đơn đã được thay đổi trạng thái. Vui lòng kiểm tra lại.'
      using errcode = '22023';
  end if;

  insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
  values (
    coalesce(nullif(trim(p_actor_email), ''), 'system'),
    case when v_has_pending then 'BUY_CANCEL_AWAITING_PAYMENT' else 'BUY_CANCEL_BEFORE_YC' end,
    'buy',
    v_buy.id,
    v_reason,
    jsonb_build_object(
      'buyNo', v_buy.buy_no,
      'hadPendingYc', v_has_pending,
      'requestId', case when v_has_pending then v_req.id else null end,
      'requestCode', case when v_has_pending then v_req.code else null end,
      'paymentStatusBefore', v_buy.payment_status,
      'workflowStatusBefore', v_buy.workflow_status
    )
  );

  return jsonb_build_object(
    'ok', true,
    'alreadyCancelled', false,
    'buyId', v_buy.id,
    'buyNo', v_buy.buy_no,
    'status', 'CANCELLED',
    'workflowStatus', 'CANCELLED',
    'hadPendingYc', v_has_pending,
    'requestId', case when v_has_pending then v_req.id else null end,
    'requestCode', case when v_has_pending then v_req.code else null end,
    'requestStatus', case when v_has_pending then 'REJECTED' else null end
  );
end;
$$;

revoke all on function pos_private.cancel_buy_awaiting_payment(uuid, text, text) from public;
grant execute on function pos_private.cancel_buy_awaiting_payment(uuid, text, text) to service_role;
