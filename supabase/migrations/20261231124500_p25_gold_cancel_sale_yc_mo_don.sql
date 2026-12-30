-- P25: POS «Mở đơn» hủy YC-THU bán còn PENDING.
-- Quỹ vàng hủy YC gắn related_gold của mình; YC-THU bán chưa gắn quỹ vàng cũng hủy được.
-- Không tạo bảng public mới → không đổi GRANT bảng §32.1.
-- Backup function trước khi replace.

create table if not exists tlkv_backup_20261110._routines__p25_gold_cancel_mo_don_20261231 as
select n.nspname as schema_name,
       p.proname,
       pg_get_function_identity_arguments(p.oid) as identity_args,
       pg_get_functiondef(p.oid) as definition,
       now() as backed_up_at
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where n.nspname = 'public'
   and p.proname = 'pos_employee_cash_request_reject';
alter table tlkv_backup_20261110._routines__p25_gold_cancel_mo_don_20261231 enable row level security;
revoke all on tlkv_backup_20261110._routines__p25_gold_cancel_mo_don_20261231 from anon, authenticated;

create or replace function public.pos_employee_cash_request_reject(p_request_id uuid, p_reason text default null)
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
  v_has_gold boolean := false;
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
    if v_req.related_gold_account_id is not null then
      if not pos_private.employee_gold_owns_account(v_req.related_gold_account_id) then
        raise exception 'Forbidden' using errcode = '42501';
      end if;
    else
      -- YC-THU bán chưa gắn quỹ vàng (admin / NV không có TK vàng): TK quỹ vàng hủy được khi còn PENDING.
      if v_req.source_type is distinct from 'sale' then
        raise exception 'Forbidden' using errcode = '42501';
      end if;
      select exists (
        select 1
        from public.pos_employee_gold_accounts a
        join public.pos_staff s on s.id = a.staff_id
        where a.kind = 'STAFF'
          and a.is_active
          and a.branch_id = pos_private.require_current_branch_id()
          and lower(s.email) = lower(v_email)
      ) into v_has_gold;
      if not v_has_gold then
        raise exception 'Forbidden' using errcode = '42501';
      end if;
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

revoke all on function public.pos_employee_cash_request_reject(uuid, text) from public, anon;
grant execute on function public.pos_employee_cash_request_reject(uuid, text) to authenticated, service_role;
