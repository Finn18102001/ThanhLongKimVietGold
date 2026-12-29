-- P29 fix: pos_employee_cash_request_list is STABLE (read-only txn).
-- cash_fund_stamp() runs reconcile/UPDATE — must not run on list; keep stamp on confirm/reject only.
-- Backup: pos_employee_cash_request_list in 20261229181500_p29_cash_fund_yc_reject.sql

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
  v_qt_id uuid;
  v_gold public.pos_employee_gold_accounts%rowtype;
  v_status text := nullif(upper(trim(coalesce(p_status, ''))), '');
  v_total integer;
  v_items jsonb;
  v_gold_only boolean := false;
begin
  perform pos_private.require_pos_user();
  if not v_is_admin then
    v_staff_cash := pos_private.employee_cash_my_staff_account_id();
    if v_staff_cash is null then
      select id into v_qt_id from pos_private.cash_fund_my_qt();
      if v_qt_id is null then
        v_gold := pos_private.gold_fund_my_account();
        if v_gold.id is null then
          raise exception 'Forbidden' using errcode = '42501';
        end if;
        v_gold_only := true;
      end if;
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

revoke all on function public.pos_employee_cash_request_list(text, integer, integer) from public, anon;
grant execute on function public.pos_employee_cash_request_list(text, integer, integer) to authenticated, service_role;