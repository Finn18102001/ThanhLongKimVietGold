-- Cursor - sale-gold-label-dup-yc - 26/12/2026
-- 1) Báo cáo: bán ngay theo fulfillment_status (UNFULFILLED → Chưa giao).
-- 2) Một chứng từ chỉ giữ 1 YC PENDING cùng loại.
-- 3) get_by_source ưu tiên YC PENDING để in phiếu sau khi YC trùng bị đóng.
-- 4) Đóng 6 YC-THU TRANSFER trùng trên HĐ chưa thu. Không void HĐ, không ghi tiền/kho.
-- Backup: tlkv_backup_20261110 (function + 12 dòng YC). Không CREATE TABLE public → không đổi GRANT §32.1.

create table if not exists tlkv_backup_20261110._routines__sale_gold_label_dup_yc as
select n.nspname as schema_name,
       p.proname,
       pg_get_function_identity_arguments(p.oid) as identity_args,
       pg_get_functiondef(p.oid) as definition,
       now() as backed_up_at
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where (n.nspname = 'public' and p.proname in (
         'pos_export_transactions',
         'pos_employee_cash_request_get_by_source'
       ))
    or (n.nspname = 'pos_private' and p.proname = 'employee_cash_request_create');
alter table tlkv_backup_20261110._routines__sale_gold_label_dup_yc enable row level security;
revoke all on tlkv_backup_20261110._routines__sale_gold_label_dup_yc from anon, authenticated;

create table if not exists tlkv_backup_20261110.pos_employee_cash_requests__dup_yc_20261226 as
select r.*
  from public.pos_employee_cash_requests r
 where r.code in (
   'YC-THU-000042','YC-THU-000043',
   'YC-THU-000045','YC-THU-000046',
   'YC-THU-000047','YC-THU-000048',
   'YC-THU-000056','YC-THU-000057',
   'YC-THU-000063','YC-THU-000064',
   'YC-THU-000066','YC-THU-000067'
 );
alter table tlkv_backup_20261110.pos_employee_cash_requests__dup_yc_20261226 enable row level security;
revoke all on tlkv_backup_20261110.pos_employee_cash_requests__dup_yc_20261226 from anon, authenticated;

do $export$
declare
  def text;
  old_case text := $old$          else 'Đã giao'
        end as "goldReturnStatus",$old$;
  new_case text := $new$          when s.fulfillment_status = 'CANCELLED' then 'Đã hủy'
          when s.fulfillment_status in ('DELIVERED', 'FULFILLED') then 'Đã giao'
          else 'Chưa giao'
        end as "goldReturnStatus",$new$;
begin
  def := pg_get_functiondef('public.pos_export_transactions(date,date)'::regprocedure);
  if position(old_case in def) = 0 then
    raise exception 'pos_export_transactions goldReturnStatus CASE không khớp bản live';
  end if;
  execute replace(def, old_case, new_case);
end;
$export$;

create or replace function pos_private.employee_cash_request_create(
  p_kind text,
  p_amount_dong bigint,
  p_payment_method text,
  p_content text,
  p_source_type text,
  p_source_id uuid,
  p_source_code text,
  p_customer_id uuid default null,
  p_customer_name text default null,
  p_customer_cccd text default null,
  p_related_staff_id uuid default null,
  p_related_staff_name text default null,
  p_related_gold_account_id uuid default null,
  p_note text default null,
  p_lines jsonb default '[]'::jsonb,
  p_actor_email text default null,
  p_receive_account_kind text default null,
  p_receive_account_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_kind text := upper(trim(coalesce(p_kind, '')));
  v_method text := upper(trim(coalesce(p_payment_method, 'CASH')));
  v_source text := lower(trim(coalesce(p_source_type, '')));
  v_actor text := coalesce(nullif(trim(coalesce(p_actor_email, '')), ''), public.tlkv_current_email());
  v_code text;
  v_id uuid;
  v_content text;
  v_acc_kind text;
  v_acc_note text;
begin
  if v_kind not in ('THU', 'CHI') then raise exception 'EMP_CASH_YC_KIND_INVALID'; end if;
  if p_amount_dong is null or p_amount_dong <= 0 then raise exception 'EMP_CASH_YC_AMOUNT_INVALID'; end if;
  if v_source not in ('sale', 'buy') then raise exception 'EMP_CASH_YC_SOURCE_INVALID'; end if;
  if p_source_id is null then raise exception 'EMP_CASH_YC_SOURCE_REQUIRED'; end if;
  if v_method not in ('CASH', 'TRANSFER', 'CARD', 'MIXED') then
    v_method := 'CASH';
  end if;

  select m.kind, m.note into v_acc_kind, v_acc_note
  from pos_private.normalize_receive_account(
    v_method, p_receive_account_kind, p_receive_account_note, true
  ) as m;

  v_content := nullif(trim(coalesce(p_content, '')), '');
  if v_content is null then
    v_content := case when v_kind = 'THU' then 'Yêu cầu thu tiền từ hóa đơn' else 'Yêu cầu chi tiền theo phiếu mua' end;
  end if;

  -- Một nguồn chỉ một YC PENDING cùng loại. QT đổi hình thức lúc xác nhận.
  select id, code into v_id, v_code
  from public.pos_employee_cash_requests
  where source_type = v_source
    and source_id = p_source_id
    and kind = v_kind
    and status = 'PENDING'
  order by created_at asc
  limit 1;
  if v_id is not null then
    update public.pos_employee_cash_requests
    set receive_account_kind = coalesce(receive_account_kind, v_acc_kind),
        receive_account_note = coalesce(receive_account_note, v_acc_note),
        updated_at = now()
    where id = v_id
      and (receive_account_kind is null or receive_account_note is null);
    return jsonb_build_object('ok', true, 'id', v_id, 'code', v_code, 'alreadyExists', true);
  end if;

  v_code := pos_private.employee_cash_request_next_code(v_kind);
  insert into public.pos_employee_cash_requests (
    code, kind, status, amount_dong, payment_method, content, note,
    source_type, source_id, source_code,
    customer_id, customer_name, customer_cccd,
    related_gold_account_id, related_staff_id, related_staff_name,
    requested_by_email, lines_json,
    receive_account_kind, receive_account_note
  ) values (
    v_code, v_kind, 'PENDING', p_amount_dong, v_method, v_content,
    nullif(trim(coalesce(p_note, '')), ''),
    v_source, p_source_id, nullif(trim(coalesce(p_source_code, '')), ''),
    p_customer_id, nullif(trim(coalesce(p_customer_name, '')), ''),
    nullif(trim(coalesce(p_customer_cccd, '')), ''),
    p_related_gold_account_id, p_related_staff_id,
    nullif(trim(coalesce(p_related_staff_name, '')), ''),
    v_actor, coalesce(p_lines, '[]'::jsonb),
    v_acc_kind, v_acc_note
  )
  returning id into v_id;

  return jsonb_build_object(
    'ok', true, 'id', v_id, 'code', v_code, 'alreadyExists', false,
    'receive_account_kind', v_acc_kind, 'receive_account_note', v_acc_note
  );
end;
$$;

create or replace function public.pos_employee_cash_request_get_by_source(
  p_source_type text,
  p_source_id uuid,
  p_kind text default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
set row_security = off
as $$
declare
  v_type text := lower(nullif(trim(coalesce(p_source_type, '')), ''));
  v_kind text := upper(nullif(trim(coalesce(p_kind, '')), ''));
  v_id uuid;
begin
  perform pos_private.require_pos_user();
  if v_type is null or v_type not in ('sale', 'buy') then
    raise exception 'EMP_CASH_YC_SOURCE_INVALID' using errcode = '22023';
  end if;
  if p_source_id is null then
    raise exception 'EMP_CASH_YC_SOURCE_INVALID' using errcode = '22023';
  end if;
  if v_kind is not null and v_kind not in ('THU', 'CHI') then
    raise exception 'EMP_CASH_YC_KIND_INVALID' using errcode = '22023';
  end if;

  select r.id into v_id
  from public.pos_employee_cash_requests r
  where r.source_type = v_type
    and r.source_id = p_source_id
    and (v_kind is null or r.kind = v_kind)
  order by
    case r.status
      when 'PENDING' then 0
      when 'CONFIRMED' then 1
      else 2
    end,
    r.created_at desc
  limit 1;

  if v_id is null then raise exception 'EMP_CASH_YC_NOT_FOUND'; end if;
  return public.pos_employee_cash_request_get(v_id);
end;
$$;

do $repair$
declare
  v_n int;
  v_reason text := 'YC trùng cùng hóa đơn — giữ YC gốc CASH, không hủy hóa đơn';
begin
  select count(*) into v_n
    from public.pos_invoices i
    join public.pos_sales s on s.id = i.sale_id
   where i.invoice_no in ('HD005457','HD006336','HD006337','HD006423','HD006429','HD006431')
     and s.status = 'COMPLETED'
     and s.payment_status = 'UNPAID'
     and s.remaining_dong = s.total_dong
     and (
       select count(*) from public.pos_employee_cash_requests r
        where r.source_type = 'sale' and r.source_id = s.id and r.kind = 'THU' and r.status = 'PENDING'
     ) = 2;
  if v_n <> 6 then
    raise exception 'Dữ liệu 6 HĐ trùng YC đã đổi (%), dừng sửa', v_n;
  end if;

  update public.pos_employee_cash_requests r
     set status = 'REJECTED',
         rejected_by_email = 'migration:dup-yc-repair-20261226',
         rejected_at = now(),
         reject_reason = v_reason,
         updated_at = now()
   where r.code in (
           'YC-THU-000043','YC-THU-000046','YC-THU-000048',
           'YC-THU-000057','YC-THU-000064','YC-THU-000067'
         )
     and r.kind = 'THU'
     and r.status = 'PENDING'
     and r.payment_method = 'TRANSFER';

  get diagnostics v_n = row_count;
  if v_n <> 6 then
    raise exception 'Không đóng đủ 6 YC trùng (%)', v_n;
  end if;

  insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload, branch_id)
  select
    'migration:dup-yc-repair-20261226',
    'EMP_CASH_YC_DUP_REJECT',
    'employee_cash_request',
    r.id,
    v_reason,
    jsonb_build_object(
      'code', r.code,
      'source_code', r.source_code,
      'kept_pending', true,
      'voided_invoice', false
    ),
    r.branch_id
  from public.pos_employee_cash_requests r
  where r.code in (
    'YC-THU-000043','YC-THU-000046','YC-THU-000048',
    'YC-THU-000057','YC-THU-000064','YC-THU-000067'
  );
end;
$repair$;
