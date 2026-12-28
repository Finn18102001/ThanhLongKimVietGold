-- P22 Giai đoạn 2 — Lô 3d: quỹ tiền / ca làm / yêu cầu quỹ theo cơ sở.
-- Sổ: docs/pos-big-update/P22-00-MULTI-BRANCH.md §9.3 bước 2; Q4, Q16, MB-3, MB-16.
-- Không đổi chữ ký RPC public. Không bật multi_branch_ready().
-- Không tạo bảng mới → không cần GRANT Data API (§32.1).
-- Unique quỹ ADMIN_POOL / MAIN đổi sang theo cơ sở để cơ sở phụ có quỹ riêng (Q4).
-- Mã quỹ vẫn unique toàn hệ thống tới lô 4 (Q9).
-- Backup: tlkv_backup_20261110._p22h_function_defs, _p22h_indexes.
-- Rollback: execute lại def từ _p22h_function_defs; tạo lại index từ _p22h_indexes.

do $$
declare
  r record;
  v_cnt bigint;
begin
  for r in
    select c.table_name
    from information_schema.columns c
    join information_schema.tables t
      on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.column_name = 'branch_id' and c.table_name <> 'pos_staff'
  loop
    execute format('select count(*) from public.%I where branch_id <> pos_private.main_branch_id()', r.table_name)
      into v_cnt;
    if v_cnt <> 0 then
      raise exception 'P22 lô 3d: % có % dòng ngoài Cơ sở chính — dừng', r.table_name, v_cnt;
    end if;
  end loop;

  select count(*) into v_cnt
  from public.pos_staff
  where branch_id <> pos_private.main_branch_id() and is_active;
  if v_cnt <> 0 then
    raise exception 'P22 lô 3d: % nhân viên cơ sở phụ đang hoạt động — dừng', v_cnt;
  end if;

  if pos_private.multi_branch_ready() then
    raise exception 'P22 lô 3d: multi_branch_ready() đã bật — dừng';
  end if;
end $$;

create table if not exists tlkv_backup_20261110._p22h_function_defs (
  fn text primary key,
  def text not null,
  captured_at timestamptz not null default now()
);
alter table tlkv_backup_20261110._p22h_function_defs enable row level security;
revoke all on table tlkv_backup_20261110._p22h_function_defs from public, anon, authenticated;

create table if not exists tlkv_backup_20261110._p22h_indexes (
  indexname text primary key,
  indexdef text not null,
  captured_at timestamptz not null default now()
);
alter table tlkv_backup_20261110._p22h_indexes enable row level security;
revoke all on table tlkv_backup_20261110._p22h_indexes from public, anon, authenticated;

insert into tlkv_backup_20261110._p22h_indexes (indexname, indexdef)
select i.indexname, i.indexdef
from pg_indexes i
where i.schemaname = 'public'
  and i.indexname in (
    'pos_employee_cash_accounts_admin_pool_uidx',
    'pos_employee_cash_accounts_one_main'
  )
on conflict (indexname) do nothing;

insert into tlkv_backup_20261110._p22h_function_defs (fn, def)
select x.fn, pg_get_functiondef(x.fn::regprocedure)
from (values
  ('pos_private.cash_account_for_method(text)'),
  ('pos_private.cash_fund_active_main_session()'),
  ('pos_private.cash_fund_resolve_qt(uuid)'),
  ('pos_private.cash_post(uuid,text,text,bigint,text,text,timestamptz,text,uuid,text,text,uuid,uuid)'),
  ('pos_private.cash_post_allow_negative(uuid,text,text,bigint,text,text,timestamptz,text,uuid,text,text,uuid)'),
  ('pos_private.employee_cash_admin_pool_id()'),
  ('pos_private.employee_cash_my_staff_account_id()'),
  ('pos_private.employee_cash_post(uuid,text,text,bigint,text,text,timestamptz,text,text,uuid,text,text,uuid,uuid,text)'),
  ('pos_private.employee_cash_post_allow_negative(uuid,text,text,bigint,text,text,timestamptz,text,text,uuid,text,text,uuid,uuid,text)'),
  ('public.pos_admin_list_cash_vouchers(date,date,text,text,text,text,text,text,text,integer,integer)'),
  ('public.pos_buy_fund_request_status(uuid)'),
  ('public.pos_buy_issue_fund_request(uuid)'),
  ('public.pos_cash_fund_accounts()'),
  ('public.pos_cash_fund_discrepancy_list(text,date,date,text,integer,integer)'),
  ('public.pos_cash_fund_discrepancy_resolve(uuid,text,text)'),
  ('public.pos_cash_fund_session_list(uuid,date,date,integer,integer)'),
  ('public.pos_cash_fund_transfer_cancel(uuid,text)'),
  ('public.pos_cash_fund_transfer_confirm(uuid)'),
  ('public.pos_cash_fund_transfer_list(text,integer,integer)'),
  ('public.pos_employee_cash_list_accounts()'),
  ('public.pos_employee_cash_request_confirm(uuid,text,bigint,text)'),
  ('public.pos_employee_cash_request_create_from_buy(uuid,bigint,text)'),
  ('public.pos_employee_cash_request_get(uuid)'),
  ('public.pos_employee_cash_request_get_by_source(text,uuid,text)'),
  ('public.pos_employee_cash_request_list(text,integer,integer)'),
  ('public.pos_employee_cash_request_reject(uuid,text)'),
  ('public.pos_employee_cash_set_active(uuid,boolean)'),
  ('public.pos_employee_cash_transfer_cancel(uuid,text)'),
  ('public.pos_employee_cash_transfer_list(text,integer,integer)'),
  ('public.pos_employee_fund_adj_list(text,text,integer,integer)'),
  ('public.pos_employee_fund_adj_reject(uuid,text)'),
  ('public.pos_employee_fund_mark_awaiting_payment(text,uuid)'),
  ('public.pos_list_work_shift_staff()'),
  ('public.pos_list_work_shifts(date,date,text,text,text,integer,integer)'),
  ('public.pos_sale_cash_fund_confirmed(uuid)'),
  ('public.pos_work_shift_overview(date)')
) as x(fn)
on conflict (fn) do nothing;

drop index if exists public.pos_employee_cash_accounts_admin_pool_uidx;
create unique index pos_employee_cash_accounts_admin_pool_uidx
  on public.pos_employee_cash_accounts (branch_id)
  where (kind = 'ADMIN_POOL');

drop index if exists public.pos_employee_cash_accounts_one_main;
create unique index pos_employee_cash_accounts_one_main
  on public.pos_employee_cash_accounts (branch_id)
  where ((fund_role = 'MAIN') and is_active);

create or replace function pos_private.cash_account_for_method(p_method text)
returns uuid
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_type text;
begin
  v_type := case
    when upper(coalesce(p_method, 'CASH')) = 'CASH' then 'CASH'
    else 'BANK'
  end;

  select a.id into v_id
  from public.pos_cash_accounts a
  where a.account_type = v_type
    and a.is_active
    and a.branch_id = pos_private.require_current_branch_id()
  order by a.sort_order
  limit 1;

  if v_id is null then
    raise exception 'CASHFLOW_ACCOUNT_MISSING';
  end if;
  return v_id;
end;
$$;

create or replace function pos_private.employee_cash_admin_pool_id()
returns uuid
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_id uuid;
  v_branch uuid;
begin
  v_branch := pos_private.require_current_branch_id();
  select id into v_id
  from public.pos_employee_cash_accounts
  where kind = 'ADMIN_POOL'
    and branch_id = v_branch
  limit 1;

  if v_id is null then
    if v_branch <> pos_private.main_branch_id() then
      raise exception 'Chưa có quỹ tiền Admin của cơ sở này' using errcode = 'P0001';
    end if;
    insert into public.pos_employee_cash_accounts (code, name, kind, staff_id, created_by, branch_id)
    values ('QT-ADMIN', 'Quỹ tiền Admin', 'ADMIN_POOL', null, 'system:seed', v_branch)
    returning id into v_id;
  end if;

  return v_id;
end;
$$;

create or replace function pos_private.employee_cash_my_staff_account_id()
returns uuid
language plpgsql
stable
security definer
set search_path = public
set row_security = off
as $$
declare
  v_email text := public.tlkv_current_email();
  v_staff_id uuid;
  v_id uuid;
begin
  select s.id into v_staff_id
  from public.pos_staff s
  where lower(s.email) = lower(v_email) and s.is_active
  limit 1;
  if v_staff_id is null then
    return null;
  end if;
  select a.id into v_id
  from public.pos_employee_cash_accounts a
  where a.kind = 'STAFF'
    and a.staff_id = v_staff_id
    and a.is_active
    and a.branch_id = pos_private.require_current_branch_id()
  limit 1;
  return v_id;
end;
$$;

create or replace function pos_private.cash_fund_active_main_session()
returns pos_cash_fund_sessions
language sql
stable
security definer
set search_path = public
set row_security = off
as $$
  select s.*
  from public.pos_cash_fund_sessions s
  join public.pos_employee_cash_accounts a on a.id = s.qt_account_id
  where a.fund_role = 'MAIN'
    and a.is_active
    and s.status = 'ACTIVE'
    and a.branch_id = pos_private.require_current_branch_id()
    and s.branch_id = pos_private.require_current_branch_id()
  order by s.opened_at desc
  limit 1
$$;

create or replace function pos_private.cash_fund_resolve_qt(p_qt_account_id uuid)
returns pos_employee_cash_accounts
language plpgsql
stable
security definer
set search_path = public
set row_security = off
as $$
declare
  v_me public.pos_employee_cash_accounts%rowtype;
  v_row public.pos_employee_cash_accounts%rowtype;
  v_branch uuid;
begin
  v_branch := pos_private.require_current_branch_id();
  select * into v_me from pos_private.cash_fund_my_qt();
  if v_me.id is not null then
    return v_me;
  end if;
  if not public.tlkv_can_admin_read() then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  if p_qt_account_id is null then
    select * into v_row
    from public.pos_employee_cash_accounts
    where fund_role = 'MAIN' and is_active and branch_id = v_branch;
  else
    select * into v_row
    from public.pos_employee_cash_accounts
    where id = p_qt_account_id and fund_role is not null and branch_id = v_branch;
  end if;
  if v_row.id is null then
    raise exception 'Không tìm thấy quỹ tiền.' using errcode = '22023';
  end if;
  return v_row;
end;
$$;

do $do$
declare
  r record;
  v_def text;
  v_new text;
  v_fn text := '';
  v_cnt int;
  v_pat text;
begin
  for r in
    select * from (values
      ($r$pos_private.cash_post(uuid,text,text,bigint,text,text,timestamptz,text,uuid,text,text,uuid,uuid)$r$,
       $r$if v_bal is null then
    raise exception 'CASHFLOW_ACCOUNT_NOT_FOUND';
  end if;$r$,
       $r$if v_bal is null then
    raise exception 'CASHFLOW_ACCOUNT_NOT_FOUND';
  end if;
  perform pos_private.assert_doc_branch((select a.branch_id from public.pos_cash_accounts a where a.id = p_account_id));$r$, 1),
      ($r$pos_private.cash_post(uuid,text,text,bigint,text,text,timestamptz,text,uuid,text,text,uuid,uuid)$r$,
       $r$fund_session_id, fund_owner_email
  ) values (
    p_account_id, p_txn_type, p_direction, p_amount_dong,
    v_bal, v_after, trim(p_content),
    p_reference_type, p_reference_id, p_reference_code,
    p_source_table, p_source_row_id, p_transfer_group_id,
    coalesce(nullif(trim(p_actor_email), ''), 'system'),
    coalesce(p_occurred_at, now()),
    nullif(current_setting('tlkv.fund_session_id', true), '')::uuid,
    nullif(current_setting('tlkv.fund_owner_email', true), '')
  )$r$,
       $r$fund_session_id, fund_owner_email, branch_id
  ) values (
    p_account_id, p_txn_type, p_direction, p_amount_dong,
    v_bal, v_after, trim(p_content),
    p_reference_type, p_reference_id, p_reference_code,
    p_source_table, p_source_row_id, p_transfer_group_id,
    coalesce(nullif(trim(p_actor_email), ''), 'system'),
    coalesce(p_occurred_at, now()),
    nullif(current_setting('tlkv.fund_session_id', true), '')::uuid,
    nullif(current_setting('tlkv.fund_owner_email', true), ''),
    (select a.branch_id from public.pos_cash_accounts a where a.id = p_account_id)
  )$r$, 1),
      ($r$pos_private.cash_post_allow_negative(uuid,text,text,bigint,text,text,timestamptz,text,uuid,text,text,uuid)$r$,
       $r$if v_bal is null then
    raise exception 'CASHFLOW_ACCOUNT_NOT_FOUND';
  end if;$r$,
       $r$if v_bal is null then
    raise exception 'CASHFLOW_ACCOUNT_NOT_FOUND';
  end if;
  perform pos_private.assert_doc_branch((select a.branch_id from public.pos_cash_accounts a where a.id = p_account_id));$r$, 1),
      ($r$pos_private.employee_cash_post(uuid,text,text,bigint,text,text,timestamptz,text,text,uuid,text,text,uuid,uuid,text)$r$,
       $r$if v_total is null then raise exception 'EMP_CASH_ACCOUNT_NOT_FOUND'; end if;$r$,
       $r$if v_total is null then raise exception 'EMP_CASH_ACCOUNT_NOT_FOUND'; end if;
  perform pos_private.assert_doc_branch((select a.branch_id from public.pos_employee_cash_accounts a where a.id = p_account_id));$r$, 1),
      ($r$pos_private.employee_cash_post_allow_negative(uuid,text,text,bigint,text,text,timestamptz,text,text,uuid,text,text,uuid,uuid,text)$r$,
       $r$if v_total is null then raise exception 'EMP_CASH_ACCOUNT_NOT_FOUND'; end if;$r$,
       $r$if v_total is null then raise exception 'EMP_CASH_ACCOUNT_NOT_FOUND'; end if;
  perform pos_private.assert_doc_branch((select a.branch_id from public.pos_employee_cash_accounts a where a.id = p_account_id));$r$, 1),
      ($r$public.pos_buy_issue_fund_request(uuid)$r$,
       $r$select * into v_buy from public.pos_buys where id = p_buy_id for update;
  if not found then raise exception 'Phiếu mua không tồn tại' using errcode = 'P0001'; end if;$r$,
       $r$select * into v_buy from public.pos_buys where id = p_buy_id for update;
  if not found then raise exception 'Phiếu mua không tồn tại' using errcode = 'P0001'; end if;
  perform pos_private.assert_doc_branch(v_buy.branch_id);$r$, 1),
      ($r$public.pos_buy_fund_request_status(uuid)$r$,
       $r$select * into v_buy from public.pos_buys where id = p_buy_id;
  if not found then raise exception 'Phiếu mua không tồn tại' using errcode = 'P0001'; end if;$r$,
       $r$select * into v_buy from public.pos_buys where id = p_buy_id;
  if not found then raise exception 'Phiếu mua không tồn tại' using errcode = 'P0001'; end if;
  perform pos_private.assert_doc_readable(v_buy.branch_id);$r$, 1),
      ($r$public.pos_employee_cash_request_create_from_buy(uuid,bigint,text)$r$,
       $r$where b.id = p_buy_id;
  if v_buy.id is null then
    raise exception 'EMP_CASH_YC_BUY_NOT_FOUND';
  end if;$r$,
       $r$where b.id = p_buy_id;
  if v_buy.id is null then
    raise exception 'EMP_CASH_YC_BUY_NOT_FOUND';
  end if;
  perform pos_private.assert_doc_branch((select b.branch_id from public.pos_buys b where b.id = p_buy_id));$r$, 1),
      ($r$public.pos_employee_cash_request_confirm(uuid,text,bigint,text)$r$,
       $r$select * into v_req from public.pos_employee_cash_requests where id = p_request_id for update;
  if not found then raise exception 'EMP_CASH_YC_NOT_FOUND'; end if;$r$,
       $r$select * into v_req from public.pos_employee_cash_requests where id = p_request_id for update;
  if not found then raise exception 'EMP_CASH_YC_NOT_FOUND'; end if;
  perform pos_private.assert_doc_branch(v_req.branch_id);$r$, 1),
      ($r$public.pos_employee_cash_request_reject(uuid,text)$r$,
       $r$select * into v_req from public.pos_employee_cash_requests where id = p_request_id;$r$,
       $r$select * into v_req from public.pos_employee_cash_requests where id = p_request_id;
  if found then perform pos_private.assert_doc_branch(v_req.branch_id); end if;$r$, 1),
      ($r$public.pos_employee_cash_request_get(uuid)$r$,
       $r$perform pos_private.require_pos_user();$r$,
       $r$perform pos_private.require_pos_user();
  perform pos_private.assert_doc_readable((select r.branch_id from public.pos_employee_cash_requests r where r.id = p_request_id));$r$, 1),
      ($r$public.pos_employee_cash_request_get_by_source(text,uuid,text)$r$,
       $r$where r.source_type = v_type
    and r.source_id = p_source_id
    and (v_kind is null or r.kind = v_kind)$r$,
       $r$where r.branch_id = (select pos_private.require_current_branch_id())
    and r.source_type = v_type
    and r.source_id = p_source_id
    and (v_kind is null or r.kind = v_kind)$r$, 1),
      ($r$public.pos_employee_cash_request_list(text,integer,integer)$r$,
       $r$where (v_status is null or r.status = v_status)$r$,
       $r$where r.branch_id = (select pos_private.require_current_branch_id())
    and (v_status is null or r.status = v_status)$r$, 2),
      ($r$public.pos_admin_list_cash_vouchers(date,date,text,text,text,text,text,text,text,integer,integer)$r$,
       $r$where (p_from is null$r$,
       $r$where r.branch_id = (select pos_private.require_current_branch_id())
    and (p_from is null$r$, 2),
      ($r$public.pos_employee_cash_list_accounts()$r$,
       $r$where a.is_active and (v_is_admin or (a.kind = 'STAFF' and a.staff_id = v_staff_id))$r$,
       $r$where a.branch_id = (select pos_private.require_current_branch_id())
      and a.is_active and (v_is_admin or (a.kind = 'STAFF' and a.staff_id = v_staff_id))$r$, 1),
      ($r$public.pos_employee_cash_transfer_list(text,integer,integer)$r$,
       $r$where (v_status is null or t.status = v_status)$r$,
       $r$where t.branch_id = (select pos_private.require_current_branch_id())
    and (v_status is null or t.status = v_status)$r$, 2),
      ($r$public.pos_cash_fund_transfer_list(text,integer,integer)$r$,
       $r$where fa.fund_role is not null and ta.fund_role is not null$r$,
       $r$where t.branch_id = (select pos_private.require_current_branch_id())
    and fa.fund_role is not null and ta.fund_role is not null$r$, 2),
      ($r$public.pos_cash_fund_session_list(uuid,date,date,integer,integer)$r$,
       $r$where (v_all or s.qt_account_id = v_qt.id)$r$,
       $r$where s.branch_id = (select pos_private.require_current_branch_id())
    and (v_all or s.qt_account_id = v_qt.id)$r$, 2),
      ($r$public.pos_cash_fund_accounts()$r$,
       $r$where a.fund_role is not null$r$,
       $r$where a.branch_id = (select pos_private.require_current_branch_id())
    and a.fund_role is not null$r$, 1),
      ($r$public.pos_cash_fund_discrepancy_list(text,date,date,text,integer,integer)$r$,
       $r$where d.status = v_status$r$,
       $r$where d.branch_id = (select pos_private.require_current_branch_id())
    and d.status = v_status$r$, 2),
      ($r$public.pos_cash_fund_discrepancy_resolve(uuid,text,text)$r$,
       $r$select * into v_row from public.pos_cash_fund_discrepancies where id = p_id for update;$r$,
       $r$select * into v_row from public.pos_cash_fund_discrepancies where id = p_id for update;
  if found then perform pos_private.assert_doc_branch(v_row.branch_id); end if;$r$, 1),
      ($r$public.pos_cash_fund_transfer_confirm(uuid)$r$,
       $r$select * into v_tr from public.pos_employee_cash_transfers where id = p_transfer_id for update;$r$,
       $r$select * into v_tr from public.pos_employee_cash_transfers where id = p_transfer_id for update;
  if found then perform pos_private.assert_doc_branch(v_tr.branch_id); end if;$r$, 1),
      ($r$public.pos_cash_fund_transfer_cancel(uuid,text)$r$,
       $r$select * into v_tr from public.pos_employee_cash_transfers where id = p_transfer_id for update;$r$,
       $r$select * into v_tr from public.pos_employee_cash_transfers where id = p_transfer_id for update;
  if found then perform pos_private.assert_doc_branch(v_tr.branch_id); end if;$r$, 1),
      ($r$public.pos_employee_cash_transfer_cancel(uuid,text)$r$,
       $r$select * into v_tr
  from public.pos_employee_cash_transfers
  where id = p_transfer_id
  for update;$r$,
       $r$select * into v_tr
  from public.pos_employee_cash_transfers
  where id = p_transfer_id
  for update;
  if found then perform pos_private.assert_doc_branch(v_tr.branch_id); end if;$r$, 1),
      ($r$public.pos_employee_cash_set_active(uuid,boolean)$r$,
       $r$where id = p_account_id
  for update;$r$,
       $r$where id = p_account_id
  for update;
  if found then perform pos_private.assert_doc_branch((select a.branch_id from public.pos_employee_cash_accounts a where a.id = p_account_id)); end if;$r$, 1),
      ($r$public.pos_employee_fund_adj_list(text,text,integer,integer)$r$,
       $r$where (v_fund is null or r.fund_kind = v_fund)$r$,
       $r$where r.branch_id = (select pos_private.require_current_branch_id())
    and (v_fund is null or r.fund_kind = v_fund)$r$, 2),
      ($r$public.pos_employee_fund_adj_reject(uuid,text)$r$,
       $r$select * into v_req from public.pos_employee_fund_adj_requests where id = p_request_id for update;$r$,
       $r$select * into v_req from public.pos_employee_fund_adj_requests where id = p_request_id for update;
  if found then perform pos_private.assert_doc_branch(v_req.branch_id); end if;$r$, 1),
      ($r$public.pos_sale_cash_fund_confirmed(uuid)$r$,
       $r$where r.source_type = 'sale'
      and r.source_id = p_sale_id$r$,
       $r$where r.source_type = 'sale'
      and r.source_id = p_sale_id
      and r.branch_id = (select pos_private.require_current_branch_id())$r$, 1),
      ($r$public.pos_employee_fund_mark_awaiting_payment(text,uuid)$r$,
       $r$v_actor := pos_private.require_pos_user();$r$,
       $r$v_actor := pos_private.require_pos_user();
  if p_source_type = 'sale' then
    perform pos_private.assert_doc_branch((select s.branch_id from public.pos_sales s where s.id = p_source_id));
  elsif p_source_type = 'buy' then
    perform pos_private.assert_doc_branch((select b.branch_id from public.pos_buys b where b.id = p_source_id));
  end if;$r$, 1),
      ($r$public.pos_list_work_shifts(date,date,text,text,text,integer,integer)$r$,
       $r$where s.work_date between v_from and v_to$r$,
       $r$where s.branch_id = (select pos_private.require_current_branch_id())
    and s.work_date between v_from and v_to$r$, 2),
      ($r$public.pos_list_work_shift_staff()$r$,
       $r$from public.pos_work_shifts s
        order by lower(s.employee_email), s.opened_at desc$r$,
       $r$from public.pos_work_shifts s
        where s.branch_id = (select pos_private.require_current_branch_id())
        order by lower(s.employee_email), s.opened_at desc$r$, 1),
      ($r$public.pos_work_shift_overview(date)$r$,
       $r$work_date = v_day$r$,
       $r$work_date = v_day and branch_id = (select pos_private.require_current_branch_id())$r$, 4)
    ) as t(fn, old_text, new_text, expected)
    order by fn
  loop
    if r.fn <> v_fn then
      if v_fn <> '' then
        execute v_new;
      end if;
      v_fn := r.fn;
      v_def := pg_get_functiondef(r.fn::regprocedure);
      v_new := v_def;
    end if;

    v_pat := regexp_replace(regexp_replace(r.old_text, '([.^$*+?()\[\]{}|\\])', '\\\1', 'g'), '\s+', '\\s+', 'g');
    v_cnt := regexp_count(v_new, v_pat);
    if v_cnt <> r.expected then
      raise exception 'P22 lô 3d: % — đoạn cần sửa khớp % lần (cần %): %', r.fn, v_cnt, r.expected, left(r.old_text, 80);
    end if;
    v_new := regexp_replace(v_new, v_pat, replace(r.new_text, '\', '\\'), 'g');
  end loop;

  if v_fn <> '' then
    execute v_new;
  end if;
end $do$;

do $$
declare
  v_left text;
begin
  if pg_get_functiondef('pos_private.cash_account_for_method(text)'::regprocedure) !~ 'require_current_branch_id' then
    raise exception 'P22 lô 3d: cash_account_for_method chưa lọc cơ sở';
  end if;
  if pg_get_functiondef('pos_private.employee_cash_admin_pool_id()'::regprocedure) !~ 'branch_id = v_branch' then
    raise exception 'P22 lô 3d: employee_cash_admin_pool_id chưa lọc cơ sở';
  end if;
  select string_agg(fn, ', ') into v_left
  from tlkv_backup_20261110._p22h_function_defs
  where fn not in (
      'pos_private.cash_account_for_method(text)',
      'pos_private.cash_fund_active_main_session()',
      'pos_private.cash_fund_resolve_qt(uuid)',
      'pos_private.employee_cash_admin_pool_id()',
      'pos_private.employee_cash_my_staff_account_id()'
    )
    and pg_get_functiondef(fn::regprocedure) !~ '(assert_doc_branch|assert_doc_readable|require_current_branch_id)';
  if v_left is not null then
    raise exception 'P22 lô 3d: hậu kiểm thiếu kiểm tra cơ sở: %', v_left;
  end if;
end $$;
