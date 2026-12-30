-- P23/P24 2026-12-31: máy sau bám phiên máy mở ca; chỉ máy mở ca đóng ca;
-- máy mở ca thoát/đóng ca thì hủy phiên Auth máy còn lại; xung đột YC/trả vàng báo người đã thao tác.
-- Không tạo bảng public mới → không đổi GRANT bảng §32.1.
-- Backup function trước khi replace.

create table if not exists tlkv_backup_20261110._routines__p23_p24_multidevice_20261231 as
select n.nspname as schema_name,
       p.proname,
       pg_get_function_identity_arguments(p.oid) as identity_args,
       pg_get_functiondef(p.oid) as definition,
       now() as backed_up_at
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where (n.nspname, p.proname) in (
   ('pos_private', 'cash_fund_stamp'),
   ('pos_private', 'gold_fund_stamp'),
   ('pos_private', 'employee_sale_confirm_gold'),
   ('public', 'pos_cash_fund_my_state'),
   ('public', 'pos_gold_fund_my_state'),
   ('public', 'pos_cash_fund_open_session'),
   ('public', 'pos_gold_fund_open_session'),
   ('public', 'pos_cash_fund_close_session'),
   ('public', 'pos_gold_fund_close_session'),
   ('public', 'pos_cash_fund_shift_close'),
   ('public', 'pos_gold_fund_shift_close'),
   ('public', 'pos_employee_cash_request_confirm'),
   ('public', 'pos_employee_cash_request_reject')
 );
alter table tlkv_backup_20261110._routines__p23_p24_multidevice_20261231 enable row level security;
revoke all on tlkv_backup_20261110._routines__p23_p24_multidevice_20261231 from anon, authenticated;

create or replace function pos_private.fund_revoke_peer_auth_sessions()
returns integer
language plpgsql
security definer
set search_path to 'public', 'auth'
set row_security to 'off'
as $$
declare
  v_uid uuid := auth.uid();
  v_sid uuid := pos_private.current_auth_session_id();
  v_n integer := 0;
begin
  if v_uid is null then
    return 0;
  end if;

  delete from auth.refresh_tokens rt
  where rt.session_id in (
    select s.id
    from auth.sessions s
    where s.user_id = v_uid
      and (v_sid is null or s.id is distinct from v_sid)
  );

  delete from auth.sessions s
  where s.user_id = v_uid
    and (v_sid is null or s.id is distinct from v_sid);
  get diagnostics v_n = row_count;
  return v_n;
end;
$$;

revoke all on function pos_private.fund_revoke_peer_auth_sessions() from public, anon, authenticated;

create or replace function public.pos_fund_auth_session_alive()
returns jsonb
language plpgsql
security definer
set search_path to 'public', 'auth'
set row_security to 'off'
as $$
declare
  v_sid uuid := pos_private.current_auth_session_id();
begin
  perform pos_private.require_pos_user();
  if v_sid is not null and not exists (select 1 from auth.sessions s where s.id = v_sid) then
    return jsonb_build_object('alive', false);
  end if;
  return jsonb_build_object('alive', true);
end;
$$;

revoke all on function public.pos_fund_auth_session_alive() from public, anon;
grant execute on function public.pos_fund_auth_session_alive() to authenticated, service_role;

create or replace function pos_private.cash_fund_stamp()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare
  v_qt public.pos_employee_cash_accounts%rowtype;
  v_main public.pos_cash_fund_sessions%rowtype;
  v_own public.pos_cash_fund_sessions%rowtype;
  v_sid uuid := pos_private.current_auth_session_id();
begin
  select * into v_qt from pos_private.cash_fund_my_qt();
  if v_qt.id is null then
    return null;
  end if;

  perform pos_private.cash_fund_reconcile();

  if v_qt.fund_role = 'MAIN' then
    select * into v_own
    from public.pos_cash_fund_sessions
    where qt_account_id = v_qt.id
      and status = 'ACTIVE';
    if v_own.id is null then
      raise exception 'CASH_FUND_SESSION_REQUIRED: Cần kiểm kê tiền và chọn người sở hữu phiên trước khi thao tác.'
        using errcode = 'P0001';
    end if;
  else
    select * into v_main from pos_private.cash_fund_active_main_session();
    if v_main.id is null then
      raise exception 'CASH_FUND_MAIN_NOT_LOGGED_IN: Quỹ tiền chính chưa đăng nhập. Chờ quỹ chính đăng nhập rồi thao tác lại.'
        using errcode = 'P0001';
    end if;
    v_own := pos_private.cash_fund_ensure_sub_session(v_qt, v_main);
  end if;

  perform set_config('tlkv.fund_session_id', v_own.id::text, true);
  perform set_config('tlkv.fund_owner_email', v_own.owner_email, true);

  return jsonb_build_object(
    'sessionId', v_own.id,
    'ownerEmail', v_own.owner_email,
    'ownerName', v_own.owner_name,
    'role', v_qt.fund_role,
    'qtAccountId', v_qt.id,
    'primaryDevice', (v_sid is null or v_own.auth_session_id is not distinct from v_sid)
  );
end;
$$;

create or replace function pos_private.gold_fund_stamp()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare
  v_acc public.pos_employee_gold_accounts%rowtype;
  v_main public.pos_gold_fund_sessions%rowtype;
  v_own public.pos_gold_fund_sessions%rowtype;
  v_sid uuid := pos_private.current_auth_session_id();
begin
  v_acc := pos_private.gold_fund_my_account();
  if v_acc.id is null then
    return null;
  end if;

  perform pos_private.gold_fund_reconcile();

  if v_acc.fund_role = 'MAIN' then
    select * into v_own
    from public.pos_gold_fund_sessions
    where gold_account_id = v_acc.id
      and status = 'ACTIVE';
    if v_own.id is null then
      raise exception 'GOLD_FUND_SESSION_REQUIRED: Cần kiểm kê vàng và chọn người sở hữu phiên trước khi thao tác.'
        using errcode = 'P0001';
    end if;
  else
    v_main := pos_private.gold_fund_active_main_session();
    if v_main.id is null then
      raise exception 'GOLD_FUND_MAIN_NOT_LOGGED_IN: Quỹ vàng chính chưa đăng nhập. Chờ quỹ chính đăng nhập rồi thao tác lại.'
        using errcode = 'P0001';
    end if;
    v_own := pos_private.gold_fund_ensure_sub_session(v_acc, v_main);
  end if;

  perform set_config('tlkv.gold_fund_session_id', v_own.id::text, true);
  perform set_config('tlkv.gold_fund_owner_email', v_own.owner_email, true);

  return jsonb_build_object(
    'sessionId', v_own.id,
    'ownerEmail', v_own.owner_email,
    'ownerName', v_own.owner_name,
    'role', v_acc.fund_role,
    'goldAccountId', v_acc.id,
    'primaryDevice', (v_sid is null or v_own.auth_session_id is not distinct from v_sid)
  );
end;
$$;

create or replace function public.pos_cash_fund_my_state()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare
  v_qt public.pos_employee_cash_accounts%rowtype;
  v_cash public.pos_cash_accounts%rowtype;
  v_bank public.pos_cash_accounts%rowtype;
  v_main public.pos_cash_fund_sessions%rowtype;
  v_own public.pos_cash_fund_sessions%rowtype;
  v_sid uuid := pos_private.current_auth_session_id();
  v_open jsonb := '[]'::jsonb;
  v_primary boolean := false;
begin
  perform pos_private.require_pos_user();
  if not pos_private.employee_fund_flag_on() then
    return jsonb_build_object('flagOn', false, 'role', null);
  end if;

  select * into v_qt from pos_private.cash_fund_my_qt();
  if v_qt.id is null then
    return jsonb_build_object('flagOn', true, 'role', null);
  end if;

  perform pos_private.cash_fund_reconcile();

  select * into v_cash from public.pos_cash_accounts where id = v_qt.store_cash_account_id;
  select * into v_bank from public.pos_cash_accounts where id = v_qt.store_bank_account_id;
  select * into v_main from pos_private.cash_fund_active_main_session();

  if v_qt.fund_role = 'MAIN' then
    select * into v_own
    from public.pos_cash_fund_sessions
    where qt_account_id = v_qt.id
      and status = 'ACTIVE';
    v_primary := v_own.id is not null
      and (v_sid is null or v_own.auth_session_id is not distinct from v_sid);

    select coalesce(jsonb_agg(jsonb_build_object(
      'id', d.id, 'code', d.code,
      'sessionOpenedAt', d.session_opened_at,
      'ownerEmail', d.owner_email, 'ownerName', d.owner_name,
      'diffCashDong', d.diff_cash_dong, 'diffBankDong', d.diff_bank_dong
    ) order by d.session_opened_at desc), '[]'::jsonb)
    into v_open
    from public.pos_cash_fund_discrepancies d
    where d.status = 'OPEN';
  elsif v_main.id is not null then
    v_own := pos_private.cash_fund_ensure_sub_session(v_qt, v_main);
  end if;

  return jsonb_build_object(
    'flagOn', true,
    'role', v_qt.fund_role,
    'qtAccount', jsonb_build_object('id', v_qt.id, 'code', v_qt.code, 'name', v_qt.name),
    'storeCash', jsonb_build_object('id', v_cash.id, 'code', v_cash.code, 'name', v_cash.name, 'balanceDong', v_cash.balance_dong),
    'storeBank', jsonb_build_object('id', v_bank.id, 'code', v_bank.code, 'name', v_bank.name, 'balanceDong', v_bank.balance_dong),
    'mySession', pos_private.cash_fund_session_json(v_own),
    'mainSession', pos_private.cash_fund_session_json(v_main),
    'needsOpening', (v_qt.fund_role = 'MAIN' and v_own.id is null),
    'blocked', (v_qt.fund_role = 'SUB' and v_main.id is null),
    'isPrimaryDevice', v_primary,
    'canCloseShift', (v_qt.fund_role = 'MAIN' and v_primary),
    'openDiscrepancies', v_open
  );
end;
$$;

create or replace function public.pos_gold_fund_my_state()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare
  v_acc public.pos_employee_gold_accounts%rowtype;
  v_own public.pos_gold_fund_sessions%rowtype;
  v_main public.pos_gold_fund_sessions%rowtype;
  v_sid uuid := pos_private.current_auth_session_id();
  v_yesterday jsonb;
  v_system jsonb;
  v_open jsonb;
  v_primary boolean := false;
begin
  perform pos_private.require_pos_user();
  perform pos_private.gold_fund_reconcile();
  v_acc := pos_private.gold_fund_my_account();
  if v_acc.id is null then
    return jsonb_build_object('flagOn', pos_private.employee_fund_flag_on(), 'role', null);
  end if;

  v_main := pos_private.gold_fund_active_main_session();

  if v_acc.fund_role = 'MAIN' then
    select * into v_own
    from public.pos_gold_fund_sessions
    where gold_account_id = v_acc.id
      and status = 'ACTIVE';
    v_primary := v_own.id is not null
      and (v_sid is null or v_own.auth_session_id is not distinct from v_sid);
    v_yesterday := pos_private.gold_fund_group_totals(v_acc.id, true);
    v_system := pos_private.gold_fund_group_totals(v_acc.id, false);
  else
    select * into v_own
    from public.pos_gold_fund_sessions
    where gold_account_id = v_acc.id
      and status = 'ACTIVE'
      and (v_sid is null or auth_session_id is not distinct from v_sid);
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', d.id, 'code', d.code, 'sessionOpenedAt', d.session_opened_at,
    'ownerEmail', d.owner_email, 'ownerName', d.owner_name,
    'diffJewelry', d.diff_jewelry, 'diffInvestment', d.diff_investment, 'diffOther', d.diff_other
  ) order by d.session_opened_at desc), '[]'::jsonb)
  into v_open
  from public.pos_gold_fund_discrepancies d
  where d.gold_account_id = v_acc.id and d.status = 'OPEN';

  return jsonb_build_object(
    'flagOn', pos_private.employee_fund_flag_on(),
    'role', v_acc.fund_role,
    'account', jsonb_build_object('id', v_acc.id, 'code', v_acc.code, 'name', v_acc.name),
    'yesterday', v_yesterday,
    'system', v_system,
    'needsOpening', (v_acc.fund_role = 'MAIN' and v_own.id is null),
    'blocked', (v_acc.fund_role = 'SUB' and v_main.id is null),
    'isPrimaryDevice', v_primary,
    'canCloseShift', (v_acc.fund_role = 'MAIN' and v_primary),
    'openDiscrepancies', coalesce(v_open, '[]'::jsonb),
    'mySession', case when v_own.id is null then null else jsonb_build_object(
      'id', v_own.id, 'ownerEmail', v_own.owner_email, 'ownerName', v_own.owner_name, 'openedAt', v_own.opened_at
    ) end
  );
end;
$$;

create or replace function public.pos_cash_fund_open_session(
  p_expected_cash_dong bigint,
  p_expected_bank_dong bigint,
  p_counted_cash_dong bigint,
  p_counted_bank_dong bigint,
  p_owner_staff_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare
  v_email text;
  v_qt public.pos_employee_cash_accounts%rowtype;
  v_owner public.pos_staff%rowtype;
  v_sid uuid := pos_private.current_auth_session_id();
  v_row public.pos_cash_fund_sessions%rowtype;
  v_cash bigint;
  v_bank bigint;
  v_disc_code text;
begin
  v_email := pos_private.require_pos_user();
  select * into v_qt from pos_private.cash_fund_my_qt();
  if v_qt.id is null or v_qt.fund_role <> 'MAIN' then
    raise exception 'Chỉ tài khoản quỹ tiền chính mở phiên kiểm kê.' using errcode = '42501';
  end if;
  if p_counted_cash_dong is null or p_counted_cash_dong < 0
     or p_counted_bank_dong is null or p_counted_bank_dong < 0 then
    raise exception 'Số tiền kiểm kê không hợp lệ.' using errcode = '22023';
  end if;

  perform pos_private.cash_fund_reconcile();

  select * into v_row
  from public.pos_cash_fund_sessions
  where qt_account_id = v_qt.id and status = 'ACTIVE'
  for update;
  if v_row.id is not null then
    return jsonb_build_object('ok', true, 'alreadyOpen', true, 'session', pos_private.cash_fund_session_json(v_row));
  end if;

  select * into v_owner from public.pos_staff where id = p_owner_staff_id and is_active;
  if v_owner.id is null then
    raise exception 'Chọn người sở hữu phiên (nhân viên đang hoạt động).' using errcode = '22023';
  end if;
  if exists (
    select 1 from public.pos_employee_cash_accounts a
    where a.staff_id = v_owner.id and a.fund_role is not null and a.is_active
  ) then
    raise exception 'Người sở hữu phiên phải là nhân viên, không phải tài khoản quỹ.' using errcode = '22023';
  end if;

  select balance_dong into v_cash from public.pos_cash_accounts where id = v_qt.store_cash_account_id for update;
  select balance_dong into v_bank from public.pos_cash_accounts where id = v_qt.store_bank_account_id for update;
  if v_cash is distinct from p_expected_cash_dong or v_bank is distinct from p_expected_bank_dong then
    raise exception 'CASH_FUND_BALANCE_CHANGED: Số dư vừa thay đổi (tiền mặt % đ, ngân hàng % đ). Tải lại rồi kiểm kê lại.',
      pos_private.fmt_dong(v_cash), pos_private.fmt_dong(v_bank)
      using errcode = 'P0001';
  end if;

  begin
    insert into public.pos_cash_fund_sessions (
      qt_account_id, fund_role, login_email, auth_session_id,
      owner_staff_id, owner_email, owner_name,
      opening_cash_dong, opening_bank_dong,
      counted_cash_dong, counted_bank_dong,
      diff_cash_dong, diff_bank_dong
    ) values (
      v_qt.id, 'MAIN', v_email, v_sid,
      v_owner.id, lower(v_owner.email), v_owner.full_name,
      v_cash, v_bank,
      p_counted_cash_dong, p_counted_bank_dong,
      p_counted_cash_dong - v_cash, p_counted_bank_dong - v_bank
    )
    returning * into v_row;
  exception when unique_violation then
    select * into v_row
    from public.pos_cash_fund_sessions
    where qt_account_id = v_qt.id and status = 'ACTIVE';
    return jsonb_build_object('ok', true, 'alreadyOpen', true, 'session', pos_private.cash_fund_session_json(v_row));
  end;

  if v_row.diff_cash_dong <> 0 or v_row.diff_bank_dong <> 0 then
    v_disc_code := pos_private.next_doc_no('CASH_DISC');
    insert into public.pos_cash_fund_discrepancies (
      code, session_id, qt_account_id, login_email, owner_email, owner_name, session_opened_at,
      expected_cash_dong, expected_bank_dong, counted_cash_dong, counted_bank_dong,
      diff_cash_dong, diff_bank_dong
    ) values (
      v_disc_code, v_row.id, v_qt.id, v_email, v_row.owner_email, v_row.owner_name, v_row.opened_at,
      v_cash, v_bank, p_counted_cash_dong, p_counted_bank_dong,
      v_row.diff_cash_dong, v_row.diff_bank_dong
    );
  end if;

  insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
  values (
    v_email, 'CASH_FUND_SESSION_OPEN', 'cash_fund_session', v_row.id,
    'Mở phiên quỹ tiền chính',
    jsonb_build_object(
      'owner', v_row.owner_email,
      'authSessionId', v_sid,
      'expectedCash', v_cash, 'expectedBank', v_bank,
      'countedCash', p_counted_cash_dong, 'countedBank', p_counted_bank_dong,
      'discrepancyCode', v_disc_code
    )
  );

  return jsonb_build_object(
    'ok', true,
    'alreadyOpen', false,
    'session', pos_private.cash_fund_session_json(v_row),
    'discrepancyCode', v_disc_code
  );
end;
$$;

create or replace function public.pos_gold_fund_open_session(
  p_counted_jewelry integer,
  p_counted_investment integer,
  p_counted_other integer,
  p_owner_staff_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare
  v_email text;
  v_acc public.pos_employee_gold_accounts%rowtype;
  v_owner public.pos_staff%rowtype;
  v_sid uuid := pos_private.current_auth_session_id();
  v_old public.pos_gold_fund_sessions%rowtype;
  v_row public.pos_gold_fund_sessions%rowtype;
  v_yesterday jsonb;
  v_system jsonb;
  v_diff_j integer;
  v_diff_i integer;
  v_diff_o integer;
  v_disc text;
begin
  v_email := pos_private.require_pos_user();
  v_acc := pos_private.gold_fund_my_account();
  if v_acc.id is null or v_acc.fund_role <> 'MAIN' then
    raise exception 'Chỉ tài khoản quỹ vàng chính mở phiên kiểm kê.' using errcode = '42501';
  end if;
  if p_counted_jewelry is null or p_counted_jewelry < 0
     or p_counted_investment is null or p_counted_investment < 0
     or p_counted_other is null or p_counted_other < 0 then
    raise exception 'Số lượng kiểm kê không hợp lệ.' using errcode = '22023';
  end if;
  select * into v_owner from public.pos_staff where id = p_owner_staff_id and is_active;
  if v_owner.id is null then
    raise exception 'Chọn người sở hữu phiên.' using errcode = '22023';
  end if;

  perform pos_private.gold_fund_reconcile();

  select * into v_old
  from public.pos_gold_fund_sessions
  where gold_account_id = v_acc.id and status = 'ACTIVE'
  for update;
  if v_old.id is not null then
    return jsonb_build_object(
      'ok', true,
      'alreadyOpen', true,
      'session', jsonb_build_object('id', v_old.id, 'ownerEmail', v_old.owner_email, 'ownerName', v_old.owner_name),
      'discrepancyCode', null
    );
  end if;

  v_yesterday := pos_private.gold_fund_group_totals(v_acc.id, true);
  v_system := pos_private.gold_fund_group_totals(v_acc.id, false);
  v_diff_j := p_counted_jewelry - (v_system->>'jewelry')::integer;
  v_diff_i := p_counted_investment - (v_system->>'investment')::integer;
  v_diff_o := p_counted_other - (v_system->>'other')::integer;

  begin
    insert into public.pos_gold_fund_sessions (
      gold_account_id, fund_role, login_email, auth_session_id,
      owner_staff_id, owner_email, owner_name,
      yesterday_jewelry, yesterday_investment, yesterday_other,
      system_jewelry, system_investment, system_other,
      counted_jewelry, counted_investment, counted_other,
      diff_jewelry, diff_investment, diff_other
    ) values (
      v_acc.id, 'MAIN', v_email, v_sid,
      v_owner.id, v_owner.email, v_owner.full_name,
      (v_yesterday->>'jewelry')::integer, (v_yesterday->>'investment')::integer, (v_yesterday->>'other')::integer,
      (v_system->>'jewelry')::integer, (v_system->>'investment')::integer, (v_system->>'other')::integer,
      p_counted_jewelry, p_counted_investment, p_counted_other,
      v_diff_j, v_diff_i, v_diff_o
    )
    returning * into v_row;
  exception when unique_violation then
    select * into v_row
    from public.pos_gold_fund_sessions
    where gold_account_id = v_acc.id and status = 'ACTIVE';
    return jsonb_build_object(
      'ok', true,
      'alreadyOpen', true,
      'session', jsonb_build_object('id', v_row.id, 'ownerEmail', v_row.owner_email, 'ownerName', v_row.owner_name),
      'discrepancyCode', null
    );
  end;

  if v_diff_j <> 0 or v_diff_i <> 0 or v_diff_o <> 0 then
    v_disc := pos_private.next_doc_no('GOLD_DISC');
    insert into public.pos_gold_fund_discrepancies (
      code, session_id, gold_account_id, login_email, owner_email, owner_name, session_opened_at,
      system_jewelry, system_investment, system_other,
      counted_jewelry, counted_investment, counted_other,
      diff_jewelry, diff_investment, diff_other
    ) values (
      v_disc, v_row.id, v_acc.id, v_email, v_owner.email, v_owner.full_name, v_row.opened_at,
      v_row.system_jewelry, v_row.system_investment, v_row.system_other,
      p_counted_jewelry, p_counted_investment, p_counted_other,
      v_diff_j, v_diff_i, v_diff_o
    );
  end if;

  return jsonb_build_object(
    'session', jsonb_build_object('id', v_row.id, 'ownerEmail', v_row.owner_email, 'ownerName', v_row.owner_name),
    'discrepancyCode', v_disc
  );
end;
$$;

create or replace function public.pos_cash_fund_close_session(p_reason text default 'logout')
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare
  v_qt public.pos_employee_cash_accounts%rowtype;
  v_sid uuid := pos_private.current_auth_session_id();
  v_row public.pos_cash_fund_sessions%rowtype;
  v_reason text := lower(trim(coalesce(p_reason, 'logout')));
begin
  if public.tlkv_current_email() = '' then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  if v_reason not in ('logout', 'auto_end_of_day') then
    v_reason := 'logout';
  end if;
  select * into v_qt from pos_private.cash_fund_my_qt();
  if v_qt.id is null then
    return jsonb_build_object('ok', true, 'closed', false);
  end if;

  -- Máy phụ thoát: không đóng phiên máy mở ca.
  if v_qt.fund_role = 'MAIN' then
    update public.pos_cash_fund_sessions
    set status = 'CLOSED', closed_at = now(), close_reason = v_reason
    where qt_account_id = v_qt.id and status = 'ACTIVE'
      and (v_sid is null or auth_session_id is not distinct from v_sid)
    returning * into v_row;
  else
    update public.pos_cash_fund_sessions
    set status = 'CLOSED', closed_at = now(), close_reason = v_reason
    where qt_account_id = v_qt.id and status = 'ACTIVE'
      and (v_sid is null or auth_session_id is not distinct from v_sid)
    returning * into v_row;
  end if;

  if v_row.id is not null and v_row.fund_role = 'MAIN' then
    update public.pos_cash_fund_sessions
    set status = 'CLOSED', closed_at = now(), close_reason = 'main_closed'
    where parent_session_id = v_row.id and status = 'ACTIVE';
    perform pos_private.fund_revoke_peer_auth_sessions();
  end if;

  return jsonb_build_object('ok', true, 'closed', v_row.id is not null);
end;
$$;

create or replace function public.pos_gold_fund_close_session(p_reason text default 'logout')
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare
  v_acc public.pos_employee_gold_accounts%rowtype;
  v_sid uuid := pos_private.current_auth_session_id();
  v_reason text := coalesce(nullif(trim(p_reason), ''), 'logout');
  v_row public.pos_gold_fund_sessions%rowtype;
begin
  perform pos_private.require_pos_user();
  if v_reason not in ('logout', 'relogin', 'auth_session_ended', 'auto_end_of_day', 'main_closed') then
    v_reason := 'logout';
  end if;
  v_acc := pos_private.gold_fund_my_account();
  if v_acc.id is null then
    return jsonb_build_object('ok', true, 'closed', 0);
  end if;

  if v_acc.fund_role = 'MAIN' then
    update public.pos_gold_fund_sessions
    set status = 'CLOSED', closed_at = now(), close_reason = v_reason
    where gold_account_id = v_acc.id and status = 'ACTIVE'
      and (v_sid is null or auth_session_id is not distinct from v_sid)
    returning * into v_row;
    if v_row.id is not null then
      perform pos_private.gold_fund_reconcile();
      perform pos_private.fund_revoke_peer_auth_sessions();
    end if;
  else
    update public.pos_gold_fund_sessions
    set status = 'CLOSED', closed_at = now(), close_reason = v_reason
    where gold_account_id = v_acc.id and status = 'ACTIVE'
      and (v_sid is null or auth_session_id is not distinct from v_sid)
    returning * into v_row;
  end if;

  return jsonb_build_object('ok', true, 'closed', case when v_row.id is null then 0 else 1 end);
end;
$$;

create or replace function public.pos_cash_fund_shift_close(
  p_expected_cash_dong bigint,
  p_expected_bank_dong bigint,
  p_counted_cash_dong bigint,
  p_counted_bank_dong bigint
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare
  v_email text;
  v_qt public.pos_employee_cash_accounts%rowtype;
  v_sid uuid := pos_private.current_auth_session_id();
  v_row public.pos_cash_fund_sessions%rowtype;
  v_cash bigint;
  v_bank bigint;
  v_disc text;
begin
  v_email := pos_private.require_pos_user();
  select * into v_qt from pos_private.cash_fund_my_qt();
  if v_qt.id is null or v_qt.fund_role <> 'MAIN' then
    raise exception 'Chỉ quỹ tiền chính đóng ca.' using errcode = '42501';
  end if;
  if p_counted_cash_dong is null or p_counted_cash_dong < 0
     or p_counted_bank_dong is null or p_counted_bank_dong < 0 then
    raise exception 'Số tiền kiểm kê không hợp lệ.' using errcode = '22023';
  end if;

  perform pos_private.cash_fund_reconcile();
  select * into v_row
  from public.pos_cash_fund_sessions
  where qt_account_id = v_qt.id and status = 'ACTIVE'
    and (v_sid is null or auth_session_id is not distinct from v_sid)
  for update;
  if v_row.id is null then
    raise exception 'CASH_FUND_SESSION_REQUIRED: Chỉ máy mở ca được đóng ca. Tải lại trang.' using errcode = 'P0001';
  end if;

  select balance_dong into v_cash from public.pos_cash_accounts where id = v_qt.store_cash_account_id for update;
  select balance_dong into v_bank from public.pos_cash_accounts where id = v_qt.store_bank_account_id for update;
  if v_cash is distinct from p_expected_cash_dong or v_bank is distinct from p_expected_bank_dong then
    raise exception 'CASH_FUND_BALANCE_CHANGED: Số dư vừa thay đổi (tiền mặt % đ, ngân hàng % đ). Kiểm kê lại.',
      pos_private.fmt_dong(v_cash), pos_private.fmt_dong(v_bank)
      using errcode = 'P0001';
  end if;

  update public.pos_cash_fund_sessions
  set status = 'CLOSED', closed_at = now(), close_reason = 'shift_close', close_check = 'CHECKED',
      close_expected_cash_dong = v_cash, close_expected_bank_dong = v_bank,
      close_counted_cash_dong = p_counted_cash_dong, close_counted_bank_dong = p_counted_bank_dong,
      close_diff_cash_dong = p_counted_cash_dong - v_cash,
      close_diff_bank_dong = p_counted_bank_dong - v_bank
  where id = v_row.id
  returning * into v_row;

  update public.pos_cash_fund_sessions
  set status = 'CLOSED', closed_at = now(), close_reason = 'main_closed'
  where parent_session_id = v_row.id and status = 'ACTIVE';

  if v_row.close_diff_cash_dong <> 0 or v_row.close_diff_bank_dong <> 0 then
    v_disc := pos_private.next_doc_no('CASH_DISC');
    insert into public.pos_cash_fund_discrepancies (
      code, branch_id, session_id, qt_account_id, login_email, owner_email, owner_name, session_opened_at,
      expected_cash_dong, expected_bank_dong, counted_cash_dong, counted_bank_dong,
      diff_cash_dong, diff_bank_dong, phase
    ) values (
      v_disc, v_row.branch_id, v_row.id, v_qt.id, v_email, v_row.owner_email, v_row.owner_name, v_row.opened_at,
      v_cash, v_bank, p_counted_cash_dong, p_counted_bank_dong,
      v_row.close_diff_cash_dong, v_row.close_diff_bank_dong, 'CLOSING'
    );
  end if;

  insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
  values (
    v_email, 'CASH_FUND_SHIFT_CLOSE', 'cash_fund_session', v_row.id, 'Đóng ca quỹ tiền chính',
    jsonb_build_object('owner', v_row.owner_email,
      'expectedCash', v_cash, 'expectedBank', v_bank,
      'countedCash', p_counted_cash_dong, 'countedBank', p_counted_bank_dong,
      'discrepancyCode', v_disc)
  );

  perform pos_private.fund_revoke_peer_auth_sessions();

  return jsonb_build_object('ok', true, 'closedAt', v_row.closed_at, 'discrepancyCode', v_disc);
end;
$$;

do $$
declare
  v_def text;
begin
  select pg_get_functiondef(p.oid) into v_def
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'pos_employee_cash_request_confirm';

  v_def := replace(
    v_def,
    $old$if v_req.status = 'CONFIRMED' then
    return jsonb_build_object(
      'ok', true, 'code', v_req.code, 'alreadyConfirmed', true,
      'ledgerId', v_req.ledger_id,
      'storePaymentId', v_req.store_payment_id,
      'moneyKind', pos_private.employee_cash_money_kind_from_method(v_req.payment_method),
      'paymentMethod', v_req.payment_method
    );
  end if;
  if v_req.status = 'REJECTED' then
    raise exception 'Hóa đơn đã được Quỹ vàng hủy, không thể xác nhận thanh toán.'
      using errcode = '22023';
  end if;$old$,
    $new$if v_req.status = 'CONFIRMED' then
    insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
    values (
      v_email, 'EMP_CASH_YC_CONFIRM_CONFLICT', 'cash_request', v_req.id,
      'YC đã được xác nhận trước đó',
      jsonb_build_object('code', v_req.code, 'confirmedBy', v_req.confirmed_by_email, 'owner', v_req.fund_owner_email)
    );
    return jsonb_build_object(
      'ok', true, 'code', v_req.code, 'alreadyConfirmed', true,
      'ledgerId', v_req.ledger_id,
      'storePaymentId', v_req.store_payment_id,
      'confirmedByEmail', v_req.confirmed_by_email,
      'fundOwnerEmail', v_req.fund_owner_email,
      'moneyKind', pos_private.employee_cash_money_kind_from_method(v_req.payment_method),
      'paymentMethod', v_req.payment_method
    );
  end if;
  if v_req.status = 'REJECTED' then
    insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
    values (
      v_email, 'EMP_CASH_YC_CONFIRM_CONFLICT', 'cash_request', v_req.id,
      'YC đã bị hủy trước khi xác nhận',
      jsonb_build_object('code', v_req.code, 'rejectedBy', v_req.rejected_by_email, 'rejectReason', v_req.reject_reason)
    );
    raise exception '% đã được % hủy. Tải lại trang để lấy dữ liệu mới nhất.',
      v_req.code, coalesce(v_req.rejected_by_email, 'máy khác')
      using errcode = '22023';
  end if;$new$
  );

  if v_def is null or position('EMP_CASH_YC_CONFIRM_CONFLICT' in v_def) = 0 then
    raise exception 'Không gắn được thông báo xung đột vào pos_employee_cash_request_confirm';
  end if;
  execute v_def;
end;
$$;

do $$
declare
  v_def text;
begin
  select pg_get_functiondef(p.oid) into v_def
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'pos_employee_cash_request_reject';

  v_def := replace(
    v_def,
    $old$  if v_req.status = 'REJECTED' then
    return jsonb_build_object('ok', true, 'code', v_req.code, 'alreadyRejected', true);
  end if;
  if v_req.status <> 'PENDING' then raise exception 'EMP_CASH_YC_NOT_PENDING'; end if;$old$,
    $new$  if v_req.status = 'REJECTED' then
    insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
    values (
      v_email, 'EMP_CASH_YC_REJECT_CONFLICT', 'cash_request', v_req.id,
      'YC đã bị hủy trước đó',
      jsonb_build_object('code', v_req.code, 'rejectedBy', v_req.rejected_by_email)
    );
    raise exception '% đã được % hủy. Tải lại trang để lấy dữ liệu mới nhất.',
      v_req.code, coalesce(v_req.rejected_by_email, 'máy khác')
      using errcode = '22023';
  end if;
  if v_req.status = 'CONFIRMED' then
    insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
    values (
      v_email, 'EMP_CASH_YC_REJECT_CONFLICT', 'cash_request', v_req.id,
      'YC đã được xác nhận, không hủy được',
      jsonb_build_object('code', v_req.code, 'confirmedBy', v_req.confirmed_by_email)
    );
    raise exception '% đã được % xác nhận thanh toán. Tải lại trang để lấy dữ liệu mới nhất.',
      v_req.code, coalesce(v_req.confirmed_by_email, 'máy khác')
      using errcode = '22023';
  end if;
  if v_req.status <> 'PENDING' then raise exception 'EMP_CASH_YC_NOT_PENDING'; end if;$new$
  );

  if v_def is null or position('EMP_CASH_YC_REJECT_CONFLICT' in v_def) = 0 then
    raise exception 'Không gắn được thông báo xung đột vào pos_employee_cash_request_reject';
  end if;
  execute v_def;
end;
$$;

do $$
declare
  v_def text;
begin
  select pg_get_functiondef(p.oid) into v_def
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'pos_private' and p.proname = 'employee_sale_confirm_gold';

  if position('v_prev_actor text' in v_def) = 0 then
    v_def := replace(v_def, 'v_actor text;', E'v_actor text;\n  v_prev_actor text;');
  end if;

  v_def := replace(
    v_def,
    $old$if v_sale.fulfillment_status = 'DELIVERED' then
    select invoice_no into v_inv_no from public.pos_invoices where sale_id = p_sale_id order by issued_at desc limit 1;
    return jsonb_build_object('ok', true, 'alreadyConfirmed', true, 'saleId', p_sale_id, 'invoiceNo', v_inv_no);
  end if;$old$,
    $new$if v_sale.fulfillment_status = 'DELIVERED' then
    select invoice_no into v_inv_no from public.pos_invoices where sale_id = p_sale_id order by issued_at desc limit 1;
    select a.actor_email into v_prev_actor
    from public.pos_audit_log a
    where a.action = 'FUND_GOLD_CONFIRM' and a.entity_type = 'sale' and a.entity_id = p_sale_id
    order by a.created_at desc
    limit 1;
    insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
    values (
      v_actor, 'FUND_GOLD_CONFIRM_CONFLICT', 'sale', p_sale_id,
      'Đơn đã được xác nhận trả vàng trước đó',
      jsonb_build_object('confirmedBy', v_prev_actor, 'invoiceNo', v_inv_no)
    );
    return jsonb_build_object(
      'ok', true, 'alreadyConfirmed', true, 'saleId', p_sale_id,
      'invoiceNo', v_inv_no, 'confirmedByEmail', v_prev_actor
    );
  end if;$new$
  );

  if v_def is null or position('FUND_GOLD_CONFIRM_CONFLICT' in v_def) = 0 then
    raise exception 'Không gắn được thông báo xung đột vào employee_sale_confirm_gold';
  end if;
  execute v_def;
end;
$$;

create or replace function public.pos_gold_fund_shift_close(
  p_expected_jewelry integer,
  p_expected_investment integer,
  p_expected_other integer,
  p_counted_jewelry integer,
  p_counted_investment integer,
  p_counted_other integer
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare
  v_email text;
  v_acc public.pos_employee_gold_accounts%rowtype;
  v_sid uuid := pos_private.current_auth_session_id();
  v_row public.pos_gold_fund_sessions%rowtype;
  v_system jsonb;
  v_sj integer;
  v_si integer;
  v_so integer;
  v_disc text;
begin
  v_email := pos_private.require_pos_user();
  v_acc := pos_private.gold_fund_my_account();
  if v_acc.id is null or v_acc.fund_role <> 'MAIN' then
    raise exception 'Chỉ quỹ vàng chính đóng ca.' using errcode = '42501';
  end if;
  if p_counted_jewelry is null or p_counted_jewelry < 0
     or p_counted_investment is null or p_counted_investment < 0
     or p_counted_other is null or p_counted_other < 0 then
    raise exception 'Số lượng kiểm kê không hợp lệ.' using errcode = '22023';
  end if;

  perform pos_private.gold_fund_reconcile();
  select * into v_row
  from public.pos_gold_fund_sessions
  where gold_account_id = v_acc.id and status = 'ACTIVE'
    and (v_sid is null or auth_session_id is not distinct from v_sid)
  for update;
  if v_row.id is null then
    raise exception 'GOLD_FUND_SESSION_REQUIRED: Chỉ máy mở ca được đóng ca. Tải lại trang.' using errcode = 'P0001';
  end if;

  v_system := pos_private.gold_fund_group_totals(v_acc.id, false);
  v_sj := (v_system->>'jewelry')::integer;
  v_si := (v_system->>'investment')::integer;
  v_so := (v_system->>'other')::integer;
  if v_sj is distinct from p_expected_jewelry or v_si is distinct from p_expected_investment
     or v_so is distinct from p_expected_other then
    raise exception 'GOLD_FUND_STOCK_CHANGED: Tồn vừa thay đổi (trang sức %, tích trữ %, loại khác %). Kiểm kê lại.',
      v_sj, v_si, v_so using errcode = 'P0001';
  end if;

  update public.pos_gold_fund_sessions
  set status = 'CLOSED', closed_at = now(), close_reason = 'shift_close', close_check = 'CHECKED',
      close_system_jewelry = v_sj, close_system_investment = v_si, close_system_other = v_so,
      close_counted_jewelry = p_counted_jewelry, close_counted_investment = p_counted_investment,
      close_counted_other = p_counted_other,
      close_diff_jewelry = p_counted_jewelry - v_sj,
      close_diff_investment = p_counted_investment - v_si,
      close_diff_other = p_counted_other - v_so
  where id = v_row.id
  returning * into v_row;

  update public.pos_gold_fund_sessions
  set status = 'CLOSED', closed_at = now(), close_reason = 'main_closed'
  where parent_session_id = v_row.id and status = 'ACTIVE';

  if v_row.close_diff_jewelry <> 0 or v_row.close_diff_investment <> 0 or v_row.close_diff_other <> 0 then
    v_disc := pos_private.next_doc_no('GOLD_DISC');
    insert into public.pos_gold_fund_discrepancies (
      code, branch_id, session_id, gold_account_id, login_email, owner_email, owner_name, session_opened_at,
      system_jewelry, system_investment, system_other,
      counted_jewelry, counted_investment, counted_other,
      diff_jewelry, diff_investment, diff_other, phase
    ) values (
      v_disc, v_row.branch_id, v_row.id, v_acc.id, v_email, v_row.owner_email, v_row.owner_name, v_row.opened_at,
      v_sj, v_si, v_so,
      p_counted_jewelry, p_counted_investment, p_counted_other,
      v_row.close_diff_jewelry, v_row.close_diff_investment, v_row.close_diff_other, 'CLOSING'
    );
  end if;

  insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
  values (
    v_email, 'GOLD_FUND_SHIFT_CLOSE', 'gold_fund_session', v_row.id, 'Đóng ca quỹ vàng chính',
    jsonb_build_object('owner', v_row.owner_email,
      'system', jsonb_build_object('jewelry', v_sj, 'investment', v_si, 'other', v_so),
      'counted', jsonb_build_object('jewelry', p_counted_jewelry, 'investment', p_counted_investment, 'other', p_counted_other),
      'discrepancyCode', v_disc)
  );

  perform pos_private.fund_revoke_peer_auth_sessions();

  return jsonb_build_object('ok', true, 'closedAt', v_row.closed_at, 'discrepancyCode', v_disc);
end;
$$;

