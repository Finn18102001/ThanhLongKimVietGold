-- P10: QV (quỹ vàng) được đọc YC-THU/CHI để preview/in phiếu A4.
-- QT xác nhận trùng: alreadyConfirmed kèm quỹ/người đã thu (UI báo lỗi).
-- Không tạo bảng mới (§32.1 N/A).

create or replace function public.pos_employee_cash_request_get(p_request_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
set row_security = off
as $$
declare
  v_email text := public.tlkv_current_email();
  v_is_admin boolean := public.tlkv_is_admin();
  v_staff_cash uuid;
  v_staff_id uuid;
  v_has_gold boolean := false;
  v_is_requester boolean := false;
  v_row jsonb;
begin
  perform pos_private.require_pos_user();

  v_staff_cash := pos_private.employee_cash_my_staff_account_id();

  if not v_is_admin and v_staff_cash is null then
    select s.id into v_staff_id
    from public.pos_staff s
    where lower(s.email) = lower(v_email) and s.is_active
    limit 1;

    if v_staff_id is not null then
      select exists (
        select 1
        from public.pos_employee_gold_accounts a
        where a.kind = 'STAFF' and a.staff_id = v_staff_id and a.is_active
      ) into v_has_gold;
    end if;

    select exists (
      select 1
      from public.pos_employee_cash_requests r
      where r.id = p_request_id
        and lower(coalesce(r.requested_by_email, '')) = lower(v_email)
    ) into v_is_requester;

    if not v_has_gold and not v_is_requester then
      raise exception 'Forbidden' using errcode = '42501';
    end if;
  end if;

  select row_to_json(t)::jsonb into v_row
  from (
    select
      r.id, r.code, r.kind, r.status,
      r.amount_dong as "amountDong",
      r.payment_method as "paymentMethod",
      r.content, r.note,
      r.source_type as "sourceType",
      r.source_id as "sourceId",
      r.source_code as "sourceCode",
      r.customer_id as "customerId",
      r.customer_name as "customerName",
      r.customer_cccd as "customerCccd",
      r.related_staff_name as "relatedStaffName",
      ga.code as "relatedGoldAccountCode",
      r.requested_by_email as "requestedByEmail",
      r.created_at as "createdAt",
      ca.id as "cashAccountId",
      ca.code as "cashAccountCode",
      ca.name as "cashAccountName",
      r.confirmed_by_email as "confirmedByEmail",
      r.confirmed_at as "confirmedAt",
      r.rejected_by_email as "rejectedByEmail",
      r.rejected_at as "rejectedAt",
      r.reject_reason as "rejectReason",
      r.ledger_id as "ledgerId",
      r.lines_json as "lines",
      (r.status = 'PENDING' and (v_is_admin or v_staff_cash is not null)) as "canConfirm",
      (r.status = 'PENDING' and (v_is_admin or v_staff_cash is not null)) as "canReject"
    from public.pos_employee_cash_requests r
    left join public.pos_employee_cash_accounts ca on ca.id = r.cash_account_id
    left join public.pos_employee_gold_accounts ga on ga.id = r.related_gold_account_id
    where r.id = p_request_id
  ) t;

  if v_row is null then raise exception 'EMP_CASH_YC_NOT_FOUND'; end if;
  return v_row;
end;
$$;

revoke all on function public.pos_employee_cash_request_get(uuid) from public, anon;
grant execute on function public.pos_employee_cash_request_get(uuid) to authenticated, service_role;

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
  order by r.created_at desc
  limit 1;

  if v_id is null then raise exception 'EMP_CASH_YC_NOT_FOUND'; end if;
  return public.pos_employee_cash_request_get(v_id);
end;
$$;

revoke all on function public.pos_employee_cash_request_get_by_source(text, uuid, text) from public, anon;
grant execute on function public.pos_employee_cash_request_get_by_source(text, uuid, text) to authenticated, service_role;
