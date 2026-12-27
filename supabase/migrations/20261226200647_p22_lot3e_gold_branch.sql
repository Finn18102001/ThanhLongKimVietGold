-- P22 Giai đoạn 2 — Lô 3e: quỹ vàng NV theo cơ sở.
-- Sổ: docs/pos-big-update/P22-00-MULTI-BRANCH.md §9.3 bước 3; Q4, MB-3, MB-16.
-- Không đổi chữ ký RPC public. Không bật multi_branch_ready().
-- Không tạo bảng mới → không cần GRANT Data API (§32.1).
-- Unique quỹ vàng ADMIN_POOL / MAIN đổi sang theo cơ sở. Mã quỹ vẫn unique toàn hệ thống tới lô 4.
-- Backup: tlkv_backup_20261110._p22i_function_defs, _p22i_indexes.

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
      raise exception 'P22 lô 3e: % có % dòng ngoài Cơ sở chính — dừng', r.table_name, v_cnt;
    end if;
  end loop;

  select count(*) into v_cnt
  from public.pos_staff
  where branch_id <> pos_private.main_branch_id() and is_active;
  if v_cnt <> 0 then
    raise exception 'P22 lô 3e: % nhân viên cơ sở phụ đang hoạt động — dừng', v_cnt;
  end if;

  if pos_private.multi_branch_ready() then
    raise exception 'P22 lô 3e: multi_branch_ready() đã bật — dừng';
  end if;
end $$;

create table if not exists tlkv_backup_20261110._p22i_function_defs (
  fn text primary key,
  def text not null,
  captured_at timestamptz not null default now()
);
alter table tlkv_backup_20261110._p22i_function_defs enable row level security;
revoke all on table tlkv_backup_20261110._p22i_function_defs from public, anon, authenticated;

create table if not exists tlkv_backup_20261110._p22i_indexes (
  indexname text primary key,
  indexdef text not null,
  captured_at timestamptz not null default now()
);
alter table tlkv_backup_20261110._p22i_indexes enable row level security;
revoke all on table tlkv_backup_20261110._p22i_indexes from public, anon, authenticated;

insert into tlkv_backup_20261110._p22i_indexes (indexname, indexdef)
select i.indexname, i.indexdef
from pg_indexes i
where i.schemaname = 'public'
  and i.indexname in (
    'pos_employee_gold_accounts_admin_pool_uidx',
    'pos_employee_gold_accounts_one_main'
  )
on conflict (indexname) do nothing;

insert into tlkv_backup_20261110._p22i_function_defs (fn, def)
select x.fn, pg_get_functiondef(x.fn::regprocedure)
from (values
  ('pos_private.employee_gold_admin_pool_id()'),
  ('pos_private.employee_gold_owns_account(uuid)'),
  ('pos_private.employee_gold_post(uuid,uuid,text,text,integer,text,text,timestamptz,text,text,uuid,text,text,uuid,uuid)'),
  ('pos_private.gold_fund_active_main_session()'),
  ('pos_private.gold_fund_my_account()'),
  ('public.pos_employee_gold_admin_allocate(text,uuid,uuid,text,integer,text,text)'),
  ('public.pos_employee_gold_list_accounts()'),
  ('public.pos_employee_gold_list_ledger(uuid,integer,integer)'),
  ('public.pos_employee_gold_submit_count(uuid,text,jsonb)'),
  ('public.pos_employee_gold_transfer(uuid,uuid,uuid,integer,text)'),
  ('public.pos_gold_fund_list_discrepancies(text,integer,integer)'),
  ('public.pos_gold_fund_list_transfers(text)'),
  ('public.pos_gold_fund_peer_accounts()'),
  ('public.pos_gold_fund_resolve_discrepancy(uuid,text,text)'),
  ('public.pos_gold_fund_transfer_cancel(uuid)'),
  ('public.pos_gold_fund_transfer_confirm(uuid)')
) as x(fn)
on conflict (fn) do nothing;

drop index if exists public.pos_employee_gold_accounts_admin_pool_uidx;
create unique index pos_employee_gold_accounts_admin_pool_uidx
  on public.pos_employee_gold_accounts (branch_id)
  where (kind = 'ADMIN_POOL');

drop index if exists public.pos_employee_gold_accounts_one_main;
create unique index pos_employee_gold_accounts_one_main
  on public.pos_employee_gold_accounts (branch_id)
  where ((fund_role = 'MAIN') and is_active);

create or replace function pos_private.employee_gold_admin_pool_id()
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
  from public.pos_employee_gold_accounts
  where kind = 'ADMIN_POOL' and branch_id = v_branch
  limit 1;
  if v_id is null then
    if v_branch <> pos_private.main_branch_id() then
      raise exception 'Chưa có quỹ vàng Admin của cơ sở này' using errcode = 'P0001';
    end if;
    insert into public.pos_employee_gold_accounts (code, name, kind, staff_id, created_by, branch_id)
    values ('QV-ADMIN', 'Quỹ vàng Admin', 'ADMIN_POOL', null, 'system:seed', v_branch)
    returning id into v_id;
  end if;
  return v_id;
end;
$$;

create or replace function pos_private.employee_gold_owns_account(p_account_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = public
set row_security = off
as $$
declare
  v_email text := public.tlkv_current_email();
  v_staff_id uuid;
  v_branch uuid;
begin
  v_branch := pos_private.require_current_branch_id();
  if public.tlkv_is_admin() then
    return exists (
      select 1 from public.pos_employee_gold_accounts a
      where a.id = p_account_id and a.branch_id = v_branch
    );
  end if;
  select s.id into v_staff_id from public.pos_staff s
  where lower(s.email) = lower(v_email) and s.is_active limit 1;
  if v_staff_id is null or p_account_id is null then
    return false;
  end if;
  return exists (
    select 1 from public.pos_employee_gold_accounts a
    where a.id = p_account_id and a.kind = 'STAFF' and a.staff_id = v_staff_id
      and a.is_active and a.branch_id = v_branch
  );
end;
$$;

create or replace function pos_private.gold_fund_my_account()
returns pos_employee_gold_accounts
language plpgsql
stable
security definer
set search_path = public
set row_security = off
as $$
declare
  v_email text := public.tlkv_current_email();
  v_row public.pos_employee_gold_accounts%rowtype;
begin
  select a.* into v_row
  from public.pos_employee_gold_accounts a
  join public.pos_staff s on s.id = a.staff_id
  where a.kind = 'STAFF'
    and a.is_active
    and a.fund_role is not null
    and a.branch_id = pos_private.require_current_branch_id()
    and lower(s.email) = lower(v_email)
  limit 1;
  return v_row;
end;
$$;

create or replace function pos_private.gold_fund_active_main_session()
returns pos_gold_fund_sessions
language plpgsql
stable
security definer
set search_path = public
set row_security = off
as $$
declare
  v_row public.pos_gold_fund_sessions%rowtype;
  v_branch uuid;
begin
  v_branch := pos_private.require_current_branch_id();
  select s.* into v_row
  from public.pos_gold_fund_sessions s
  join public.pos_employee_gold_accounts a on a.id = s.gold_account_id
  where a.fund_role = 'MAIN' and a.is_active and s.status = 'ACTIVE'
    and a.branch_id = v_branch
    and s.branch_id = v_branch
  order by s.opened_at desc
  limit 1;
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
      ($r$pos_private.employee_gold_post(uuid,uuid,text,text,integer,text,text,timestamptz,text,text,uuid,text,text,uuid,uuid)$r$,
       $r$raise exception 'EMP_GOLD_ACCOUNT_NOT_FOUND';
  end if;$r$,
       $r$raise exception 'EMP_GOLD_ACCOUNT_NOT_FOUND';
  end if;
  perform pos_private.assert_doc_branch((select a.branch_id from public.pos_employee_gold_accounts a where a.id = p_account_id));$r$, 1),
      ($r$public.pos_employee_gold_list_accounts()$r$,
       $r$where a.is_active
      and (v_is_admin or (a.kind = 'STAFF' and a.staff_id = v_staff_id))$r$,
       $r$where a.branch_id = (select pos_private.require_current_branch_id())
      and a.is_active
      and (v_is_admin or (a.kind = 'STAFF' and a.staff_id = v_staff_id))$r$, 1),
      ($r$public.pos_employee_gold_list_ledger(uuid,integer,integer)$r$,
       $r$where (p_account_id is null or l.account_id = p_account_id)$r$,
       $r$where a.branch_id = (select pos_private.require_current_branch_id())
    and (p_account_id is null or l.account_id = p_account_id)$r$, 2),
      ($r$public.pos_employee_gold_submit_count(uuid,text,jsonb)$r$,
       $r$if not pos_private.employee_gold_owns_account(p_account_id) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;$r$,
       $r$if not pos_private.employee_gold_owns_account(p_account_id) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  perform pos_private.assert_doc_branch((select a.branch_id from public.pos_employee_gold_accounts a where a.id = p_account_id));$r$, 1),
      ($r$public.pos_employee_gold_admin_allocate(text,uuid,uuid,text,integer,text,text)$r$,
       $r$select * into v_staff from public.pos_employee_gold_accounts where id = p_staff_account_id for update;$r$,
       $r$select * into v_staff from public.pos_employee_gold_accounts where id = p_staff_account_id for update;
  if found then perform pos_private.assert_doc_branch(v_staff.branch_id); end if;$r$, 1),
      ($r$public.pos_employee_gold_transfer(uuid,uuid,uuid,integer,text)$r$,
       $r$select * into v_from from public.pos_employee_gold_accounts where id = p_from_account_id for update;$r$,
       $r$select * into v_from from public.pos_employee_gold_accounts where id = p_from_account_id for update;
  if found then perform pos_private.assert_doc_branch(v_from.branch_id); end if;$r$, 1),
      ($r$public.pos_gold_fund_peer_accounts()$r$,
       $r$where a.is_active and a.fund_role is not null and a.id is distinct from v_acc.id$r$,
       $r$where a.branch_id = (select pos_private.require_current_branch_id())
    and a.is_active and a.fund_role is not null and a.id is distinct from v_acc.id$r$, 1),
      ($r$public.pos_gold_fund_list_discrepancies(text,integer,integer)$r$,
       $r$where p_status is null or d.status = p_status$r$,
       $r$where d.branch_id = (select pos_private.require_current_branch_id())
    and (p_status is null or d.status = p_status)$r$, 2),
      ($r$public.pos_gold_fund_list_transfers(text)$r$,
       $r$where (p_status is null or t.status = p_status)$r$,
       $r$where t.branch_id = (select pos_private.require_current_branch_id())
    and (p_status is null or t.status = p_status)$r$, 1),
      ($r$public.pos_gold_fund_resolve_discrepancy(uuid,text,text)$r$,
       $r$v_email := pos_private.require_admin();$r$,
       $r$v_email := pos_private.require_admin();
  perform pos_private.assert_doc_branch((select d.branch_id from public.pos_gold_fund_discrepancies d where d.id = p_id));$r$, 1),
      ($r$public.pos_gold_fund_transfer_confirm(uuid)$r$,
       $r$select * into v_row from public.pos_gold_fund_transfers where id = p_id for update;$r$,
       $r$select * into v_row from public.pos_gold_fund_transfers where id = p_id for update;
  if found then perform pos_private.assert_doc_branch(v_row.branch_id); end if;$r$, 1),
      ($r$public.pos_gold_fund_transfer_cancel(uuid)$r$,
       $r$select * into v_row from public.pos_gold_fund_transfers where id = p_id for update;$r$,
       $r$select * into v_row from public.pos_gold_fund_transfers where id = p_id for update;
  if found then perform pos_private.assert_doc_branch(v_row.branch_id); end if;$r$, 1)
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
      raise exception 'P22 lô 3e: % — đoạn cần sửa khớp % lần (cần %): %', r.fn, v_cnt, r.expected, left(r.old_text, 80);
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
  if pg_get_functiondef('pos_private.employee_gold_admin_pool_id()'::regprocedure) !~ 'branch_id = v_branch' then
    raise exception 'P22 lô 3e: employee_gold_admin_pool_id chưa lọc cơ sở';
  end if;
  select string_agg(fn, ', ') into v_left
  from tlkv_backup_20261110._p22i_function_defs
  where fn not in (
      'pos_private.employee_gold_admin_pool_id()',
      'pos_private.employee_gold_owns_account(uuid)',
      'pos_private.gold_fund_active_main_session()',
      'pos_private.gold_fund_my_account()'
    )
    and pg_get_functiondef(fn::regprocedure) !~ '(assert_doc_branch|assert_doc_readable|require_current_branch_id)';
  if v_left is not null then
    raise exception 'P22 lô 3e: hậu kiểm thiếu kiểm tra cơ sở: %', v_left;
  end if;
end $$;
