-- P25: hủy YC PENDING phải hủy HĐ bán / phiếu mua gắn.
-- Lỗi: void_sale_invoice / void_buy gọi require_invoice_void_actor (chỉ admin chính),
-- quỹ vàng / quỹ tiền hủy YC thành công nhưng void bị nuốt → đơn vẫn nằm «Đơn đã lưu».
-- Không tạo bảng public mới → không đổi GRANT bảng §32.1.

create table if not exists tlkv_backup_20261110._routines__p25_yc_reject_void_20261231 as
select n.nspname as schema_name,
       p.proname,
       pg_get_function_identity_arguments(p.oid) as identity_args,
       pg_get_functiondef(p.oid) as definition,
       now() as backed_up_at
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where (n.nspname = 'pos_private' and p.proname = 'require_invoice_void_actor')
    or (n.nspname = 'public' and p.proname = 'pos_employee_cash_request_reject');
alter table tlkv_backup_20261110._routines__p25_yc_reject_void_20261231 enable row level security;
revoke all on tlkv_backup_20261110._routines__p25_yc_reject_void_20261231 from anon, authenticated;

create table if not exists tlkv_backup_20261110.pos_invoices__p25_yc_reject_void_20261231 as
select i.*
  from public.pos_invoices i
  join public.pos_sales s on s.id = i.sale_id
 where s.status = 'COMPLETED'
   and s.transaction_type = 'SALE'
   and s.fulfillment_status = 'UNFULFILLED'
   and i.status = 'ISSUED'
   and exists (
     select 1 from public.pos_employee_cash_requests r
     where r.source_type = 'sale' and r.source_id = s.id and r.kind = 'THU' and r.status = 'REJECTED'
   )
   and not exists (
     select 1 from public.pos_employee_cash_requests r
     where r.source_type = 'sale' and r.source_id = s.id and r.kind = 'THU' and r.status in ('PENDING', 'CONFIRMED')
   );
alter table tlkv_backup_20261110.pos_invoices__p25_yc_reject_void_20261231 enable row level security;
revoke all on tlkv_backup_20261110.pos_invoices__p25_yc_reject_void_20261231 from anon, authenticated;

create table if not exists tlkv_backup_20261110.pos_sales__p25_yc_reject_void_20261231 as
select s.*
  from public.pos_sales s
 where s.id in (
   select sale_id from tlkv_backup_20261110.pos_invoices__p25_yc_reject_void_20261231
 );
alter table tlkv_backup_20261110.pos_sales__p25_yc_reject_void_20261231 enable row level security;
revoke all on tlkv_backup_20261110.pos_sales__p25_yc_reject_void_20261231 from anon, authenticated;

create or replace function pos_private.require_invoice_void_actor()
returns text
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_email text := lower(trim(coalesce(public.tlkv_current_email(), '')));
begin
  -- Hủy YC PENDING: cùng người được reject được void chứng từ gắn (P25 R10).
  if coalesce(nullif(current_setting('tlkv.yc_reject_void', true), ''), '') = '1' then
    return pos_private.require_pos_user();
  end if;

  if v_email not in (
    'thanglongkimviet@gmail.com',
    'tuananh18101@gmail.com',
    'linhndtl3007@gmail.com'
  ) then
    raise exception
      'Chỉ tài khoản admin chính cửa hàng được hủy hóa đơn.'
      using errcode = '42501';
  end if;
  return v_email;
end;
$function$;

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

  -- Void chứng từ gắn trong cùng transaction. Lỗi void → rollback cả reject YC.
  perform set_config('tlkv.yc_reject_void', '1', true);
  v_key := 'yc-reject-void:' || v_req.id::text;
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

-- Sửa các HĐ bán đã hủy YC nhưng void bị chặn: chỉ đơn chưa thu, chưa trừ kho, chưa giao.
do $repair$
declare
  rec record;
  v_reason text;
  v_actor text;
begin
  for rec in
    select i.id as invoice_id,
           i.invoice_no,
           s.id as sale_id,
           s.sale_no,
           s.branch_id,
           coalesce(nullif(trim(r.reject_reason), ''), 'Hủy YC — void HĐ gắn') as reject_reason,
           coalesce(nullif(trim(r.rejected_by_email), ''), 'system') as actor_email
      from public.pos_invoices i
      join public.pos_sales s on s.id = i.sale_id
      join lateral (
        select reject_reason, rejected_by_email
          from public.pos_employee_cash_requests r
         where r.source_type = 'sale'
           and r.source_id = s.id
           and r.kind = 'THU'
           and r.status = 'REJECTED'
         order by r.rejected_at desc nulls last
         limit 1
      ) r on true
     where s.status = 'COMPLETED'
       and s.transaction_type = 'SALE'
       and s.fulfillment_status = 'UNFULFILLED'
       and i.status = 'ISSUED'
       and coalesce(s.paid_dong, 0) = 0
       and not exists (
         select 1 from public.pos_sale_payments p where p.sale_id = s.id
       )
       and not exists (
         select 1 from public.pos_inventory_transactions t
          where t.reference_id = s.id and t.type = 'SALE' and t.quantity < 0
       )
       and exists (
         select 1 from public.pos_employee_cash_requests x
          where x.source_type = 'sale' and x.source_id = s.id and x.kind = 'THU' and x.status = 'REJECTED'
       )
       and not exists (
         select 1 from public.pos_employee_cash_requests x
          where x.source_type = 'sale' and x.source_id = s.id and x.kind = 'THU' and x.status in ('PENDING', 'CONFIRMED')
       )
  loop
    v_reason := rec.reject_reason;
    v_actor := lower(rec.actor_email);

    update public.pos_invoices
       set status = 'VOIDED',
           voided_at = now(),
           voided_by = v_actor,
           void_reason = v_reason
     where id = rec.invoice_id
       and status = 'ISSUED';

    update public.pos_sales
       set status = 'VOIDED',
           voided_at = now(),
           voided_by = v_actor,
           void_reason = v_reason,
           remaining_dong = 0,
           payment_status = 'PAID'
     where id = rec.sale_id
       and status = 'COMPLETED';

    update public.pos_receivables
       set paid_dong = total_dong,
           remaining_dong = 0,
           status = 'CLOSED',
           closed_at = coalesce(closed_at, now()),
           updated_at = now()
     where sale_id = rec.sale_id;

    insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload, branch_id)
    values (
      v_actor,
      'INVOICE_VOID',
      'invoice',
      rec.invoice_id,
      v_reason,
      jsonb_build_object(
        'invoice_no', rec.invoice_no,
        'sale_id', rec.sale_id,
        'sale_no', rec.sale_no,
        'repair', 'p25_yc_reject_void',
        'note', 'YC đã REJECTED nhưng void HĐ bị chặn quyền admin'
      ),
      rec.branch_id
    );
  end loop;
end;
$repair$;
