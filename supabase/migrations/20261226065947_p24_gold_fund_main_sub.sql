-- P24 — Quỹ vàng chính / phụ, phiên kiểm kê, lệch tồn, chuyển vàng 2 bước.
-- Sổ: docs/pos-big-update/P24-00-GOLD-FUND-MAIN-SUB.md
-- Backup: tlkv_backup_20261110.*__p24
-- Expand-only. Bảng mới RPC-only.

alter table public.pos_employee_gold_accounts
  add column if not exists fund_role text;

alter table public.pos_employee_gold_accounts
  drop constraint if exists pos_employee_gold_accounts_fund_role_chk;
alter table public.pos_employee_gold_accounts
  add constraint pos_employee_gold_accounts_fund_role_chk check (
    fund_role is null or fund_role in ('MAIN', 'SUB')
  );

create unique index if not exists pos_employee_gold_accounts_one_main
  on public.pos_employee_gold_accounts (fund_role)
  where fund_role = 'MAIN' and is_active;

update public.pos_employee_gold_accounts
set fund_role = 'MAIN', updated_at = now()
where code = 'QV-000002' and is_active;

create table if not exists public.pos_gold_fund_sessions (
  id uuid primary key default gen_random_uuid(),
  branch_id uuid not null default '00000000-0000-0000-0000-000000000001'::uuid
    references public.pos_branches(id) on delete restrict,
  gold_account_id uuid not null references public.pos_employee_gold_accounts(id) on delete restrict,
  fund_role text not null check (fund_role in ('MAIN', 'SUB')),
  login_email text not null,
  auth_session_id uuid,
  parent_session_id uuid references public.pos_gold_fund_sessions(id) on delete restrict,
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
  yesterday_jewelry integer not null default 0,
  yesterday_investment integer not null default 0,
  yesterday_other integer not null default 0,
  system_jewelry integer not null default 0,
  system_investment integer not null default 0,
  system_other integer not null default 0,
  counted_jewelry integer,
  counted_investment integer,
  counted_other integer,
  diff_jewelry integer not null default 0,
  diff_investment integer not null default 0,
  diff_other integer not null default 0,
  created_at timestamptz not null default now(),
  constraint pos_gold_fund_sessions_sub_parent check ((fund_role = 'SUB') = (parent_session_id is not null)),
  constraint pos_gold_fund_sessions_closed check ((status = 'CLOSED') = (closed_at is not null))
);

create unique index if not exists pos_gold_fund_sessions_one_active
  on public.pos_gold_fund_sessions (gold_account_id) where status = 'ACTIVE';
create index if not exists pos_gold_fund_sessions_account_opened_idx
  on public.pos_gold_fund_sessions (gold_account_id, opened_at desc);
create index if not exists pos_gold_fund_sessions_parent_idx
  on public.pos_gold_fund_sessions (parent_session_id);

create sequence if not exists public.pos_gold_fund_discrepancy_code_seq;

create table if not exists public.pos_gold_fund_discrepancies (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  branch_id uuid not null default '00000000-0000-0000-0000-000000000001'::uuid
    references public.pos_branches(id) on delete restrict,
  session_id uuid not null unique references public.pos_gold_fund_sessions(id) on delete restrict,
  gold_account_id uuid not null references public.pos_employee_gold_accounts(id) on delete restrict,
  login_email text not null,
  owner_email text not null,
  owner_name text,
  session_opened_at timestamptz not null,
  system_jewelry integer not null,
  system_investment integer not null,
  system_other integer not null,
  counted_jewelry integer not null,
  counted_investment integer not null,
  counted_other integer not null,
  diff_jewelry integer not null,
  diff_investment integer not null,
  diff_other integer not null,
  status text not null default 'OPEN' check (status in ('OPEN', 'RESOLVED')),
  admin_seen_at timestamptz,
  resolution_type text check (
    resolution_type is null or resolution_type in ('COUNTED_OK', 'MISSING_IN_OUT', 'OTHER')
  ),
  resolution_reason text,
  resolved_by_email text,
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  constraint pos_gold_fund_discrepancies_nonzero check (
    diff_jewelry <> 0 or diff_investment <> 0 or diff_other <> 0
  ),
  constraint pos_gold_fund_discrepancies_resolution check (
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

create index if not exists pos_gold_fund_discrepancies_status_idx
  on public.pos_gold_fund_discrepancies (status, session_opened_at desc);

create sequence if not exists public.pos_gold_fund_transfer_code_seq;

create table if not exists public.pos_gold_fund_transfers (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  branch_id uuid not null default '00000000-0000-0000-0000-000000000001'::uuid
    references public.pos_branches(id) on delete restrict,
  from_account_id uuid not null references public.pos_employee_gold_accounts(id) on delete restrict,
  to_account_id uuid not null references public.pos_employee_gold_accounts(id) on delete restrict,
  sku_id uuid not null references public.pos_skus(id) on delete restrict,
  quantity integer not null check (quantity > 0),
  content text not null,
  status text not null default 'PENDING' check (status in ('PENDING', 'CONFIRMED', 'CANCELLED')),
  created_by_email text not null,
  created_session_id uuid references public.pos_gold_fund_sessions(id) on delete restrict,
  confirmed_by_email text,
  confirmed_at timestamptz,
  cancelled_by_email text,
  cancelled_at timestamptz,
  transfer_group_id uuid,
  created_at timestamptz not null default now(),
  constraint pos_gold_fund_transfers_diff_accounts check (from_account_id <> to_account_id)
);

create index if not exists pos_gold_fund_transfers_status_idx
  on public.pos_gold_fund_transfers (status, created_at desc);

-- §32.1: RPC-only, không expose authenticated/anon.
revoke all on public.pos_gold_fund_sessions from anon, authenticated;
revoke all on public.pos_gold_fund_discrepancies from anon, authenticated;
revoke all on public.pos_gold_fund_transfers from anon, authenticated;
grant select, insert, update, delete on public.pos_gold_fund_sessions to service_role;
grant select, insert, update, delete on public.pos_gold_fund_discrepancies to service_role;
grant select, insert, update, delete on public.pos_gold_fund_transfers to service_role;
alter table public.pos_gold_fund_sessions enable row level security;
alter table public.pos_gold_fund_discrepancies enable row level security;
alter table public.pos_gold_fund_transfers enable row level security;
revoke all on sequence public.pos_gold_fund_discrepancy_code_seq from anon, authenticated;
revoke all on sequence public.pos_gold_fund_transfer_code_seq from anon, authenticated;
grant usage, select on sequence public.pos_gold_fund_discrepancy_code_seq to service_role;
grant usage, select on sequence public.pos_gold_fund_transfer_code_seq to service_role;

-- ============================================================
-- Helpers
-- ============================================================
create or replace function pos_private.gold_fund_group(p_sku_id uuid)
returns text
language sql
stable
security definer
set search_path to 'public'
set row_security to 'off'
as $$
  select case
    when p.metal_class in ('GOLD_JEWELRY', 'SILVER_JEWELRY') then 'JEWELRY'
    when p.metal_class in ('GOLD_INVESTMENT', 'SILVER_INVESTMENT') then 'INVESTMENT'
    else 'OTHER'
  end
  from public.pos_skus sk
  left join public.products p on p.id = sk.catalog_product_id
  where sk.id = p_sku_id
$$;

create or replace function pos_private.gold_fund_my_account()
returns public.pos_employee_gold_accounts
language plpgsql
stable
security definer
set search_path to 'public'
set row_security to 'off'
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
    and lower(s.email) = lower(v_email)
  limit 1;
  return v_row;
end;
$$;

create or replace function pos_private.gold_fund_reconcile()
returns void
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $$
begin
  update public.pos_gold_fund_sessions s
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

  update public.pos_gold_fund_sessions s
  set status = 'CLOSED', closed_at = now(), close_reason = 'main_closed'
  where s.status = 'ACTIVE'
    and s.fund_role = 'SUB'
    and exists (
      select 1 from public.pos_gold_fund_sessions p
      where p.id = s.parent_session_id and p.status = 'CLOSED'
    );
end;
$$;

create or replace function pos_private.gold_fund_active_main_session()
returns public.pos_gold_fund_sessions
language plpgsql
stable
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare
  v_row public.pos_gold_fund_sessions%rowtype;
begin
  select s.* into v_row
  from public.pos_gold_fund_sessions s
  join public.pos_employee_gold_accounts a on a.id = s.gold_account_id
  where a.fund_role = 'MAIN' and a.is_active and s.status = 'ACTIVE'
  order by s.opened_at desc
  limit 1;
  return v_row;
end;
$$;

create or replace function pos_private.gold_fund_ensure_sub_session(
  p_account public.pos_employee_gold_accounts,
  p_main public.pos_gold_fund_sessions
)
returns public.pos_gold_fund_sessions
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare
  v_sid uuid := pos_private.current_auth_session_id();
  v_row public.pos_gold_fund_sessions%rowtype;
  v_email text := public.tlkv_current_email();
begin
  select * into v_row
  from public.pos_gold_fund_sessions
  where gold_account_id = p_account.id and status = 'ACTIVE'
  for update;

  if v_row.id is not null
     and v_row.parent_session_id = p_main.id
     and (v_sid is null or v_row.auth_session_id is not distinct from v_sid) then
    return v_row;
  end if;

  if v_row.id is not null then
    update public.pos_gold_fund_sessions
    set status = 'CLOSED', closed_at = now(), close_reason = 'relogin'
    where id = v_row.id;
  end if;

  insert into public.pos_gold_fund_sessions (
    gold_account_id, fund_role, login_email, auth_session_id, parent_session_id,
    owner_staff_id, owner_email, owner_name, status
  ) values (
    p_account.id, 'SUB', v_email, v_sid, p_main.id,
    p_main.owner_staff_id, p_main.owner_email, p_main.owner_name, 'ACTIVE'
  )
  returning * into v_row;
  return v_row;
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
      and status = 'ACTIVE'
      and (v_sid is null or auth_session_id is not distinct from v_sid);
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
    'goldAccountId', v_acc.id
  );
end;
$$;

create or replace function pos_private.gold_fund_slip_email()
returns text
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_owner text := nullif(current_setting('tlkv.gold_fund_owner_email', true), '');
begin
  if v_owner is not null then
    return v_owner;
  end if;
  return public.tlkv_current_email();
end;
$$;

create or replace function pos_private.gold_fund_guard()
returns void
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $$
begin
  if pos_private.gold_fund_my_account() is not null
     and (pos_private.gold_fund_my_account()).id is not null then
    perform pos_private.gold_fund_stamp();
  end if;
end;
$$;

create or replace function pos_private.gold_fund_sku_close(p_account_id uuid, p_before timestamptz)
returns table(sku_id uuid, qty integer)
language plpgsql
stable
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare
  r record;
  v_sku uuid;
  v_running integer := 0;
  v_started boolean := false;
begin
  for r in
    select l.sku_id, l.qty_before, l.qty_after, l.occurred_at, l.created_at, l.id
    from public.pos_employee_gold_ledger l
    where l.account_id = p_account_id
      and l.occurred_at < p_before
    order by l.sku_id, l.occurred_at, l.created_at, l.id
  loop
    if v_sku is distinct from r.sku_id then
      if v_started then
        sku_id := v_sku;
        qty := v_running;
        return next;
      end if;
      v_sku := r.sku_id;
      v_running := 0;
      v_started := true;
    end if;
    if r.qty_before = v_running then
      v_running := r.qty_after;
    elsif r.qty_after = v_running then
      null;
    else
      v_running := r.qty_after;
    end if;
  end loop;
  if v_started then
    sku_id := v_sku;
    qty := v_running;
    return next;
  end if;
end;
$$;

create or replace function pos_private.gold_fund_group_totals(p_account_id uuid, p_yesterday boolean)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare
  v_before timestamptz := (date_trunc('day', timezone('Asia/Ho_Chi_Minh', now())) at time zone 'Asia/Ho_Chi_Minh');
  v_jewelry integer := 0;
  v_investment integer := 0;
  v_other integer := 0;
begin
  if p_yesterday then
    select
      coalesce(sum(c.qty) filter (where pos_private.gold_fund_group(c.sku_id) = 'JEWELRY'), 0),
      coalesce(sum(c.qty) filter (where pos_private.gold_fund_group(c.sku_id) = 'INVESTMENT'), 0),
      coalesce(sum(c.qty) filter (where pos_private.gold_fund_group(c.sku_id) = 'OTHER'), 0)
    into v_jewelry, v_investment, v_other
    from pos_private.gold_fund_sku_close(p_account_id, v_before) c
    where c.qty <> 0;
  else
    select
      coalesce(sum(st.quantity) filter (where pos_private.gold_fund_group(st.sku_id) = 'JEWELRY'), 0),
      coalesce(sum(st.quantity) filter (where pos_private.gold_fund_group(st.sku_id) = 'INVESTMENT'), 0),
      coalesce(sum(st.quantity) filter (where pos_private.gold_fund_group(st.sku_id) = 'OTHER'), 0)
    into v_jewelry, v_investment, v_other
    from public.pos_employee_gold_stock st
    where st.account_id = p_account_id and st.quantity <> 0;
  end if;

  return jsonb_build_object(
    'jewelry', v_jewelry,
    'investment', v_investment,
    'other', v_other,
    'total', v_jewelry + v_investment + v_other
  );
end;
$$;

-- ============================================================
-- Public RPCs
-- ============================================================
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
begin
  perform pos_private.require_pos_user();
  perform pos_private.gold_fund_reconcile();
  v_acc := pos_private.gold_fund_my_account();
  if v_acc.id is null then
    return jsonb_build_object('flagOn', pos_private.employee_fund_flag_on(), 'role', null);
  end if;

  v_main := pos_private.gold_fund_active_main_session();
  select * into v_own
  from public.pos_gold_fund_sessions
  where gold_account_id = v_acc.id
    and status = 'ACTIVE'
    and (v_sid is null or auth_session_id is not distinct from v_sid);

  if v_acc.fund_role = 'MAIN' then
    v_yesterday := pos_private.gold_fund_group_totals(v_acc.id, true);
    v_system := pos_private.gold_fund_group_totals(v_acc.id, false);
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
    'openDiscrepancies', coalesce(v_open, '[]'::jsonb),
    'mySession', case when v_own.id is null then null else jsonb_build_object(
      'id', v_own.id, 'ownerEmail', v_own.owner_email, 'ownerName', v_own.owner_name, 'openedAt', v_own.opened_at
    ) end
  );
end;
$$;

create or replace function public.pos_gold_fund_opening_detail()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare
  v_acc public.pos_employee_gold_accounts%rowtype;
  v_before timestamptz := (date_trunc('day', timezone('Asia/Ho_Chi_Minh', now())) at time zone 'Asia/Ho_Chi_Minh');
  v_items jsonb;
begin
  perform pos_private.require_pos_user();
  v_acc := pos_private.gold_fund_my_account();
  if v_acc.id is null or v_acc.fund_role <> 'MAIN' then
    raise exception 'Chỉ quỹ vàng chính xem chi tiết mở ca.' using errcode = '42501';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'skuId', x.sku_id,
    'skuCode', sk.sku,
    'skuName', sk.name,
    'group', pos_private.gold_fund_group(x.sku_id),
    'yesterdayQty', x.yesterday_qty,
    'currentQty', x.current_qty
  ) order by sk.sku), '[]'::jsonb)
  into v_items
  from (
    select coalesce(st.sku_id, c.sku_id) as sku_id,
           coalesce(c.qty, 0) as yesterday_qty,
           coalesce(st.quantity, 0) as current_qty
    from (
      select sku_id, quantity
      from public.pos_employee_gold_stock
      where account_id = v_acc.id
    ) st
    full join pos_private.gold_fund_sku_close(v_acc.id, v_before) c on c.sku_id = st.sku_id
  ) x
  join public.pos_skus sk on sk.id = x.sku_id
  where x.yesterday_qty <> 0 or x.current_qty <> 0;

  return jsonb_build_object('items', v_items);
end;
$$;

create or replace function public.pos_gold_fund_owner_options()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare
  v_items jsonb;
  v_acc public.pos_employee_gold_accounts%rowtype;
begin
  perform pos_private.require_pos_user();
  v_acc := pos_private.gold_fund_my_account();
  if (v_acc.id is null or v_acc.fund_role <> 'MAIN') and not public.tlkv_can_admin_read() then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', s.id, 'fullName', s.full_name, 'email', s.email, 'role', s.role
  ) order by s.full_name), '[]'::jsonb)
  into v_items
  from public.pos_staff s
  where s.is_active
    and not exists (
      select 1 from public.pos_employee_gold_accounts a
      where a.staff_id = s.id and a.fund_role = 'SUB' and a.is_active
    );
  return jsonb_build_object('items', v_items);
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
  v_yesterday := pos_private.gold_fund_group_totals(v_acc.id, true);
  v_system := pos_private.gold_fund_group_totals(v_acc.id, false);
  v_diff_j := p_counted_jewelry - (v_system->>'jewelry')::integer;
  v_diff_i := p_counted_investment - (v_system->>'investment')::integer;
  v_diff_o := p_counted_other - (v_system->>'other')::integer;

  select * into v_old
  from public.pos_gold_fund_sessions
  where gold_account_id = v_acc.id and status = 'ACTIVE'
  for update;
  if v_old.id is not null then
    update public.pos_gold_fund_sessions
    set status = 'CLOSED', closed_at = now(), close_reason = 'relogin'
    where id = v_old.id;
  end if;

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

  if v_diff_j <> 0 or v_diff_i <> 0 or v_diff_o <> 0 then
    v_disc := 'LV-' || lpad(nextval('public.pos_gold_fund_discrepancy_code_seq')::text, 6, '0');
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

create or replace function public.pos_gold_fund_close_session(p_reason text default 'logout')
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare
  v_acc public.pos_employee_gold_accounts%rowtype;
  v_reason text := coalesce(nullif(trim(p_reason), ''), 'logout');
begin
  perform pos_private.require_pos_user();
  if v_reason not in ('logout', 'relogin', 'auth_session_ended', 'auto_end_of_day', 'main_closed') then
    v_reason := 'logout';
  end if;
  v_acc := pos_private.gold_fund_my_account();
  if v_acc.id is null then
    return jsonb_build_object('ok', true, 'closed', 0);
  end if;
  update public.pos_gold_fund_sessions
  set status = 'CLOSED', closed_at = now(), close_reason = v_reason
  where gold_account_id = v_acc.id and status = 'ACTIVE';
  if v_acc.fund_role = 'MAIN' then
    perform pos_private.gold_fund_reconcile();
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.pos_gold_fund_discrepancy_badge()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare
  v_unseen integer;
  v_open integer;
begin
  perform pos_private.require_admin();
  select count(*) filter (where admin_seen_at is null), count(*)
    into v_unseen, v_open
  from public.pos_gold_fund_discrepancies
  where status = 'OPEN';
  return jsonb_build_object('unseen', v_unseen, 'open', v_open);
end;
$$;

create or replace function public.pos_gold_fund_list_discrepancies(
  p_status text default 'OPEN',
  p_limit integer default 10,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare
  v_items jsonb;
  v_total integer;
begin
  perform pos_private.require_admin();
  select count(*) into v_total
  from public.pos_gold_fund_discrepancies d
  where p_status is null or d.status = p_status;

  select coalesce(jsonb_agg(row_to_json(t)::jsonb), '[]'::jsonb) into v_items
  from (
    select d.id, d.code, d.status, d.owner_email as "ownerEmail", d.owner_name as "ownerName",
           d.login_email as "loginEmail", d.session_opened_at as "sessionOpenedAt",
           d.system_jewelry as "systemJewelry", d.system_investment as "systemInvestment", d.system_other as "systemOther",
           d.counted_jewelry as "countedJewelry", d.counted_investment as "countedInvestment", d.counted_other as "countedOther",
           d.diff_jewelry as "diffJewelry", d.diff_investment as "diffInvestment", d.diff_other as "diffOther",
           d.resolution_type as "resolutionType", d.resolution_reason as "resolutionReason",
           d.resolved_by_email as "resolvedByEmail", d.resolved_at as "resolvedAt"
    from public.pos_gold_fund_discrepancies d
    where p_status is null or d.status = p_status
    order by d.session_opened_at desc
    limit greatest(p_limit, 1) offset greatest(p_offset, 0)
  ) t;

  return jsonb_build_object('items', v_items, 'total', v_total, 'limit', p_limit, 'offset', p_offset);
end;
$$;

create or replace function public.pos_gold_fund_mark_discrepancies_seen()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $$
begin
  perform pos_private.require_admin();
  update public.pos_gold_fund_discrepancies
  set admin_seen_at = now()
  where status = 'OPEN' and admin_seen_at is null;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.pos_gold_fund_resolve_discrepancy(
  p_id uuid,
  p_resolution_type text,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare
  v_email text;
  v_type text := upper(trim(coalesce(p_resolution_type, '')));
begin
  v_email := pos_private.require_admin();
  if v_type not in ('COUNTED_OK', 'MISSING_IN_OUT', 'OTHER') then
    raise exception 'Cách giải quyết không hợp lệ.' using errcode = '22023';
  end if;
  if v_type <> 'COUNTED_OK' and char_length(trim(coalesce(p_reason, ''))) = 0 then
    raise exception 'Nhập lý do.' using errcode = '22023';
  end if;
  update public.pos_gold_fund_discrepancies
  set status = 'RESOLVED',
      resolution_type = v_type,
      resolution_reason = nullif(trim(coalesce(p_reason, '')), ''),
      resolved_by_email = v_email,
      resolved_at = now()
  where id = p_id and status = 'OPEN';
  if not found then
    raise exception 'Phiếu lệch không còn mở.' using errcode = 'P0001';
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.pos_gold_fund_transfer_create(
  p_to_account_id uuid,
  p_sku_id uuid,
  p_quantity integer,
  p_content text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare
  v_stamp jsonb;
  v_from public.pos_employee_gold_accounts%rowtype;
  v_to public.pos_employee_gold_accounts%rowtype;
  v_have integer;
  v_code text;
  v_id uuid;
  v_content text := nullif(trim(coalesce(p_content, '')), '');
begin
  perform pos_private.require_pos_user();
  v_stamp := pos_private.gold_fund_stamp();
  v_from := pos_private.gold_fund_my_account();
  if v_from.id is null then
    raise exception 'Chỉ quỹ vàng chính/phụ tạo chuyển quỹ.' using errcode = '42501';
  end if;
  if p_quantity is null or p_quantity <= 0 then
    raise exception 'Số lượng không hợp lệ.' using errcode = '22023';
  end if;
  if v_content is null then
    raise exception 'Nhập nội dung chuyển.' using errcode = '22023';
  end if;
  select * into v_to from public.pos_employee_gold_accounts
  where id = p_to_account_id and is_active and fund_role is not null;
  if v_to.id is null or v_to.fund_role = v_from.fund_role then
    raise exception 'Chỉ chuyển vàng giữa quỹ chính và quỹ phụ.' using errcode = '22023';
  end if;
  select coalesce(quantity, 0) into v_have
  from public.pos_employee_gold_stock
  where account_id = v_from.id and sku_id = p_sku_id;
  v_have := coalesce(v_have, 0);
  if v_have < p_quantity then
    raise exception 'Đang có % món, cần % món, thiếu % món.', v_have, p_quantity, p_quantity - v_have
      using errcode = 'P0001';
  end if;

  v_code := 'CTQV-' || lpad(nextval('public.pos_gold_fund_transfer_code_seq')::text, 6, '0');
  insert into public.pos_gold_fund_transfers (
    code, from_account_id, to_account_id, sku_id, quantity, content,
    created_by_email, created_session_id
  ) values (
    v_code, v_from.id, v_to.id, p_sku_id, p_quantity, v_content,
    coalesce(v_stamp->>'ownerEmail', public.tlkv_current_email()),
    nullif(v_stamp->>'sessionId', '')::uuid
  )
  returning id into v_id;

  return jsonb_build_object('ok', true, 'id', v_id, 'code', v_code, 'status', 'PENDING');
end;
$$;

create or replace function public.pos_gold_fund_transfer_confirm(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare
  v_stamp jsonb;
  v_acc public.pos_employee_gold_accounts%rowtype;
  v_row public.pos_gold_fund_transfers%rowtype;
  v_have integer;
  v_group uuid := gen_random_uuid();
  v_email text;
begin
  perform pos_private.require_pos_user();
  v_stamp := pos_private.gold_fund_stamp();
  v_acc := pos_private.gold_fund_my_account();
  v_email := coalesce(v_stamp->>'ownerEmail', public.tlkv_current_email());
  select * into v_row from public.pos_gold_fund_transfers where id = p_id for update;
  if v_row.id is null or v_row.status <> 'PENDING' then
    raise exception 'Phiếu chuyển không còn chờ xác nhận.' using errcode = 'P0001';
  end if;
  if v_row.to_account_id <> v_acc.id then
    raise exception 'Chỉ bên nhận xác nhận chuyển vàng.' using errcode = '42501';
  end if;
  select coalesce(quantity, 0) into v_have
  from public.pos_employee_gold_stock
  where account_id = v_row.from_account_id and sku_id = v_row.sku_id;
  v_have := coalesce(v_have, 0);
  if v_have < v_row.quantity then
    raise exception 'Đang có % món, cần % món, thiếu % món.', v_have, v_row.quantity, v_row.quantity - v_have
      using errcode = 'P0001';
  end if;

  perform set_config('tlkv.gold_fund_transfer_confirm', '1', true);
  perform pos_private.employee_gold_post(
    v_row.from_account_id, v_row.sku_id, 'TRANSFER', 'OUT', v_row.quantity,
    'Chuyển vàng ' || v_row.code || ' · ' || v_row.content, v_email, now(), null,
    'gold_fund_transfer', v_row.id, v_row.code, 'gold_fund_transfer', v_row.id, v_group
  );
  perform pos_private.employee_gold_post(
    v_row.to_account_id, v_row.sku_id, 'TRANSFER', 'IN', v_row.quantity,
    'Chuyển vàng ' || v_row.code || ' · ' || v_row.content, v_email, now(), null,
    'gold_fund_transfer', v_row.id, v_row.code, 'gold_fund_transfer', v_row.id, v_group
  );

  update public.pos_gold_fund_transfers
  set status = 'CONFIRMED', confirmed_by_email = v_email, confirmed_at = now(), transfer_group_id = v_group
  where id = v_row.id;

  return jsonb_build_object('ok', true, 'code', v_row.code);
end;
$$;

create or replace function public.pos_gold_fund_transfer_cancel(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare
  v_stamp jsonb;
  v_acc public.pos_employee_gold_accounts%rowtype;
  v_row public.pos_gold_fund_transfers%rowtype;
begin
  perform pos_private.require_pos_user();
  v_stamp := pos_private.gold_fund_stamp();
  v_acc := pos_private.gold_fund_my_account();
  select * into v_row from public.pos_gold_fund_transfers where id = p_id for update;
  if v_row.id is null or v_row.status <> 'PENDING' then
    raise exception 'Phiếu chuyển không còn chờ xác nhận.' using errcode = 'P0001';
  end if;
  if v_acc.id is null or (v_acc.id <> v_row.from_account_id and v_acc.id <> v_row.to_account_id and not public.tlkv_is_admin()) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  update public.pos_gold_fund_transfers
  set status = 'CANCELLED',
      cancelled_by_email = coalesce(v_stamp->>'ownerEmail', public.tlkv_current_email()),
      cancelled_at = now()
  where id = v_row.id;
  return jsonb_build_object('ok', true);
end;
$$;

create or replace function public.pos_gold_fund_list_transfers(p_status text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare
  v_acc public.pos_employee_gold_accounts%rowtype;
  v_admin boolean := public.tlkv_is_admin();
  v_items jsonb;
begin
  perform pos_private.require_pos_user();
  v_acc := pos_private.gold_fund_my_account();
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.id, 'code', t.code, 'status', t.status,
    'skuId', t.sku_id, 'skuCode', sk.sku, 'skuName', sk.name, 'quantity', t.quantity,
    'content', t.content, 'createdByEmail', t.created_by_email, 'createdAt', t.created_at,
    'fromAccountId', t.from_account_id, 'fromCode', fa.code, 'fromName', fa.name,
    'toAccountId', t.to_account_id, 'toCode', ta.code, 'toName', ta.name,
    'canConfirm', (t.status = 'PENDING' and t.to_account_id = v_acc.id)
  ) order by t.created_at desc), '[]'::jsonb)
  into v_items
  from public.pos_gold_fund_transfers t
  join public.pos_skus sk on sk.id = t.sku_id
  join public.pos_employee_gold_accounts fa on fa.id = t.from_account_id
  join public.pos_employee_gold_accounts ta on ta.id = t.to_account_id
  where (p_status is null or t.status = p_status)
    and (v_admin or t.from_account_id = v_acc.id or t.to_account_id = v_acc.id);
  return jsonb_build_object('items', coalesce(v_items, '[]'::jsonb));
end;
$$;

create or replace function public.pos_gold_fund_peer_accounts()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare
  v_acc public.pos_employee_gold_accounts%rowtype;
  v_items jsonb;
begin
  perform pos_private.require_pos_user();
  v_acc := pos_private.gold_fund_my_account();
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', a.id, 'code', a.code, 'name', a.name, 'fundRole', a.fund_role
  ) order by a.code), '[]'::jsonb)
  into v_items
  from public.pos_employee_gold_accounts a
  where a.is_active and a.fund_role is not null and a.id is distinct from v_acc.id
    and (
      (v_acc.fund_role = 'MAIN' and a.fund_role = 'SUB')
      or (v_acc.fund_role = 'SUB' and a.fund_role = 'MAIN')
      or public.tlkv_is_admin()
    );
  return jsonb_build_object('items', coalesce(v_items, '[]'::jsonb));
end;
$$;

-- Access + list accounts include fundRole
create or replace function public.pos_employee_gold_my_access()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare
  v_email text := public.tlkv_current_email();
  v_is_admin boolean := public.tlkv_is_admin();
  v_staff_id uuid;
  v_account_id uuid;
  v_use_store boolean := false;
  v_role text;
begin
  perform pos_private.require_pos_user();
  if v_is_admin then
    return jsonb_build_object(
      'canAccess', true, 'isAdmin', true, 'staffAccountId', null,
      'useStoreInventory', false, 'fundRole', null
    );
  end if;
  select s.id into v_staff_id from public.pos_staff s
  where lower(s.email) = lower(v_email) and s.is_active limit 1;
  select a.id, a.use_store_inventory, a.fund_role
    into v_account_id, v_use_store, v_role
  from public.pos_employee_gold_accounts a
  where a.kind = 'STAFF' and a.staff_id = v_staff_id and a.is_active
  limit 1;
  return jsonb_build_object(
    'canAccess', v_account_id is not null,
    'isAdmin', false,
    'staffAccountId', v_account_id,
    'useStoreInventory', coalesce(v_use_store, false),
    'fundRole', v_role
  );
end;
$$;

create or replace function public.pos_employee_gold_list_accounts()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare
  v_email text := public.tlkv_current_email();
  v_is_admin boolean := public.tlkv_is_admin();
  v_staff_id uuid;
  v_items jsonb;
begin
  perform pos_private.require_pos_user();
  if not v_is_admin then
    select s.id into v_staff_id from public.pos_staff s
    where lower(s.email) = lower(v_email) and s.is_active limit 1;
  end if;

  select coalesce(jsonb_agg(row_to_json(t)::jsonb order by t.sort_key, t.code), '[]'::jsonb)
  into v_items
  from (
    select
      a.id, a.code, a.name, a.kind,
      a.staff_id as "staffId",
      s.full_name as "staffName",
      s.email as "staffEmail",
      a.is_active as "isActive",
      a.use_store_inventory as "useStoreInventory",
      a.fund_role as "fundRole",
      a.updated_at as "updatedAt",
      case when a.kind = 'ADMIN_POOL' then 0 else 1 end as sort_key
    from public.pos_employee_gold_accounts a
    left join public.pos_staff s on s.id = a.staff_id
    where a.is_active
      and (v_is_admin or (a.kind = 'STAFF' and a.staff_id = v_staff_id))
  ) t;

  return jsonb_build_object('items', v_items);
end;
$$;

-- ============================================================
-- Triggers: session guard + creator = session owner
-- ============================================================
create or replace function pos_private.gold_fund_before_mutation()
returns trigger
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $$
begin
  perform pos_private.gold_fund_guard();
  return coalesce(NEW, OLD);
end;
$$;

create or replace function pos_private.gold_fund_restamp_creator()
returns trigger
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare
  v_owner text := nullif(current_setting('tlkv.gold_fund_owner_email', true), '');
begin
  if v_owner is null then
    perform pos_private.gold_fund_guard();
    v_owner := nullif(current_setting('tlkv.gold_fund_owner_email', true), '');
  end if;
  if v_owner is null then
    return NEW;
  end if;
  if TG_TABLE_NAME = 'pos_invoices' then
    NEW.actor_email := v_owner;
  elsif TG_TABLE_NAME = 'pos_buys' then
    NEW.actor_email := v_owner;
  elsif TG_TABLE_NAME = 'pos_employee_cash_requests' then
    NEW.requested_by_email := v_owner;
  elsif TG_TABLE_NAME = 'pos_held_orders' then
    NEW.saved_by_email := v_owner;
  elsif TG_TABLE_NAME = 'pos_employee_gold_counts' then
    NEW.counted_by_email := v_owner;
  elsif TG_TABLE_NAME = 'pos_employee_gold_transfers' then
    NEW.created_by_email := v_owner;
  elsif TG_TABLE_NAME = 'pos_employee_fund_adj_requests' then
    NEW.created_by_email := v_owner;
  elsif TG_TABLE_NAME = 'pos_employee_gold_ledger' then
    NEW.actor_email := v_owner;
  end if;
  return NEW;
end;
$$;

drop trigger if exists trg_p24_gold_fund_guard_sales on public.pos_sales;
create trigger trg_p24_gold_fund_guard_sales
before insert on public.pos_sales
for each row execute function pos_private.gold_fund_before_mutation();

drop trigger if exists trg_p24_gold_fund_guard_buys on public.pos_buys;
create trigger trg_p24_gold_fund_guard_buys
before insert on public.pos_buys
for each row execute function pos_private.gold_fund_before_mutation();

drop trigger if exists trg_p24_gold_fund_guard_held on public.pos_held_orders;
create trigger trg_p24_gold_fund_guard_held
before insert on public.pos_held_orders
for each row execute function pos_private.gold_fund_before_mutation();

drop trigger if exists trg_p24_gold_fund_guard_ledger on public.pos_employee_gold_ledger;
create trigger trg_p24_gold_fund_guard_ledger
before insert on public.pos_employee_gold_ledger
for each row execute function pos_private.gold_fund_before_mutation();

drop trigger if exists trg_p24_gold_fund_guard_adj on public.pos_employee_fund_adj_requests;
create trigger trg_p24_gold_fund_guard_adj
before insert or update on public.pos_employee_fund_adj_requests
for each row execute function pos_private.gold_fund_before_mutation();

drop trigger if exists trg_p24_gold_fund_restamp_invoice on public.pos_invoices;
create trigger trg_p24_gold_fund_restamp_invoice
before insert on public.pos_invoices
for each row execute function pos_private.gold_fund_restamp_creator();

drop trigger if exists trg_p24_gold_fund_restamp_buy on public.pos_buys;
create trigger trg_p24_gold_fund_restamp_buy
before insert on public.pos_buys
for each row execute function pos_private.gold_fund_restamp_creator();

drop trigger if exists trg_p24_gold_fund_restamp_yc on public.pos_employee_cash_requests;
create trigger trg_p24_gold_fund_restamp_yc
before insert on public.pos_employee_cash_requests
for each row execute function pos_private.gold_fund_restamp_creator();

drop trigger if exists trg_p24_gold_fund_restamp_held on public.pos_held_orders;
create trigger trg_p24_gold_fund_restamp_held
before insert on public.pos_held_orders
for each row execute function pos_private.gold_fund_restamp_creator();

drop trigger if exists trg_p24_gold_fund_restamp_count on public.pos_employee_gold_counts;
create trigger trg_p24_gold_fund_restamp_count
before insert on public.pos_employee_gold_counts
for each row execute function pos_private.gold_fund_restamp_creator();

drop trigger if exists trg_p24_gold_fund_restamp_ctcv on public.pos_employee_gold_transfers;
create trigger trg_p24_gold_fund_restamp_ctcv
before insert on public.pos_employee_gold_transfers
for each row execute function pos_private.gold_fund_restamp_creator();

drop trigger if exists trg_p24_gold_fund_restamp_adj on public.pos_employee_fund_adj_requests;
create trigger trg_p24_gold_fund_restamp_adj
before insert on public.pos_employee_fund_adj_requests
for each row execute function pos_private.gold_fund_restamp_creator();

drop trigger if exists trg_p24_gold_fund_restamp_ledger on public.pos_employee_gold_ledger;
create trigger trg_p24_gold_fund_restamp_ledger
before insert on public.pos_employee_gold_ledger
for each row execute function pos_private.gold_fund_restamp_creator();

do $$
declare
  f text;
begin
  foreach f in array array[
    'public.pos_gold_fund_my_state()',
    'public.pos_gold_fund_opening_detail()',
    'public.pos_gold_fund_owner_options()',
    'public.pos_gold_fund_open_session(integer,integer,integer,uuid)',
    'public.pos_gold_fund_close_session(text)',
    'public.pos_gold_fund_discrepancy_badge()',
    'public.pos_gold_fund_list_discrepancies(text,integer,integer)',
    'public.pos_gold_fund_mark_discrepancies_seen()',
    'public.pos_gold_fund_resolve_discrepancy(uuid,text,text)',
    'public.pos_gold_fund_transfer_create(uuid,uuid,integer,text)',
    'public.pos_gold_fund_transfer_confirm(uuid)',
    'public.pos_gold_fund_transfer_cancel(uuid)',
    'public.pos_gold_fund_list_transfers(text)',
    'public.pos_gold_fund_peer_accounts()',
    'public.pos_employee_gold_my_access()',
    'public.pos_employee_gold_list_accounts()'
  ]
  loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated, service_role', f);
  end loop;
end $$;
