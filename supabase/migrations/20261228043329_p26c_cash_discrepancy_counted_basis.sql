-- START - ECO0692_ANHNT - P26 - 28/12/2026
-- P23 MS-8b (PO 2026-12-28): «Đã đếm đủ tiền» chọn 1 trong 2:
--   SYSTEM  = số tiền tồn đúng → chỉ đóng phiếu, không ghi sổ.
--   COUNTED = số tiền nhân viên nhập đúng → ghi sổ điều chỉnh theo chênh từng loại tiền
--             vào cặp sổ (store_cash/bank_account_id) của quỹ trên phiếu.
-- Backup: tlkv_backup_20261110._routines__p26_20261228 (*__before_p26c)
--         tlkv_backup_20261110.pos_cash_fund_discrepancies__p26c_20261228
--
-- §32.1: bảng pos_cash_fund_discrepancies đã có (RPC-only, chỉ service_role có quyền bảng;
-- không grant anon/authenticated). ADD COLUMN không đổi grant; giữ nguyên chủ đích RPC-only.

alter table public.pos_cash_fund_discrepancies
  add column if not exists resolution_basis text;

alter table public.pos_cash_fund_discrepancies
  drop constraint if exists pos_cash_fund_discrepancies_resolution_basis_check;
alter table public.pos_cash_fund_discrepancies
  add constraint pos_cash_fund_discrepancies_resolution_basis_check
  check (
    resolution_basis is null
    or (resolution_basis in ('SYSTEM', 'COUNTED') and resolution_type = 'COUNTED_OK')
  );

grant select, insert, update, delete on public.pos_cash_fund_discrepancies to service_role;

drop function if exists public.pos_cash_fund_discrepancy_resolve(uuid, text, text);

create or replace function public.pos_cash_fund_discrepancy_resolve(
  p_id uuid,
  p_resolution_type text,
  p_reason text default null,
  p_basis text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $function$
declare
  v_email text;
  v_type text := upper(trim(coalesce(p_resolution_type, '')));
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_basis text := nullif(upper(trim(coalesce(p_basis, ''))), '');
  v_row public.pos_cash_fund_discrepancies%rowtype;
  v_qt public.pos_employee_cash_accounts%rowtype;
  v_acc public.pos_cash_accounts%rowtype;
  v_kind text;
  v_acc_id uuid;
  v_diff bigint;
  v_amount bigint;
  v_ledger_id uuid;
  v_ledgers jsonb := '[]'::jsonb;
  v_content text;
begin
  v_email := pos_private.require_admin();
  if v_type not in ('COUNTED_OK', 'MISSING_IN_OUT', 'OTHER') then
    raise exception 'Chọn cách giải quyết.' using errcode = '22023';
  end if;
  if v_type <> 'COUNTED_OK' and v_reason is null then
    raise exception 'Nhập lý do để hoàn tất.' using errcode = '22023';
  end if;
  if v_type = 'COUNTED_OK' and (v_basis is null or v_basis not in ('SYSTEM', 'COUNTED')) then
    raise exception 'Chọn số tiền đúng: tồn hệ thống hay nhân viên nhập.' using errcode = '22023';
  end if;
  if v_type <> 'COUNTED_OK' then
    v_basis := null;
  end if;

  select * into v_row from public.pos_cash_fund_discrepancies where id = p_id for update;
  if found then perform pos_private.assert_doc_branch(v_row.branch_id); end if;
  if v_row.id is null then
    raise exception 'Không tìm thấy phiếu lệch.' using errcode = '22023';
  end if;
  if v_row.status = 'RESOLVED' then
    return jsonb_build_object('ok', true, 'alreadyResolved', true, 'code', v_row.code);
  end if;

  if v_basis = 'COUNTED' then
    select * into v_qt from public.pos_employee_cash_accounts where id = v_row.qt_account_id;
    if v_qt.id is null or v_qt.store_cash_account_id is null or v_qt.store_bank_account_id is null then
      raise exception 'Quỹ trên phiếu % chưa gắn sổ tiền mặt / ngân hàng.', v_row.code using errcode = '22023';
    end if;

    foreach v_kind in array array['CASH', 'BANK'] loop
      v_diff := case when v_kind = 'CASH' then v_row.diff_cash_dong else v_row.diff_bank_dong end;
      continue when coalesce(v_diff, 0) = 0;
      v_acc_id := case when v_kind = 'CASH' then v_qt.store_cash_account_id else v_qt.store_bank_account_id end;
      v_amount := abs(v_diff);

      select * into v_acc from public.pos_cash_accounts where id = v_acc_id for update;
      if v_acc.id is null then
        raise exception 'CASHFLOW_ACCOUNT_NOT_FOUND';
      end if;
      if v_diff < 0 and v_acc.balance_dong < v_amount then
        raise exception 'CASH_FUND_INSUFFICIENT: % không đủ tiền để điều chỉnh: đang có % đ, cần % đ, thiếu % đ.',
          v_acc.name, pos_private.fmt_dong(v_acc.balance_dong), pos_private.fmt_dong(v_amount),
          pos_private.fmt_dong(v_amount - v_acc.balance_dong)
          using errcode = 'P0001';
      end if;

      v_content := 'Điều chỉnh kiểm kê ' || v_row.code || ' - số tiền nhân viên nhập đúng';
      v_ledger_id := pos_private.cash_post(
        v_acc_id,
        case when v_diff > 0 then 'OTHER_INCOME' else 'OTHER_EXPENSE' end,
        case when v_diff > 0 then 'IN' else 'OUT' end,
        v_amount,
        v_content,
        v_email,
        now(),
        'cash_fund_discrepancy',
        v_row.id,
        v_row.code,
        case when v_kind = 'CASH' then 'cash_fund_discrepancy_cash' else 'cash_fund_discrepancy_bank' end,
        v_row.id
      );
      v_ledgers := v_ledgers || jsonb_build_object(
        'kind', v_kind, 'ledgerId', v_ledger_id, 'accountId', v_acc_id, 'diff', v_diff
      );
    end loop;
  end if;

  update public.pos_cash_fund_discrepancies
  set status = 'RESOLVED',
      resolution_type = v_type,
      resolution_basis = v_basis,
      resolution_reason = v_reason,
      resolved_by_email = v_email,
      resolved_at = now(),
      admin_seen_at = coalesce(admin_seen_at, now())
  where id = v_row.id;

  insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
  values (
    v_email, 'CASH_FUND_DISCREPANCY_RESOLVE', 'cash_fund_discrepancy', v_row.id,
    coalesce(v_reason, case v_basis
      when 'COUNTED' then 'Đã đếm đủ tiền - số tiền nhân viên nhập đúng'
      else 'Đã đếm đủ tiền - số tiền tồn đúng' end),
    jsonb_build_object('code', v_row.code, 'type', v_type, 'basis', v_basis,
      'diffCash', v_row.diff_cash_dong, 'diffBank', v_row.diff_bank_dong, 'owner', v_row.owner_email,
      'ledgers', v_ledgers)
  );

  return jsonb_build_object('ok', true, 'alreadyResolved', false, 'code', v_row.code,
    'basis', v_basis, 'ledgers', v_ledgers);
end;
$function$;

revoke all on function public.pos_cash_fund_discrepancy_resolve(uuid, text, text, text) from public, anon;
grant execute on function public.pos_cash_fund_discrepancy_resolve(uuid, text, text, text) to authenticated, service_role;

create or replace function public.pos_cash_fund_discrepancy_list(
  p_status text default 'OPEN'::text,
  p_from date default null::date,
  p_to date default null::date,
  p_owner_email text default null::text,
  p_limit integer default 10,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable security definer
set search_path to 'public'
set row_security to 'off'
as $function$
declare
  v_status text := upper(trim(coalesce(p_status, 'OPEN')));
  v_owner text := nullif(lower(trim(coalesce(p_owner_email, ''))), '');
  v_from timestamptz := case when p_from is null then null else (p_from::timestamp at time zone 'Asia/Ho_Chi_Minh') end;
  v_to timestamptz := case when p_to is null then null else ((p_to + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh') end;
  v_limit int := greatest(1, least(coalesce(p_limit, 10), 100));
  v_offset int := greatest(0, coalesce(p_offset, 0));
  v_total int;
  v_items jsonb;
  v_owners jsonb;
begin
  perform pos_private.require_admin_reader();
  if v_status not in ('OPEN', 'RESOLVED') then
    raise exception 'Trạng thái không hợp lệ.' using errcode = '22023';
  end if;

  select count(*)::int into v_total
  from public.pos_cash_fund_discrepancies d
  where d.branch_id = (select pos_private.require_current_branch_id())
    and d.status = v_status
    and (v_owner is null or d.owner_email = v_owner)
    and (v_from is null or coalesce(d.resolved_at, d.session_opened_at) >= v_from)
    and (v_to is null or coalesce(d.resolved_at, d.session_opened_at) < v_to);

  select coalesce(jsonb_agg(row_to_json(t)::jsonb), '[]'::jsonb)
  into v_items
  from (
    select d.id, d.code, d.status,
      d.login_email as "loginEmail", d.owner_email as "ownerEmail", d.owner_name as "ownerName",
      d.session_opened_at as "sessionOpenedAt",
      d.expected_cash_dong as "expectedCashDong", d.expected_bank_dong as "expectedBankDong",
      d.counted_cash_dong as "countedCashDong", d.counted_bank_dong as "countedBankDong",
      d.diff_cash_dong as "diffCashDong", d.diff_bank_dong as "diffBankDong",
      d.resolution_type as "resolutionType", d.resolution_basis as "resolutionBasis",
      d.resolution_reason as "resolutionReason",
      d.resolved_by_email as "resolvedByEmail", d.resolved_at as "resolvedAt",
      a.code as "qtAccountCode", a.name as "qtAccountName"
    from public.pos_cash_fund_discrepancies d
    join public.pos_employee_cash_accounts a on a.id = d.qt_account_id
    where d.branch_id = (select pos_private.require_current_branch_id())
    and d.status = v_status
      and (v_owner is null or d.owner_email = v_owner)
      and (v_from is null or coalesce(d.resolved_at, d.session_opened_at) >= v_from)
      and (v_to is null or coalesce(d.resolved_at, d.session_opened_at) < v_to)
    order by coalesce(d.resolved_at, d.session_opened_at) desc
    limit v_limit offset v_offset
  ) t;

  select coalesce(jsonb_agg(jsonb_build_object('email', o.owner_email, 'name', o.owner_name) order by o.owner_name), '[]'::jsonb)
  into v_owners
  from (
    select distinct on (owner_email) owner_email, owner_name
    from public.pos_cash_fund_discrepancies
    order by owner_email, created_at desc
  ) o;

  return jsonb_build_object('items', v_items, 'total', v_total, 'limit', v_limit, 'offset', v_offset, 'owners', v_owners);
end;
$function$;

revoke all on function public.pos_cash_fund_discrepancy_list(text, date, date, text, integer, integer) from public, anon;
grant execute on function public.pos_cash_fund_discrepancy_list(text, date, date, text, integer, integer) to authenticated, service_role;
-- END - ECO0692_ANHNT - P26 - 28/12/2026
