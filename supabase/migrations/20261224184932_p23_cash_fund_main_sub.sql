-- P23 — Quỹ tiền chính / phụ, phiên kiểm kê, lệch tồn, báo cáo quỹ.
-- Sổ: docs/pos-big-update/P23-00-CASH-FUND-MAIN-SUB.md
-- Backup: tlkv_backup_20261110.<bảng>__p23 + _routines__p23 (chạy trước migration).
-- Expand-only: cột mới nullable, bảng mới RPC-only.

-- ============================================================
-- 1. Bảng phiên + lệch (RPC-only)
-- ============================================================
create table if not exists public.pos_cash_fund_sessions (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null default '00000000-0000-0000-0000-000000000001'::uuid
    references public.pos_branches(id) on delete restrict,
  qt_account_id uuid not null references public.pos_employee_cash_accounts(id) on delete restrict,
  fund_role text not null check (fund_role in ('MAIN', 'SUB')),
  login_email text not null,
  auth_session_id uuid,
  parent_session_id uuid references public.pos_cash_fund_sessions(id) on delete restrict,
  owner_staff_id uuid references public.pos_staff(id) on delete restrict,
  owner_email text not null,
  owner_name text,
  status text not null default 'ACTIVE' check (status in ('ACTIVE', 'CLOSED')),
  opened_at timestamptz not null default now(),
  closed_at timestamptz,
  close_reason text check (
    close_reason is null
    or close_reason in ('logout', 'relogin', 'auth_session_ended', 'auto_end_of_day', 'main_closed')
  ),
  opening_cash_dong bigint not null default 0,
  opening_bank_dong bigint not null default 0,
  counted_cash_dong bigint,
  counted_bank_dong bigint,
  diff_cash_dong bigint not null default 0,
  diff_bank_dong bigint not null default 0,
  created_at timestamptz not null default now(),
  constraint pos_cash_fund_sessions_sub_parent check ((fund_role = 'SUB') = (parent_session_id is not null)),
  constraint pos_cash_fund_sessions_closed check ((status = 'CLOSED') = (closed_at is not null))
);

create unique index if not exists pos_cash_fund_sessions_one_active
  on public.pos_cash_fund_sessions (qt_account_id) where status = 'ACTIVE';
create index if not exists pos_cash_fund_sessions_qt_opened_idx
  on public.pos_cash_fund_sessions (qt_account_id, opened_at desc);
create index if not exists pos_cash_fund_sessions_parent_idx
  on public.pos_cash_fund_sessions (parent_session_id);
create index if not exists pos_cash_fund_sessions_branch_id_idx
  on public.pos_cash_fund_sessions (branch_id);

create sequence if not exists public.pos_cash_fund_discrepancy_code_seq;

create table if not exists public.pos_cash_fund_discrepancies (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  branch_id uuid not null default '00000000-0000-0000-0000-000000000001'::uuid
    references public.pos_branches(id) on delete restrict,
  session_id uuid not null unique references public.pos_cash_fund_sessions(id) on delete restrict,
  qt_account_id uuid not null references public.pos_employee_cash_accounts(id) on delete restrict,
  login_email text not null,
  owner_email text not null,
  owner_name text,
  session_opened_at timestamptz not null,
  expected_cash_dong bigint not null,
  expected_bank_dong bigint not null,
  counted_cash_dong bigint not null,
  counted_bank_dong bigint not null,
  diff_cash_dong bigint not null,
  diff_bank_dong bigint not null,
  status text not null default 'OPEN' check (status in ('OPEN', 'RESOLVED')),
  admin_seen_at timestamptz,
  resolution_type text check (
    resolution_type is null or resolution_type in ('COUNTED_OK', 'MISSING_IN_OUT', 'OTHER')
  ),
  resolution_reason text,
  resolved_by_email text,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  constraint pos_cash_fund_discrepancies_nonzero check (diff_cash_dong <> 0 or diff_bank_dong <> 0),
  constraint pos_cash_fund_discrepancies_resolution check (
    (status = 'OPEN' and resolution_type is null and resolved_at is null)
    or (
      status = 'RESOLVED'
      and resolution_type is not null
      and resolved_at is not null
      and resolved_by_email is not null
      and (resolution_type = 'COUNTED_OK' or char_length(trim(coalesce(resolution_reason, ''))) > 0)
    )
  )
);

create index if not exists pos_cash_fund_discrepancies_status_idx
  on public.pos_cash_fund_discrepancies (status, session_opened_at desc);
create index if not exists pos_cash_fund_discrepancies_owner_idx
  on public.pos_cash_fund_discrepancies (owner_email);
create index if not exists pos_cash_fund_discrepancies_branch_id_idx
  on public.pos_cash_fund_discrepancies (branch_id);

-- §32.1: chỉ đọc/ghi qua RPC SECURITY DEFINER → không expose authenticated/anon.
revoke all on public.pos_cash_fund_sessions from anon, authenticated;
revoke all on public.pos_cash_fund_discrepancies from anon, authenticated;
grant select, insert, update, delete on public.pos_cash_fund_sessions to service_role;
grant select, insert, update, delete on public.pos_cash_fund_discrepancies to service_role;
alter table public.pos_cash_fund_sessions enable row level security;
alter table public.pos_cash_fund_discrepancies enable row level security;
revoke all on sequence public.pos_cash_fund_discrepancy_code_seq from anon, authenticated;
grant usage, select on sequence public.pos_cash_fund_discrepancy_code_seq to service_role;

-- ============================================================
-- 2. Cột mới (nullable)
-- ============================================================
alter table public.pos_employee_cash_accounts
  add column if not exists fund_role text,
  add column if not exists store_cash_account_id uuid references public.pos_cash_accounts(id) on delete restrict,
  add column if not exists store_bank_account_id uuid references public.pos_cash_accounts(id) on delete restrict;

alter table public.pos_employee_cash_accounts
  drop constraint if exists pos_employee_cash_accounts_fund_role_chk;
alter table public.pos_employee_cash_accounts
  add constraint pos_employee_cash_accounts_fund_role_chk check (
    fund_role is null
    or (
      fund_role in ('MAIN', 'SUB')
      and kind = 'STAFF'
      and store_cash_account_id is not null
      and store_bank_account_id is not null
    )
  );
create unique index if not exists pos_employee_cash_accounts_one_main
  on public.pos_employee_cash_accounts (fund_role) where fund_role = 'MAIN' and is_active;

alter table public.pos_sale_payments
  add column if not exists cash_account_id uuid references public.pos_cash_accounts(id) on delete restrict;
alter table public.pos_buy_payments
  add column if not exists cash_account_id uuid references public.pos_cash_accounts(id) on delete restrict;

alter table public.pos_cash_ledger
  add column if not exists fund_session_id uuid references public.pos_cash_fund_sessions(id) on delete restrict,
  add column if not exists fund_owner_email text;
create index if not exists pos_cash_ledger_fund_session_idx
  on public.pos_cash_ledger (fund_session_id) where fund_session_id is not null;

alter table public.pos_employee_cash_requests
  add column if not exists fund_session_id uuid references public.pos_cash_fund_sessions(id) on delete restrict,
  add column if not exists fund_owner_email text,
  add column if not exists store_cash_account_id uuid references public.pos_cash_accounts(id) on delete restrict;

alter table public.pos_employee_cash_transfers
  add column if not exists created_session_id uuid references public.pos_cash_fund_sessions(id) on delete restrict,
  add column if not exists created_owner_email text,
  add column if not exists confirmed_session_id uuid references public.pos_cash_fund_sessions(id) on delete restrict,
  add column if not exists confirmed_owner_email text,
  add column if not exists cancelled_owner_email text,
  add column if not exists idempotency_key text;
create unique index if not exists pos_employee_cash_transfers_idem_key
  on public.pos_employee_cash_transfers (idempotency_key) where idempotency_key is not null;

-- ============================================================
-- 3. Tài khoản sổ quỹ cho quỹ phụ (số dư 0)
-- ============================================================
insert into public.pos_cash_accounts (code, name, account_type, balance_dong, is_active, sort_order)
values
  ('CASH-PHU1', 'Tiền mặt quỹ phụ 1', 'CASH', 0, true, 11),
  ('BANK-PHU1', 'Ngân hàng quỹ phụ 1', 'BANK', 0, true, 12),
  ('CASH-PHU2', 'Tiền mặt quỹ phụ 2', 'CASH', 0, true, 21),
  ('BANK-PHU2', 'Ngân hàng quỹ phụ 2', 'BANK', 0, true, 22)
on conflict (code) do nothing;

-- ============================================================
-- 4. Helper
-- ============================================================
create or replace function pos_private.fmt_dong(p_value bigint)
returns text
language sql
immutable
set search_path = ''
as $$
  select replace(to_char(coalesce(p_value, 0), 'FM999,999,999,999,990'), ',', '.')
$$;

create or replace function pos_private.cash_account_for_payment(
  p_source_table text, p_payment_id uuid, p_method text
)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (
      select l.account_id
      from public.pos_cash_ledger l
      where l.source_table = p_source_table and l.source_row_id = p_payment_id
      order by l.created_at
      limit 1
    ),
    pos_private.cash_account_for_method(p_method)
  )
$$;

create or replace function pos_private.cash_fund_scheduled_end(p_opened_at timestamptz)
returns timestamptz
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_start time;
  v_end time;
  v_local timestamp := timezone('Asia/Ho_Chi_Minh', p_opened_at);
  v_date date := (timezone('Asia/Ho_Chi_Minh', p_opened_at))::date;
begin
  select w.start_t, w.end_t into v_start, v_end from pos_private.work_hours_window() w;
  if v_end is null then
    v_start := time '07:00';
    v_end := time '05:00';
  end if;
  if v_start < v_end then
    return (v_date + v_end) at time zone 'Asia/Ho_Chi_Minh';
  end if;
  if v_local::time >= v_start then
    return ((v_date + 1) + v_end) at time zone 'Asia/Ho_Chi_Minh';
  end if;
  return (v_date + v_end) at time zone 'Asia/Ho_Chi_Minh';
end;
$$;

create or replace function pos_private.cash_fund_reconcile()
returns void
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
begin
  update public.pos_cash_fund_sessions s
  set status = 'CLOSED',
      closed_at = now(),
      close_reason = case
        when s.auth_session_id is not null
          and not exists (select 1 from auth.sessions a where a.id = s.auth_session_id)
          then 'auth_session_ended'
        else 'auto_end_of_day'
      end
  where s.status = 'ACTIVE'
    and (
      (s.auth_session_id is not null and not exists (select 1 from auth.sessions a where a.id = s.auth_session_id))
      or now() >= pos_private.cash_fund_scheduled_end(s.opened_at)
    );

  update public.pos_cash_fund_sessions s
  set status = 'CLOSED', closed_at = now(), close_reason = 'main_closed'
  where s.status = 'ACTIVE'
    and s.fund_role = 'SUB'
    and exists (
      select 1 from public.pos_cash_fund_sessions p
      where p.id = s.parent_session_id and p.status = 'CLOSED'
    );
end;
$$;

create or replace function pos_private.cash_fund_my_qt()
returns public.pos_employee_cash_accounts
language sql
stable
security definer
set search_path = public
set row_security = off
as $$
  select a.*
  from public.pos_employee_cash_accounts a
  where a.id = pos_private.employee_cash_my_staff_account_id()
    and a.fund_role is not null
    and a.is_active
$$;

create or replace function pos_private.cash_fund_active_main_session()
returns public.pos_cash_fund_sessions
language sql
stable
security definer
set search_path = public
set row_security = off
as $$
  select s.*
  from public.pos_cash_fund_sessions s
  join public.pos_employee_cash_accounts a on a.id = s.qt_account_id
  where a.fund_role = 'MAIN' and a.is_active and s.status = 'ACTIVE'
  order by s.opened_at desc
  limit 1
$$;

create or replace function pos_private.cash_fund_ensure_sub_session(
  p_qt public.pos_employee_cash_accounts,
  p_main public.pos_cash_fund_sessions
)
returns public.pos_cash_fund_sessions
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_sid uuid := pos_private.current_auth_session_id();
  v_email text := public.tlkv_current_email();
  v_row public.pos_cash_fund_sessions%rowtype;
  v_cash bigint;
  v_bank bigint;
begin
  select * into v_row
  from public.pos_cash_fund_sessions
  where qt_account_id = p_qt.id and status = 'ACTIVE'
  for update;

  if found and v_row.parent_session_id = p_main.id
     and (v_row.auth_session_id is not distinct from v_sid) then
    return v_row;
  end if;

  if found then
    update public.pos_cash_fund_sessions
    set status = 'CLOSED', closed_at = now(),
        close_reason = case when v_row.parent_session_id <> p_main.id then 'main_closed' else 'relogin' end
    where id = v_row.id;
  end if;

  select balance_dong into v_cash from public.pos_cash_accounts where id = p_qt.store_cash_account_id;
  select balance_dong into v_bank from public.pos_cash_accounts where id = p_qt.store_bank_account_id;

  begin
    insert into public.pos_cash_fund_sessions (
      qt_account_id, fund_role, login_email, auth_session_id, parent_session_id,
      owner_staff_id, owner_email, owner_name, opening_cash_dong, opening_bank_dong
    ) values (
      p_qt.id, 'SUB', v_email, v_sid, p_main.id,
      p_main.owner_staff_id, p_main.owner_email, p_main.owner_name,
      coalesce(v_cash, 0), coalesce(v_bank, 0)
    )
    returning * into v_row;
  exception when unique_violation then
    select * into v_row
    from public.pos_cash_fund_sessions
    where qt_account_id = p_qt.id and status = 'ACTIVE';
  end;

  return v_row;
end;
$$;

-- Gate + đóng dấu người sở hữu cho thao tác ghi tiền của quỹ chính / phụ.
-- Trả null khi caller không phải tài khoản quỹ chính/phụ (Admin, QT cũ).
create or replace function pos_private.cash_fund_stamp()
returns jsonb
language plpgsql
security definer
set search_path = public
set row_security = off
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
      and status = 'ACTIVE'
      and (v_sid is null or auth_session_id is not distinct from v_sid);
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
    'qtAccountId', v_qt.id
  );
end;
$$;

revoke all on function pos_private.fmt_dong(bigint) from public;
revoke all on function pos_private.cash_account_for_payment(text, uuid, text) from public;
revoke all on function pos_private.cash_fund_scheduled_end(timestamptz) from public;
revoke all on function pos_private.cash_fund_reconcile() from public;
revoke all on function pos_private.cash_fund_my_qt() from public;
revoke all on function pos_private.cash_fund_active_main_session() from public;
revoke all on function pos_private.cash_fund_ensure_sub_session(public.pos_employee_cash_accounts, public.pos_cash_fund_sessions) from public;
revoke all on function pos_private.cash_fund_stamp() from public;

-- ============================================================
-- 5. Sổ quỹ: đóng dấu phiên + định tuyến tài khoản
-- ============================================================
create or replace function pos_private.cash_post(p_account_id uuid, p_txn_type text, p_direction text, p_amount_dong bigint, p_content text, p_actor_email text, p_occurred_at timestamp with time zone DEFAULT now(), p_reference_type text DEFAULT NULL::text, p_reference_id uuid DEFAULT NULL::uuid, p_reference_code text DEFAULT NULL::text, p_source_table text DEFAULT NULL::text, p_source_row_id uuid DEFAULT NULL::uuid, p_transfer_group_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_bal bigint;
  v_after bigint;
  v_id uuid;
begin
  if p_amount_dong is null or p_amount_dong <= 0 then
    raise exception 'CASHFLOW_AMOUNT_INVALID';
  end if;
  if nullif(trim(p_content), '') is null then
    raise exception 'CASHFLOW_CONTENT_REQUIRED';
  end if;

  if p_source_table is not null and p_source_row_id is not null then
    select id into v_id
    from public.pos_cash_ledger
    where source_table = p_source_table and source_row_id = p_source_row_id
    limit 1;
    if v_id is not null then
      return v_id;
    end if;
  end if;

  select balance_dong into v_bal
  from public.pos_cash_accounts
  where id = p_account_id
  for update;

  if v_bal is null then
    raise exception 'CASHFLOW_ACCOUNT_NOT_FOUND';
  end if;

  if p_direction = 'IN' then
    v_after := v_bal + p_amount_dong;
  elsif p_direction = 'OUT' then
    if v_bal < p_amount_dong then
      raise exception 'CASHFLOW_INSUFFICIENT_BALANCE';
    end if;
    v_after := v_bal - p_amount_dong;
  else
    raise exception 'CASHFLOW_DIRECTION_INVALID';
  end if;

  insert into public.pos_cash_ledger (
    account_id, txn_type, direction, amount_dong,
    balance_before_dong, balance_after_dong, content,
    reference_type, reference_id, reference_code,
    source_table, source_row_id, transfer_group_id,
    actor_email, occurred_at,
    fund_session_id, fund_owner_email
  ) values (
    p_account_id, p_txn_type, p_direction, p_amount_dong,
    v_bal, v_after, trim(p_content),
    p_reference_type, p_reference_id, p_reference_code,
    p_source_table, p_source_row_id, p_transfer_group_id,
    coalesce(nullif(trim(p_actor_email), ''), 'system'),
    coalesce(p_occurred_at, now()),
    nullif(current_setting('tlkv.fund_session_id', true), '')::uuid,
    nullif(current_setting('tlkv.fund_owner_email', true), '')
  )
  returning id into v_id;

  update public.pos_cash_accounts
  set balance_dong = v_after, updated_at = now()
  where id = p_account_id;

  return v_id;
end;
$function$;

create or replace function pos_private.cash_post_allow_negative(p_account_id uuid, p_txn_type text, p_direction text, p_amount_dong bigint, p_content text, p_actor_email text, p_occurred_at timestamp with time zone DEFAULT now(), p_reference_type text DEFAULT NULL::text, p_reference_id uuid DEFAULT NULL::uuid, p_reference_code text DEFAULT NULL::text, p_source_table text DEFAULT NULL::text, p_source_row_id uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_bal bigint;
  v_after bigint;
  v_id uuid;
begin
  if p_amount_dong is null or p_amount_dong <= 0 then
    raise exception 'CASHFLOW_AMOUNT_INVALID';
  end if;
  if nullif(trim(p_content), '') is null then
    raise exception 'CASHFLOW_CONTENT_REQUIRED';
  end if;

  if p_source_table is not null and p_source_row_id is not null then
    select id into v_id
    from public.pos_cash_ledger
    where source_table = p_source_table and source_row_id = p_source_row_id
    limit 1;
    if v_id is not null then
      return v_id;
    end if;
  end if;

  select balance_dong into v_bal
  from public.pos_cash_accounts
  where id = p_account_id
  for update;

  if v_bal is null then
    raise exception 'CASHFLOW_ACCOUNT_NOT_FOUND';
  end if;

  if p_direction = 'IN' then
    v_after := v_bal + p_amount_dong;
  elsif p_direction = 'OUT' then
    v_after := v_bal - p_amount_dong;
  else
    raise exception 'CASHFLOW_DIRECTION_INVALID';
  end if;

  insert into public.pos_cash_ledger (
    account_id, txn_type, direction, amount_dong,
    balance_before_dong, balance_after_dong, content,
    reference_type, reference_id, reference_code,
    source_table, source_row_id,
    actor_email, occurred_at,
    fund_session_id, fund_owner_email
  ) values (
    p_account_id, p_txn_type, p_direction, p_amount_dong,
    v_bal, v_after, trim(p_content),
    p_reference_type, p_reference_id, p_reference_code,
    p_source_table, p_source_row_id,
    coalesce(nullif(trim(p_actor_email), ''), 'system'),
    coalesce(p_occurred_at, now()),
    nullif(current_setting('tlkv.fund_session_id', true), '')::uuid,
    nullif(current_setting('tlkv.fund_owner_email', true), '')
  )
  returning id into v_id;

  update public.pos_cash_accounts
  set balance_dong = v_after, updated_at = now()
  where id = p_account_id;

  return v_id;
end;
$function$;

create or replace function pos_private.cash_ingest_sale_payment(p_payment_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  new public.pos_sale_payments%rowtype;
  v_account uuid;
  v_txn text;
  v_prior integer;
  v_invoice text;
begin
  select * into new from public.pos_sale_payments where id = p_payment_id;
  if not found or new.amount_dong is null or new.amount_dong <= 0 then
    return;
  end if;

  select count(*) into v_prior
  from public.pos_sale_payments p
  where p.sale_id = new.sale_id
    and p.id is distinct from new.id
    and coalesce(p.paid_at, p.created_at) < coalesce(new.paid_at, new.created_at);

  v_txn := case when coalesce(v_prior, 0) = 0 then 'SALE_PAYMENT' else 'RECEIVABLE_COLLECTION' end;

  select i.invoice_no into v_invoice
  from public.pos_invoices i
  where i.sale_id = new.sale_id
  limit 1;

  v_account := coalesce(new.cash_account_id, pos_private.cash_account_for_method(new.payment_method));

  perform pos_private.cash_post(
    v_account, v_txn, 'IN', new.amount_dong,
    case when v_txn = 'SALE_PAYMENT'
      then 'Thanh toán bán hàng' || coalesce(' ' || v_invoice, '')
      else 'Thu công nợ' || coalesce(' ' || v_invoice, '')
    end,
    coalesce(new.actor_email, 'system'),
    coalesce(new.paid_at, new.created_at, now()),
    'sale', new.sale_id, v_invoice,
    'pos_sale_payments', new.id, null
  );
end;
$function$;

create or replace function pos_private.cash_ingest_buy_payment(p_payment_id uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  new public.pos_buy_payments%rowtype;
  v_account uuid;
  v_txn text;
  v_prior integer;
  v_buy_no text;
begin
  select * into new from public.pos_buy_payments where id = p_payment_id;
  if not found or new.amount_dong is null or new.amount_dong <= 0 then
    return;
  end if;

  select count(*) into v_prior
  from public.pos_buy_payments p
  where p.buy_id = new.buy_id
    and p.id is distinct from new.id
    and coalesce(p.paid_at, p.created_at) < coalesce(new.paid_at, new.created_at);

  v_txn := case when coalesce(v_prior, 0) = 0 then 'PURCHASE_PAYMENT' else 'PAYABLE_PAYMENT' end;

  select b.buy_no into v_buy_no from public.pos_buys b where b.id = new.buy_id limit 1;

  v_account := coalesce(new.cash_account_id, pos_private.cash_account_for_method(new.payment_method));

  perform pos_private.cash_post(
    v_account, v_txn, 'OUT', new.amount_dong,
    case when v_txn = 'PURCHASE_PAYMENT'
      then 'Thanh toán mua hàng' || coalesce(' ' || v_buy_no, '')
      else 'Trả công nợ' || coalesce(' ' || v_buy_no, '')
    end,
    coalesce(new.actor_email, 'system'),
    coalesce(new.paid_at, new.created_at, now()),
    'buy', new.buy_id, v_buy_no,
    'pos_buy_payments', new.id, null
  );
end;
$function$;

-- Hủy HĐ / phiếu mua: hoàn về đúng tài khoản đã ghi payment gốc (MS-4).
do $$
declare
  v_oid oid;
  v_def text;
  v_old text := 'v_account := pos_private.cash_account_for_method(v_pay.payment_method);';
  v_new text;
  v_hits int;
  r record;
begin
  for r in
    select * from (values
      ('void_sale_invoice', 'pos_sale_payments'),
      ('void_buy', 'pos_buy_payments')
    ) as t(fn, src)
  loop
    select p.oid into strict v_oid
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'pos_private' and p.proname = r.fn;
    v_def := pg_get_functiondef(v_oid);
    v_hits := (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old);
    if v_hits <> 1 then
      raise exception 'P23 patch %: expected 1 match, got %', r.fn, v_hits;
    end if;
    v_new := format('v_account := pos_private.cash_account_for_payment(%L, v_pay.id, v_pay.payment_method);', r.src);
    execute replace(v_def, v_old, v_new);
  end loop;
end $$;

-- ============================================================
-- 6. YC confirm / reject: gate phiên + tài khoản đích theo quỹ
-- ============================================================
create or replace function public.pos_employee_cash_request_confirm(p_request_id uuid, p_payment_method text DEFAULT NULL::text, p_amount_dong bigint DEFAULT NULL::bigint, p_pay_mode text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
declare
  v_email text;
  v_is_admin boolean := public.tlkv_is_admin();
  v_req public.pos_employee_cash_requests%rowtype;
  v_cash_id uuid;
  v_cash public.pos_employee_cash_accounts%rowtype;
  v_method text;
  v_amount bigint;
  v_pay_mode text;
  v_sale public.pos_sales%rowtype;
  v_buy public.pos_buys%rowtype;
  v_paid bigint;
  v_remaining bigint;
  v_status text;
  v_due date;
  v_confirmed int;
  v_peek_type text;
  v_peek_source uuid;
  v_payment_id uuid;
  v_staff_id uuid;
  v_kind text;
  v_stamp jsonb;
  v_target uuid;
  v_target_row public.pos_cash_accounts%rowtype;
begin
  perform pos_private.require_pos_user();
  v_email := public.tlkv_current_email();
  v_stamp := pos_private.cash_fund_stamp();

  select source_type, source_id into v_peek_type, v_peek_source
  from public.pos_employee_cash_requests
  where id = p_request_id;
  if not found then raise exception 'EMP_CASH_YC_NOT_FOUND'; end if;
  if v_peek_type = 'buy' and v_peek_source is not null then
    perform pg_advisory_xact_lock(87201428, hashtext(v_peek_source::text));
  end if;

  select * into v_req from public.pos_employee_cash_requests where id = p_request_id for update;
  if not found then raise exception 'EMP_CASH_YC_NOT_FOUND'; end if;
  if v_req.status = 'CONFIRMED' then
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
  end if;
  if v_req.status <> 'PENDING' then raise exception 'EMP_CASH_YC_NOT_PENDING'; end if;

  if v_req.source_type = 'buy' and v_req.source_id is not null then
    select * into v_buy from public.pos_buys where id = v_req.source_id for update;
    if not found then
      raise exception 'EMP_CASH_YC_SOURCE_NOT_FOUND' using errcode = 'P0001';
    end if;
    if v_buy.status in ('CANCELLED', 'VOIDED') then
      raise exception 'Hóa đơn đã được Quỹ vàng hủy, không thể xác nhận thanh toán.'
        using errcode = '22023';
    end if;
  elsif v_req.source_type = 'sale' and v_req.source_id is not null then
    select * into v_sale from public.pos_sales where id = v_req.source_id for update;
  end if;

  v_method := upper(nullif(trim(coalesce(p_payment_method, v_req.payment_method)), ''));
  if v_method is null or v_method not in ('CASH', 'TRANSFER', 'CARD') then
    raise exception 'EMP_CASH_YC_METHOD_REQUIRED' using errcode = '22023';
  end if;

  v_pay_mode := upper(nullif(trim(coalesce(p_pay_mode, '')), ''));
  if v_pay_mode is not null and v_pay_mode not in ('FULL', 'PARTIAL') then
    raise exception 'EMP_CASH_YC_PAY_MODE_INVALID' using errcode = '22023';
  end if;

  v_amount := coalesce(p_amount_dong, v_req.amount_dong);
  if v_amount is null or v_amount <= 0 then
    raise exception 'EMP_CASH_YC_AMOUNT_INVALID' using errcode = '22023';
  end if;

  if v_req.source_type = 'sale' and v_sale.id is not null then
    if v_pay_mode = 'FULL' then
      v_amount := greatest(coalesce(v_sale.remaining_dong, v_sale.total_dong - coalesce(v_sale.paid_dong, 0)), 0);
      if v_amount <= 0 then v_amount := coalesce(v_sale.total_dong, v_req.amount_dong); end if;
    elsif v_pay_mode = 'PARTIAL' then
      if p_amount_dong is null then
        raise exception 'EMP_CASH_YC_PARTIAL_AMOUNT_REQUIRED' using errcode = '22023';
      end if;
      v_amount := p_amount_dong;
    end if;
    if v_amount > coalesce(v_sale.remaining_dong, v_sale.total_dong) then
      raise exception 'EMP_CASH_YC_AMOUNT_EXCEEDS_REMAINING' using errcode = '22023';
    end if;
  elsif v_req.source_type = 'buy' and v_buy.id is not null then
    if v_pay_mode = 'FULL' then
      v_amount := greatest(coalesce(v_buy.remaining_dong, v_buy.total_dong - coalesce(v_buy.paid_dong, 0)), 0);
      if v_amount <= 0 then v_amount := coalesce(v_buy.total_dong, v_req.amount_dong); end if;
    elsif v_pay_mode = 'PARTIAL' then
      if p_amount_dong is null then
        raise exception 'EMP_CASH_YC_PARTIAL_AMOUNT_REQUIRED' using errcode = '22023';
      end if;
      v_amount := p_amount_dong;
    end if;
    if v_amount > coalesce(v_buy.remaining_dong, v_buy.total_dong) then
      raise exception 'EMP_CASH_YC_AMOUNT_EXCEEDS_REMAINING' using errcode = '22023';
    end if;
  end if;

  update public.pos_employee_cash_requests
  set payment_method = v_method,
      amount_dong = v_amount,
      updated_at = now()
  where id = v_req.id
    and status = 'PENDING';
  if not found then
    raise exception 'Hóa đơn đã được Quỹ vàng hủy, không thể xác nhận thanh toán.'
      using errcode = '22023';
  end if;

  v_cash_id := pos_private.employee_cash_my_staff_account_id();
  if v_cash_id is null and v_is_admin then v_cash_id := pos_private.employee_cash_admin_pool_id(); end if;
  if v_cash_id is null then raise exception 'EMP_CASH_YC_CONFIRM_NO_ACCOUNT'; end if;
  select * into v_cash from public.pos_employee_cash_accounts where id = v_cash_id for update;
  if not found or not v_cash.is_active then raise exception 'EMP_CASH_ACCOUNT_NOT_FOUND'; end if;

  v_staff_id := v_cash.staff_id;
  v_kind := pos_private.employee_cash_money_kind_from_method(v_method);

  -- P23 MS-2: quỹ chính/phụ ghi vào cặp tài khoản của quỹ đó; còn lại theo phương thức.
  if v_cash.fund_role is not null then
    v_target := case when v_kind = 'CASH' then v_cash.store_cash_account_id else v_cash.store_bank_account_id end;
  else
    v_target := pos_private.cash_account_for_method(v_method);
  end if;
  select * into v_target_row from public.pos_cash_accounts where id = v_target for update;
  if not found then raise exception 'CASHFLOW_ACCOUNT_NOT_FOUND'; end if;

  -- P23 MS-3: chi vượt số dư → báo đang có / thiếu.
  if v_req.kind = 'CHI' and v_target_row.balance_dong < v_amount then
    raise exception 'CASH_FUND_INSUFFICIENT: % không đủ tiền: đang có % đ, cần % đ, thiếu % đ. Chờ quỹ chính chuyển thêm rồi xác nhận lại.',
      v_target_row.name,
      pos_private.fmt_dong(v_target_row.balance_dong),
      pos_private.fmt_dong(v_amount),
      pos_private.fmt_dong(v_amount - v_target_row.balance_dong)
      using errcode = 'P0001';
  end if;

  if v_req.source_type = 'sale' and v_sale.id is not null then
    select id into v_payment_id
    from public.pos_sale_payments
    where idempotency_key = 'yc-confirm:' || v_req.id::text
    limit 1;
    if v_payment_id is null then
      insert into public.pos_sale_payments (
        sale_id, amount_dong, payment_method, paid_at, actor_email, note,
        idempotency_key, received_by_staff_id, cash_account_id
      ) values (
        v_sale.id, v_amount, v_method, now(), v_email,
        'P10-04 YC confirm ' || v_req.code,
        'yc-confirm:' || v_req.id::text,
        v_staff_id, v_target
      )
      returning id into v_payment_id;
    end if;
  elsif v_req.source_type = 'buy' and v_buy.id is not null then
    select id into v_payment_id
    from public.pos_buy_payments
    where idempotency_key = 'yc-confirm:' || v_req.id::text
    limit 1;
    if v_payment_id is null then
      insert into public.pos_buy_payments (
        buy_id, amount_dong, payment_method, paid_at, actor_email, note, idempotency_key, cash_account_id
      ) values (
        v_buy.id, v_amount, v_method, now(), v_email,
        'P10-04 YC confirm ' || v_req.code,
        'yc-confirm:' || v_req.id::text,
        v_target
      )
      returning id into v_payment_id;
    end if;
  else
    raise exception 'EMP_CASH_YC_SOURCE_NOT_FOUND' using errcode = 'P0001';
  end if;

  update public.pos_employee_cash_requests
  set status = 'CONFIRMED',
      cash_account_id = v_cash_id,
      confirmed_by_email = v_email,
      confirmed_at = now(),
      ledger_id = null,
      store_payment_id = v_payment_id,
      store_cash_account_id = v_target,
      fund_session_id = (v_stamp->>'sessionId')::uuid,
      fund_owner_email = v_stamp->>'ownerEmail',
      updated_at = now()
  where id = v_req.id
    and status = 'PENDING';
  get diagnostics v_confirmed = row_count;
  if v_confirmed = 0 then
    raise exception 'Hóa đơn đã được Quỹ vàng hủy, không thể xác nhận thanh toán.'
      using errcode = '22023';
  end if;

  if v_req.source_type = 'sale' and v_sale.id is not null then
    v_paid := coalesce(v_sale.paid_dong, 0) + v_amount;
    if v_paid > v_sale.total_dong then v_paid := v_sale.total_dong; end if;
    v_remaining := v_sale.total_dong - v_paid;
    v_due := v_sale.due_date;
    if v_remaining = 0 then v_due := null; end if;
    v_status := pos_private.derive_sale_payment_status(v_paid, v_sale.total_dong, v_due);
    update public.pos_sales
    set paid_dong = v_paid,
        remaining_dong = v_remaining,
        payment_status = v_status,
        payment_method = v_method,
        due_date = v_due
    where id = v_sale.id;
  elsif v_req.source_type = 'buy' and v_buy.id is not null then
    if v_buy.status in ('CANCELLED', 'VOIDED') then
      raise exception 'Hóa đơn đã được Quỹ vàng hủy, không thể xác nhận thanh toán.'
        using errcode = '22023';
    end if;
    v_paid := coalesce(v_buy.paid_dong, 0) + v_amount;
    if v_paid > v_buy.total_dong then v_paid := v_buy.total_dong; end if;
    v_remaining := v_buy.total_dong - v_paid;
    v_due := v_buy.due_date;
    if v_remaining = 0 then v_due := null; end if;
    v_status := pos_private.derive_sale_payment_status(v_paid, v_buy.total_dong, v_due);
    update public.pos_buys
    set paid_dong = v_paid,
        remaining_dong = v_remaining,
        payment_status = v_status,
        payment_method = v_method,
        due_date = v_due,
        intended_paid_dong = v_paid
    where id = v_buy.id
      and status = 'PROCESSING';
    if not found then
      raise exception 'Hóa đơn đã được Quỹ vàng hủy, không thể xác nhận thanh toán.'
        using errcode = '22023';
    end if;
  end if;

  return jsonb_build_object(
    'ok', true,
    'code', v_req.code,
    'alreadyConfirmed', false,
    'ledgerId', null,
    'storePaymentId', v_payment_id,
    'cashAccountId', v_cash_id,
    'cashAccountCode', v_cash.code,
    'storeAccountCode', v_target_row.code,
    'fundOwnerEmail', v_stamp->>'ownerEmail',
    'moneyKind', v_kind,
    'paymentMethod', v_method,
    'amountDong', v_amount,
    'payMode', v_pay_mode,
    'sourcePaymentStatus', v_status
  );
end;
$function$;

create or replace function public.pos_employee_cash_request_reject(p_request_id uuid, p_reason text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
 SET row_security TO 'off'
AS $function$
declare
  v_email text;
  v_is_admin boolean := public.tlkv_is_admin();
  v_req public.pos_employee_cash_requests%rowtype;
  v_staff_cash uuid;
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
  if not v_is_admin and v_staff_cash is null then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  v_stamp := pos_private.cash_fund_stamp();

  v_reason := nullif(trim(coalesce(p_reason, '')), '');

  select * into v_req from public.pos_employee_cash_requests where id = p_request_id;
  if not found then raise exception 'EMP_CASH_YC_NOT_FOUND'; end if;
  if v_req.status = 'REJECTED' then
    return jsonb_build_object('ok', true, 'code', v_req.code, 'alreadyRejected', true);
  end if;
  if v_req.status <> 'PENDING' then raise exception 'EMP_CASH_YC_NOT_PENDING'; end if;
  if v_reason is null then
    v_reason := 'QT từ chối YC ' || v_req.code;
  end if;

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

-- ============================================================
-- 7. RPC phiên quỹ
-- ============================================================
create or replace function pos_private.cash_fund_session_json(p_row public.pos_cash_fund_sessions)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select case when p_row.id is null then null else jsonb_build_object(
    'id', p_row.id,
    'qtAccountId', p_row.qt_account_id,
    'qtAccountCode', (select a.code from public.pos_employee_cash_accounts a where a.id = p_row.qt_account_id),
    'qtAccountName', (select a.name from public.pos_employee_cash_accounts a where a.id = p_row.qt_account_id),
    'fundRole', p_row.fund_role,
    'loginEmail', p_row.login_email,
    'ownerEmail', p_row.owner_email,
    'ownerName', p_row.owner_name,
    'status', p_row.status,
    'openedAt', p_row.opened_at,
    'closedAt', p_row.closed_at,
    'closeReason', p_row.close_reason,
    'openingCashDong', p_row.opening_cash_dong,
    'openingBankDong', p_row.opening_bank_dong,
    'countedCashDong', p_row.counted_cash_dong,
    'countedBankDong', p_row.counted_bank_dong,
    'diffCashDong', p_row.diff_cash_dong,
    'diffBankDong', p_row.diff_bank_dong,
    'parentSessionId', p_row.parent_session_id
  ) end
$$;
revoke all on function pos_private.cash_fund_session_json(public.pos_cash_fund_sessions) from public;

create or replace function public.pos_cash_fund_my_state()
returns jsonb
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_qt public.pos_employee_cash_accounts%rowtype;
  v_cash public.pos_cash_accounts%rowtype;
  v_bank public.pos_cash_accounts%rowtype;
  v_main public.pos_cash_fund_sessions%rowtype;
  v_own public.pos_cash_fund_sessions%rowtype;
  v_sid uuid := pos_private.current_auth_session_id();
  v_open jsonb := '[]'::jsonb;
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
      and status = 'ACTIVE'
      and (v_sid is null or auth_session_id is not distinct from v_sid);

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
    'openDiscrepancies', v_open
  );
end;
$$;

create or replace function public.pos_cash_fund_owner_options()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
set row_security = off
as $$
declare
  v_items jsonb;
begin
  perform pos_private.require_pos_user();
  if (select fund_role from pos_private.cash_fund_my_qt()) is distinct from 'MAIN'
     and not public.tlkv_can_admin_read() then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id, 'fullName', s.full_name, 'email', s.email, 'role', s.role
  ) order by s.full_name), '[]'::jsonb)
  into v_items
  from public.pos_staff s
  where s.is_active
    and not exists (
      select 1 from public.pos_employee_cash_accounts a
      where a.staff_id = s.id and a.fund_role is not null and a.is_active
    );
  return jsonb_build_object('items', v_items);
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
set search_path = public
set row_security = off
as $$
declare
  v_email text;
  v_qt public.pos_employee_cash_accounts%rowtype;
  v_owner public.pos_staff%rowtype;
  v_sid uuid := pos_private.current_auth_session_id();
  v_row public.pos_cash_fund_sessions%rowtype;
  v_old public.pos_cash_fund_sessions%rowtype;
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
    and (v_sid is null or auth_session_id is not distinct from v_sid);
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

  select * into v_old
  from public.pos_cash_fund_sessions
  where qt_account_id = v_qt.id and status = 'ACTIVE'
  for update;
  if v_old.id is not null then
    update public.pos_cash_fund_sessions
    set status = 'CLOSED', closed_at = now(), close_reason = 'relogin'
    where id = v_old.id;
    update public.pos_cash_fund_sessions
    set status = 'CLOSED', closed_at = now(), close_reason = 'main_closed'
    where parent_session_id = v_old.id and status = 'ACTIVE';
  end if;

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

  if v_row.diff_cash_dong <> 0 or v_row.diff_bank_dong <> 0 then
    v_disc_code := 'LT-' || lpad(nextval('public.pos_cash_fund_discrepancy_code_seq')::text, 6, '0');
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

create or replace function public.pos_cash_fund_close_session(p_reason text default 'logout')
returns jsonb
language plpgsql
security definer
set search_path = public
set row_security = off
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

  update public.pos_cash_fund_sessions
  set status = 'CLOSED', closed_at = now(), close_reason = v_reason
  where qt_account_id = v_qt.id and status = 'ACTIVE'
    and (v_sid is null or auth_session_id is not distinct from v_sid)
  returning * into v_row;

  if v_row.id is not null and v_row.fund_role = 'MAIN' then
    update public.pos_cash_fund_sessions
    set status = 'CLOSED', closed_at = now(), close_reason = 'main_closed'
    where parent_session_id = v_row.id and status = 'ACTIVE';
  end if;

  return jsonb_build_object('ok', true, 'closed', v_row.id is not null);
end;
$$;

-- ============================================================
-- 8. Chuyển tiền chính <-> phụ
-- ============================================================
create or replace function pos_private.cash_fund_transfer_json(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
set row_security = off
as $$
  select jsonb_build_object(
    'id', t.id, 'code', t.code, 'status', t.status,
    'amountDong', t.amount_dong, 'moneyKind', t.money_kind, 'content', t.content,
    'fromAccountId', t.from_account_id, 'fromAccountCode', fa.code, 'fromAccountName', fa.name, 'fromFundRole', fa.fund_role,
    'toAccountId', t.to_account_id, 'toAccountCode', ta.code, 'toAccountName', ta.name, 'toFundRole', ta.fund_role,
    'createdByEmail', t.created_by_email, 'createdOwnerEmail', t.created_owner_email, 'createdAt', t.created_at,
    'confirmedByEmail', t.confirmed_by_email, 'confirmedOwnerEmail', t.confirmed_owner_email, 'confirmedAt', t.confirmed_at,
    'cancelledByEmail', t.cancelled_by_email, 'cancelledOwnerEmail', t.cancelled_owner_email,
    'cancelledAt', t.cancelled_at, 'cancelReason', t.cancel_reason,
    'transferGroupId', t.transfer_group_id
  )
  from public.pos_employee_cash_transfers t
  join public.pos_employee_cash_accounts fa on fa.id = t.from_account_id
  join public.pos_employee_cash_accounts ta on ta.id = t.to_account_id
  where t.id = p_id
$$;
revoke all on function pos_private.cash_fund_transfer_json(uuid) from public;

create or replace function public.pos_cash_fund_transfer_create(
  p_to_account_id uuid,
  p_money_kind text,
  p_amount_dong bigint,
  p_content text default null,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_email text;
  v_stamp jsonb;
  v_from public.pos_employee_cash_accounts%rowtype;
  v_to public.pos_employee_cash_accounts%rowtype;
  v_kind text := upper(trim(coalesce(p_money_kind, '')));
  v_src public.pos_cash_accounts%rowtype;
  v_id uuid;
  v_code text;
  v_content text;
  v_key text := nullif(trim(coalesce(p_idempotency_key, '')), '');
begin
  v_email := pos_private.require_pos_user();
  v_stamp := pos_private.cash_fund_stamp();
  if v_stamp is null then
    raise exception 'Chỉ tài khoản quỹ tiền chính / phụ được chuyển tiền.' using errcode = '42501';
  end if;

  if v_key is not null then
    select id into v_id from public.pos_employee_cash_transfers where idempotency_key = v_key;
    if v_id is not null then
      return jsonb_build_object('ok', true, 'alreadyCreated', true, 'transfer', pos_private.cash_fund_transfer_json(v_id));
    end if;
  end if;

  select * into v_from from pos_private.cash_fund_my_qt();
  select * into v_to from public.pos_employee_cash_accounts
  where id = p_to_account_id and is_active and fund_role is not null;
  if v_to.id is null then
    raise exception 'Không tìm thấy quỹ nhận.' using errcode = '22023';
  end if;
  if v_from.fund_role = v_to.fund_role then
    raise exception 'Chỉ chuyển tiền giữa quỹ chính và quỹ phụ.' using errcode = '22023';
  end if;
  if v_kind not in ('CASH', 'BANK') then
    raise exception 'Chọn Tiền mặt hoặc Ngân hàng.' using errcode = '22023';
  end if;
  if p_amount_dong is null or p_amount_dong <= 0 then
    raise exception 'Số tiền phải lớn hơn 0.' using errcode = '22023';
  end if;

  select * into v_src from public.pos_cash_accounts
  where id = case when v_kind = 'CASH' then v_from.store_cash_account_id else v_from.store_bank_account_id end;
  if v_src.balance_dong < p_amount_dong then
    raise exception 'CASH_FUND_INSUFFICIENT: % không đủ tiền: đang có % đ, cần % đ, thiếu % đ.',
      v_src.name, pos_private.fmt_dong(v_src.balance_dong), pos_private.fmt_dong(p_amount_dong),
      pos_private.fmt_dong(p_amount_dong - v_src.balance_dong)
      using errcode = 'P0001';
  end if;

  v_code := 'CTCT-' || lpad(nextval('public.pos_employee_cash_transfer_code_seq')::text, 6, '0');
  v_content := coalesce(
    nullif(trim(coalesce(p_content, '')), ''),
    'Chuyển ' || case when v_kind = 'CASH' then 'tiền mặt' else 'ngân hàng' end
      || ' từ ' || v_from.name || ' sang ' || v_to.name
  );

  insert into public.pos_employee_cash_transfers (
    code, from_account_id, to_account_id, amount_dong, content, status,
    created_by_email, money_kind, created_session_id, created_owner_email, idempotency_key
  ) values (
    v_code, v_from.id, v_to.id, p_amount_dong, v_content, 'PENDING',
    v_email, v_kind, (v_stamp->>'sessionId')::uuid, v_stamp->>'ownerEmail', v_key
  )
  returning id into v_id;

  insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
  values (
    v_email, 'CASH_FUND_TRANSFER_CREATE', 'employee_cash_transfer', v_id, v_content,
    jsonb_build_object('code', v_code, 'amount', p_amount_dong, 'moneyKind', v_kind,
      'from', v_from.code, 'to', v_to.code, 'owner', v_stamp->>'ownerEmail')
  );

  return jsonb_build_object('ok', true, 'alreadyCreated', false, 'transfer', pos_private.cash_fund_transfer_json(v_id));
end;
$$;

create or replace function public.pos_cash_fund_transfer_confirm(p_transfer_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_email text;
  v_stamp jsonb;
  v_me public.pos_employee_cash_accounts%rowtype;
  v_tr public.pos_employee_cash_transfers%rowtype;
  v_from public.pos_employee_cash_accounts%rowtype;
  v_to public.pos_employee_cash_accounts%rowtype;
  v_src public.pos_cash_accounts%rowtype;
  v_dst_id uuid;
  v_group uuid := gen_random_uuid();
begin
  v_email := pos_private.require_pos_user();
  v_stamp := pos_private.cash_fund_stamp();
  if v_stamp is null then
    raise exception 'Chỉ quỹ nhận được xác nhận chuyển tiền.' using errcode = '42501';
  end if;

  select * into v_tr from public.pos_employee_cash_transfers where id = p_transfer_id for update;
  if v_tr.id is null then
    raise exception 'Không tìm thấy chứng từ chuyển tiền.' using errcode = '22023';
  end if;
  if v_tr.status = 'CONFIRMED' then
    return jsonb_build_object('ok', true, 'alreadyConfirmed', true, 'transfer', pos_private.cash_fund_transfer_json(v_tr.id));
  end if;
  if v_tr.status <> 'PENDING' then
    raise exception 'Chứng từ % đã hủy.', v_tr.code using errcode = '22023';
  end if;

  select * into v_me from pos_private.cash_fund_my_qt();
  if v_me.id is distinct from v_tr.to_account_id then
    raise exception 'Chỉ quỹ nhận được xác nhận chuyển tiền.' using errcode = '42501';
  end if;

  select * into v_from from public.pos_employee_cash_accounts where id = v_tr.from_account_id;
  select * into v_to from public.pos_employee_cash_accounts where id = v_tr.to_account_id;

  select * into v_src from public.pos_cash_accounts
  where id = case when v_tr.money_kind = 'CASH' then v_from.store_cash_account_id else v_from.store_bank_account_id end
  for update;
  v_dst_id := case when v_tr.money_kind = 'CASH' then v_to.store_cash_account_id else v_to.store_bank_account_id end;

  if v_src.balance_dong < v_tr.amount_dong then
    raise exception 'CASH_FUND_INSUFFICIENT: % không đủ tiền để chuyển: đang có % đ, cần % đ, thiếu % đ.',
      v_src.name, pos_private.fmt_dong(v_src.balance_dong), pos_private.fmt_dong(v_tr.amount_dong),
      pos_private.fmt_dong(v_tr.amount_dong - v_src.balance_dong)
      using errcode = 'P0001';
  end if;

  perform pos_private.cash_post(
    v_src.id, 'TRANSFER', 'OUT', v_tr.amount_dong,
    v_tr.code || ' ' || v_tr.content, v_email, now(),
    'cash_fund_transfer', v_tr.id, v_tr.code,
    'pos_employee_cash_transfers:out', v_tr.id, v_group
  );
  perform pos_private.cash_post(
    v_dst_id, 'TRANSFER', 'IN', v_tr.amount_dong,
    v_tr.code || ' ' || v_tr.content, v_email, now(),
    'cash_fund_transfer', v_tr.id, v_tr.code,
    'pos_employee_cash_transfers:in', v_tr.id, v_group
  );

  update public.pos_employee_cash_transfers
  set status = 'CONFIRMED',
      confirmed_by_email = v_email,
      confirmed_at = now(),
      transfer_group_id = v_group,
      confirmed_session_id = (v_stamp->>'sessionId')::uuid,
      confirmed_owner_email = v_stamp->>'ownerEmail'
  where id = v_tr.id;

  insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
  values (
    v_email, 'CASH_FUND_TRANSFER_CONFIRM', 'employee_cash_transfer', v_tr.id, v_tr.content,
    jsonb_build_object('code', v_tr.code, 'amount', v_tr.amount_dong, 'moneyKind', v_tr.money_kind,
      'owner', v_stamp->>'ownerEmail', 'transferGroupId', v_group)
  );

  return jsonb_build_object('ok', true, 'alreadyConfirmed', false, 'transfer', pos_private.cash_fund_transfer_json(v_tr.id));
end;
$$;

create or replace function public.pos_cash_fund_transfer_cancel(p_transfer_id uuid, p_reason text default null)
returns jsonb
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_email text;
  v_stamp jsonb;
  v_me public.pos_employee_cash_accounts%rowtype;
  v_tr public.pos_employee_cash_transfers%rowtype;
begin
  v_email := pos_private.require_pos_user();
  v_stamp := pos_private.cash_fund_stamp();

  select * into v_tr from public.pos_employee_cash_transfers where id = p_transfer_id for update;
  if v_tr.id is null then
    raise exception 'Không tìm thấy chứng từ chuyển tiền.' using errcode = '22023';
  end if;
  if v_tr.status <> 'PENDING' then
    raise exception 'Chứng từ % không còn chờ xác nhận.', v_tr.code using errcode = '22023';
  end if;

  select * into v_me from pos_private.cash_fund_my_qt();
  if not public.tlkv_is_admin()
     and v_me.id is distinct from v_tr.from_account_id
     and v_me.id is distinct from v_tr.to_account_id then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  update public.pos_employee_cash_transfers
  set status = 'CANCELLED',
      cancelled_by_email = v_email,
      cancelled_at = now(),
      cancel_reason = nullif(trim(coalesce(p_reason, '')), ''),
      cancelled_owner_email = v_stamp->>'ownerEmail'
  where id = v_tr.id;

  insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
  values (
    v_email, 'CASH_FUND_TRANSFER_CANCEL', 'employee_cash_transfer', v_tr.id,
    coalesce(nullif(trim(coalesce(p_reason, '')), ''), 'Hủy chuyển tiền'),
    jsonb_build_object('code', v_tr.code, 'owner', v_stamp->>'ownerEmail')
  );

  return jsonb_build_object('ok', true, 'transfer', pos_private.cash_fund_transfer_json(v_tr.id));
end;
$$;

create or replace function public.pos_cash_fund_transfer_list(
  p_status text default null,
  p_limit integer default 20,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
set row_security = off
as $$
declare
  v_me public.pos_employee_cash_accounts%rowtype;
  v_admin boolean := public.tlkv_can_admin_read();
  v_status text := nullif(upper(trim(coalesce(p_status, ''))), '');
  v_limit int := greatest(1, least(coalesce(p_limit, 20), 100));
  v_offset int := greatest(0, coalesce(p_offset, 0));
  v_total int;
  v_items jsonb;
begin
  perform pos_private.require_pos_user();
  select * into v_me from pos_private.cash_fund_my_qt();
  if v_me.id is null and not v_admin then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  select count(*)::int into v_total
  from public.pos_employee_cash_transfers t
  join public.pos_employee_cash_accounts fa on fa.id = t.from_account_id
  join public.pos_employee_cash_accounts ta on ta.id = t.to_account_id
  where fa.fund_role is not null and ta.fund_role is not null
    and (v_status is null or t.status = v_status)
    and (v_admin or t.from_account_id = v_me.id or t.to_account_id = v_me.id);

  select coalesce(jsonb_agg(
    pos_private.cash_fund_transfer_json(x.id) || jsonb_build_object(
      'canConfirm', x.status = 'PENDING' and x.to_account_id = v_me.id,
      'canCancel', x.status = 'PENDING' and (public.tlkv_is_admin() or x.from_account_id = v_me.id or x.to_account_id = v_me.id)
    )
    order by x.created_at desc
  ), '[]'::jsonb)
  into v_items
  from (
    select t.id, t.status, t.from_account_id, t.to_account_id, t.created_at
    from public.pos_employee_cash_transfers t
    join public.pos_employee_cash_accounts fa on fa.id = t.from_account_id
    join public.pos_employee_cash_accounts ta on ta.id = t.to_account_id
    where fa.fund_role is not null and ta.fund_role is not null
      and (v_status is null or t.status = v_status)
      and (v_admin or t.from_account_id = v_me.id or t.to_account_id = v_me.id)
    order by t.created_at desc
    limit v_limit offset v_offset
  ) x;

  return jsonb_build_object('items', v_items, 'total', v_total, 'limit', v_limit, 'offset', v_offset);
end;
$$;

create or replace function public.pos_cash_fund_accounts()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
set row_security = off
as $$
declare
  v_items jsonb;
begin
  perform pos_private.require_pos_user();
  if (select id from pos_private.cash_fund_my_qt()) is null and not public.tlkv_can_admin_read() then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', a.id, 'code', a.code, 'name', a.name, 'fundRole', a.fund_role,
    'loginEmail', s.email,
    'cashAccountCode', c.code, 'cashBalanceDong', c.balance_dong,
    'bankAccountCode', b.code, 'bankBalanceDong', b.balance_dong,
    'activeSession', pos_private.cash_fund_session_json(
      (select x from public.pos_cash_fund_sessions x where x.qt_account_id = a.id and x.status = 'ACTIVE')
    )
  ) order by case when a.fund_role = 'MAIN' then 0 else 1 end, a.code), '[]'::jsonb)
  into v_items
  from public.pos_employee_cash_accounts a
  join public.pos_staff s on s.id = a.staff_id
  join public.pos_cash_accounts c on c.id = a.store_cash_account_id
  join public.pos_cash_accounts b on b.id = a.store_bank_account_id
  where a.fund_role is not null and a.is_active;
  return jsonb_build_object('items', v_items);
end;
$$;

-- ============================================================
-- 9. Ca / lịch sử phiên / báo cáo
-- ============================================================
create or replace function pos_private.cash_fund_resolve_qt(p_qt_account_id uuid)
returns public.pos_employee_cash_accounts
language plpgsql
stable
security definer
set search_path = public
set row_security = off
as $$
declare
  v_me public.pos_employee_cash_accounts%rowtype;
  v_row public.pos_employee_cash_accounts%rowtype;
begin
  select * into v_me from pos_private.cash_fund_my_qt();
  if v_me.id is not null then
    return v_me;
  end if;
  if not public.tlkv_can_admin_read() then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  if p_qt_account_id is null then
    select * into v_row from public.pos_employee_cash_accounts where fund_role = 'MAIN' and is_active;
  else
    select * into v_row from public.pos_employee_cash_accounts where id = p_qt_account_id and fund_role is not null;
  end if;
  if v_row.id is null then
    raise exception 'Không tìm thấy quỹ tiền.' using errcode = '22023';
  end if;
  return v_row;
end;
$$;
revoke all on function pos_private.cash_fund_resolve_qt(uuid) from public;

create or replace function pos_private.cash_fund_balance_at(p_account_id uuid, p_at timestamptz)
returns bigint
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select l.balance_after_dong from public.pos_cash_ledger l
     where l.account_id = p_account_id and l.occurred_at < p_at
     order by l.occurred_at desc, l.created_at desc limit 1),
    (select l.balance_before_dong from public.pos_cash_ledger l
     where l.account_id = p_account_id and l.occurred_at >= p_at
     order by l.occurred_at, l.created_at limit 1),
    (select a.balance_dong from public.pos_cash_accounts a where a.id = p_account_id),
    0
  )
$$;
revoke all on function pos_private.cash_fund_balance_at(uuid, timestamptz) from public;

create or replace function public.pos_cash_fund_shift(
  p_session_id uuid default null,
  p_limit integer default 20,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
set row_security = off
as $$
declare
  v_me public.pos_employee_cash_accounts%rowtype;
  v_qt public.pos_employee_cash_accounts%rowtype;
  v_s public.pos_cash_fund_sessions%rowtype;
  v_from timestamptz;
  v_to timestamptz;
  v_limit int := greatest(1, least(coalesce(p_limit, 20), 100));
  v_offset int := greatest(0, coalesce(p_offset, 0));
  v_kpi jsonb := '{}'::jsonb;
  v_rows jsonb;
  v_total int;
  r record;
begin
  perform pos_private.require_pos_user();
  select * into v_me from pos_private.cash_fund_my_qt();

  if p_session_id is not null then
    select * into v_s from public.pos_cash_fund_sessions where id = p_session_id;
    if v_s.id is null then
      raise exception 'Không tìm thấy phiên.' using errcode = '22023';
    end if;
    if v_me.id is not null and v_s.qt_account_id <> v_me.id then
      raise exception 'Forbidden' using errcode = '42501';
    end if;
    if v_me.id is null and not public.tlkv_can_admin_read() then
      raise exception 'Forbidden' using errcode = '42501';
    end if;
  else
    if v_me.id is null then
      raise exception 'Chọn phiên cần xem.' using errcode = '22023';
    end if;
    select * into v_s from public.pos_cash_fund_sessions
    where qt_account_id = v_me.id
    order by (status = 'ACTIVE') desc, opened_at desc
    limit 1;
    if v_s.id is null then
      return jsonb_build_object('session', null);
    end if;
  end if;

  select * into v_qt from public.pos_employee_cash_accounts where id = v_s.qt_account_id;
  v_from := v_s.opened_at;
  v_to := coalesce(v_s.closed_at, now());

  for r in
    select k.kind, k.account_id
    from (values ('cash', v_qt.store_cash_account_id), ('bank', v_qt.store_bank_account_id)) as k(kind, account_id)
  loop
    v_kpi := v_kpi || jsonb_build_object(r.kind, (
      select jsonb_build_object(
        'accountCode', (select code from public.pos_cash_accounts where id = r.account_id),
        'openingDong', pos_private.cash_fund_balance_at(r.account_id, v_from),
        'inDong', coalesce(sum(l.amount_dong) filter (where l.direction = 'IN' and l.txn_type <> 'TRANSFER'), 0),
        'outDong', coalesce(sum(l.amount_dong) filter (where l.direction = 'OUT' and l.txn_type <> 'TRANSFER'), 0),
        'transferInDong', coalesce(sum(l.amount_dong) filter (where l.direction = 'IN' and l.txn_type = 'TRANSFER'), 0),
        'transferOutDong', coalesce(sum(l.amount_dong) filter (where l.direction = 'OUT' and l.txn_type = 'TRANSFER'), 0),
        'closingDong', pos_private.cash_fund_balance_at(r.account_id, v_from)
          + coalesce(sum(case when l.direction = 'IN' then l.amount_dong else -l.amount_dong end), 0)
      )
      from public.pos_cash_ledger l
      where l.account_id = r.account_id and l.occurred_at >= v_from and l.occurred_at < v_to
    ));
  end loop;

  select count(*)::int into v_total
  from public.pos_cash_ledger l
  where l.account_id in (v_qt.store_cash_account_id, v_qt.store_bank_account_id)
    and l.occurred_at >= v_from and l.occurred_at < v_to;

  select coalesce(jsonb_agg(row_to_json(t)::jsonb order by t."occurredAt" desc), '[]'::jsonb)
  into v_rows
  from (
    select l.id, l.occurred_at as "occurredAt", l.txn_type as "txnType", l.direction,
      l.amount_dong as "amountDong", l.balance_after_dong as "balanceAfterDong",
      a.account_type as "moneyKind", a.code as "accountCode",
      l.content, l.reference_code as "referenceCode",
      l.actor_email as "actorEmail", l.fund_owner_email as "ownerEmail"
    from public.pos_cash_ledger l
    join public.pos_cash_accounts a on a.id = l.account_id
    where l.account_id in (v_qt.store_cash_account_id, v_qt.store_bank_account_id)
      and l.occurred_at >= v_from and l.occurred_at < v_to
    order by l.occurred_at desc, l.created_at desc
    limit v_limit offset v_offset
  ) t;

  return jsonb_build_object(
    'session', pos_private.cash_fund_session_json(v_s),
    'kpi', v_kpi,
    'rows', v_rows,
    'total', v_total,
    'limit', v_limit,
    'offset', v_offset
  );
end;
$$;

create or replace function public.pos_cash_fund_session_list(
  p_qt_account_id uuid default null,
  p_from date default null,
  p_to date default null,
  p_limit integer default 10,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
set row_security = off
as $$
declare
  v_qt public.pos_employee_cash_accounts%rowtype;
  v_all boolean := false;
  v_limit int := greatest(1, least(coalesce(p_limit, 10), 100));
  v_offset int := greatest(0, coalesce(p_offset, 0));
  v_from timestamptz := case when p_from is null then null else (p_from::timestamp at time zone 'Asia/Ho_Chi_Minh') end;
  v_to timestamptz := case when p_to is null then null else ((p_to + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh') end;
  v_total int;
  v_items jsonb;
begin
  perform pos_private.require_pos_user();
  if (select id from pos_private.cash_fund_my_qt()) is null and public.tlkv_can_admin_read() and p_qt_account_id is null then
    v_all := true;
  else
    v_qt := pos_private.cash_fund_resolve_qt(p_qt_account_id);
  end if;

  select count(*)::int into v_total
  from public.pos_cash_fund_sessions s
  where (v_all or s.qt_account_id = v_qt.id)
    and (v_from is null or s.opened_at >= v_from)
    and (v_to is null or s.opened_at < v_to);

  select coalesce(jsonb_agg(pos_private.cash_fund_session_json(x) order by x.opened_at desc), '[]'::jsonb)
  into v_items
  from (
    select s.* from public.pos_cash_fund_sessions s
    where (v_all or s.qt_account_id = v_qt.id)
      and (v_from is null or s.opened_at >= v_from)
      and (v_to is null or s.opened_at < v_to)
    order by s.opened_at desc
    limit v_limit offset v_offset
  ) x;

  return jsonb_build_object('items', v_items, 'total', v_total, 'limit', v_limit, 'offset', v_offset);
end;
$$;

create or replace function public.pos_cash_fund_report(
  p_qt_account_id uuid default null,
  p_from date default null,
  p_to date default null,
  p_limit integer default 20,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
set row_security = off
as $$
declare
  v_qt public.pos_employee_cash_accounts%rowtype;
  v_today date := (timezone('Asia/Ho_Chi_Minh', now()))::date;
  v_from_d date := coalesce(p_from, (timezone('Asia/Ho_Chi_Minh', now()))::date);
  v_to_d date := coalesce(p_to, coalesce(p_from, (timezone('Asia/Ho_Chi_Minh', now()))::date));
  v_from timestamptz;
  v_to timestamptz;
  v_limit int := greatest(1, least(coalesce(p_limit, 20), 100));
  v_offset int := greatest(0, coalesce(p_offset, 0));
  v_cash public.pos_cash_accounts%rowtype;
  v_bank public.pos_cash_accounts%rowtype;
  v_sum jsonb;
  v_days jsonb;
  v_rows jsonb;
  v_total int;
begin
  perform pos_private.require_pos_user();
  v_qt := pos_private.cash_fund_resolve_qt(p_qt_account_id);
  if v_to_d < v_from_d then
    raise exception 'Khoảng ngày không hợp lệ.' using errcode = '22023';
  end if;
  v_from := v_from_d::timestamp at time zone 'Asia/Ho_Chi_Minh';
  v_to := (v_to_d + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh';

  select * into v_cash from public.pos_cash_accounts where id = v_qt.store_cash_account_id;
  select * into v_bank from public.pos_cash_accounts where id = v_qt.store_bank_account_id;

  select jsonb_build_object(
    'inCashDong', coalesce(sum(l.amount_dong) filter (where l.direction = 'IN' and l.account_id = v_cash.id), 0),
    'inBankDong', coalesce(sum(l.amount_dong) filter (where l.direction = 'IN' and l.account_id = v_bank.id), 0),
    'outCashDong', coalesce(sum(l.amount_dong) filter (where l.direction = 'OUT' and l.account_id = v_cash.id), 0),
    'outBankDong', coalesce(sum(l.amount_dong) filter (where l.direction = 'OUT' and l.account_id = v_bank.id), 0),
    'inCount', count(*) filter (where l.direction = 'IN'),
    'outCount', count(*) filter (where l.direction = 'OUT')
  )
  into v_sum
  from public.pos_cash_ledger l
  where l.account_id in (v_cash.id, v_bank.id)
    and l.txn_type <> 'TRANSFER'
    and l.occurred_at >= v_from and l.occurred_at < v_to;

  select coalesce(jsonb_agg(jsonb_build_object('date', d.day::text, 'inDong', d.in_dong, 'outDong', d.out_dong) order by d.day), '[]'::jsonb)
  into v_days
  from (
    select g.day::date as day,
      coalesce(sum(l.amount_dong) filter (where l.direction = 'IN'), 0) as in_dong,
      coalesce(sum(l.amount_dong) filter (where l.direction = 'OUT'), 0) as out_dong
    from generate_series(v_from_d, v_to_d, interval '1 day') g(day)
    left join public.pos_cash_ledger l
      on l.account_id in (v_cash.id, v_bank.id)
     and l.txn_type <> 'TRANSFER'
     and (timezone('Asia/Ho_Chi_Minh', l.occurred_at))::date = g.day::date
    group by g.day
  ) d;

  select count(*)::int into v_total
  from public.pos_cash_ledger l
  where l.account_id in (v_cash.id, v_bank.id)
    and l.txn_type <> 'TRANSFER'
    and l.occurred_at >= v_from and l.occurred_at < v_to;

  select coalesce(jsonb_agg(row_to_json(t)::jsonb order by t."occurredAt" desc), '[]'::jsonb)
  into v_rows
  from (
    select l.id, l.occurred_at as "occurredAt", l.txn_type as "txnType", l.direction,
      l.amount_dong as "amountDong", a.account_type as "moneyKind", a.code as "accountCode",
      l.content, l.reference_code as "referenceCode",
      l.actor_email as "actorEmail", l.fund_owner_email as "ownerEmail"
    from public.pos_cash_ledger l
    join public.pos_cash_accounts a on a.id = l.account_id
    where l.account_id in (v_cash.id, v_bank.id)
      and l.txn_type <> 'TRANSFER'
      and l.occurred_at >= v_from and l.occurred_at < v_to
    order by l.occurred_at desc, l.created_at desc
    limit v_limit offset v_offset
  ) t;

  return jsonb_build_object(
    'qtAccount', jsonb_build_object('id', v_qt.id, 'code', v_qt.code, 'name', v_qt.name, 'fundRole', v_qt.fund_role),
    'from', v_from_d::text,
    'to', v_to_d::text,
    'isToday', v_from_d = v_today and v_to_d = v_today,
    'balance', jsonb_build_object(
      'cashDong', v_cash.balance_dong,
      'bankDong', v_bank.balance_dong,
      'totalDong', v_cash.balance_dong + v_bank.balance_dong
    ),
    'summary', v_sum,
    'days', v_days,
    'rows', v_rows,
    'total', v_total,
    'limit', v_limit,
    'offset', v_offset
  );
end;
$$;

-- ============================================================
-- 10. Lệch tồn (admin)
-- ============================================================
create or replace function public.pos_cash_fund_discrepancy_badge()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
set row_security = off
as $$
begin
  perform pos_private.require_pos_user();
  if not public.tlkv_can_admin_read() then
    return jsonb_build_object('unseen', 0, 'open', 0);
  end if;
  return (
    select jsonb_build_object(
      'unseen', count(*) filter (where admin_seen_at is null),
      'open', count(*)
    )
    from public.pos_cash_fund_discrepancies
    where status = 'OPEN'
  );
end;
$$;

create or replace function public.pos_cash_fund_discrepancy_mark_seen()
returns jsonb
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_n int;
begin
  perform pos_private.require_admin_reader();
  update public.pos_cash_fund_discrepancies
  set admin_seen_at = now()
  where status = 'OPEN' and admin_seen_at is null;
  get diagnostics v_n = row_count;
  return jsonb_build_object('ok', true, 'marked', v_n);
end;
$$;

create or replace function public.pos_cash_fund_discrepancy_list(
  p_status text default 'OPEN',
  p_from date default null,
  p_to date default null,
  p_owner_email text default null,
  p_limit integer default 10,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
set row_security = off
as $$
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
  where d.status = v_status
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
      d.resolution_type as "resolutionType", d.resolution_reason as "resolutionReason",
      d.resolved_by_email as "resolvedByEmail", d.resolved_at as "resolvedAt",
      a.code as "qtAccountCode", a.name as "qtAccountName"
    from public.pos_cash_fund_discrepancies d
    join public.pos_employee_cash_accounts a on a.id = d.qt_account_id
    where d.status = v_status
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
$$;

create or replace function public.pos_cash_fund_discrepancy_resolve(
  p_id uuid,
  p_resolution_type text,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_email text;
  v_type text := upper(trim(coalesce(p_resolution_type, '')));
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_row public.pos_cash_fund_discrepancies%rowtype;
begin
  v_email := pos_private.require_admin();
  if v_type not in ('COUNTED_OK', 'MISSING_IN_OUT', 'OTHER') then
    raise exception 'Chọn cách giải quyết.' using errcode = '22023';
  end if;
  if v_type <> 'COUNTED_OK' and v_reason is null then
    raise exception 'Nhập lý do để hoàn tất.' using errcode = '22023';
  end if;

  select * into v_row from public.pos_cash_fund_discrepancies where id = p_id for update;
  if v_row.id is null then
    raise exception 'Không tìm thấy phiếu lệch.' using errcode = '22023';
  end if;
  if v_row.status = 'RESOLVED' then
    return jsonb_build_object('ok', true, 'alreadyResolved', true, 'code', v_row.code);
  end if;

  update public.pos_cash_fund_discrepancies
  set status = 'RESOLVED',
      resolution_type = v_type,
      resolution_reason = v_reason,
      resolved_by_email = v_email,
      resolved_at = now(),
      admin_seen_at = coalesce(admin_seen_at, now())
  where id = v_row.id;

  insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
  values (
    v_email, 'CASH_FUND_DISCREPANCY_RESOLVE', 'cash_fund_discrepancy', v_row.id,
    coalesce(v_reason, 'Đã đếm đủ tiền'),
    jsonb_build_object('code', v_row.code, 'type', v_type,
      'diffCash', v_row.diff_cash_dong, 'diffBank', v_row.diff_bank_dong, 'owner', v_row.owner_email)
  );

  return jsonb_build_object('ok', true, 'alreadyResolved', false, 'code', v_row.code);
end;
$$;

-- ============================================================
-- 11. EXECUTE grants
-- ============================================================
do $$
declare
  f text;
begin
  foreach f in array array[
    'public.pos_cash_fund_my_state()',
    'public.pos_cash_fund_owner_options()',
    'public.pos_cash_fund_open_session(bigint, bigint, bigint, bigint, uuid)',
    'public.pos_cash_fund_close_session(text)',
    'public.pos_cash_fund_transfer_create(uuid, text, bigint, text, text)',
    'public.pos_cash_fund_transfer_confirm(uuid)',
    'public.pos_cash_fund_transfer_cancel(uuid, text)',
    'public.pos_cash_fund_transfer_list(text, integer, integer)',
    'public.pos_cash_fund_accounts()',
    'public.pos_cash_fund_shift(uuid, integer, integer)',
    'public.pos_cash_fund_session_list(uuid, date, date, integer, integer)',
    'public.pos_cash_fund_report(uuid, date, date, integer, integer)',
    'public.pos_cash_fund_discrepancy_badge()',
    'public.pos_cash_fund_discrepancy_mark_seen()',
    'public.pos_cash_fund_discrepancy_list(text, date, date, text, integer, integer)',
    'public.pos_cash_fund_discrepancy_resolve(uuid, text, text)'
  ] loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
