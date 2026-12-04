-- P10-04 G1–G3: cutover số dư QT → Admin; YC confirm → CASH/BANK; deprecate CTCT/cấp tiền QT.
-- Giữ lịch sử; không xóa bảng. Production apply cần phê duyệt + snapshot riêng.
-- Ref: docs/pos-big-update/P10-04-FUND-MODEL-UPDATE-DECISIONS.md

-- ---------------------------------------------------------------------------
-- Snapshot nhẹ các bảng tiền NV (rollback đối chiếu)
-- ---------------------------------------------------------------------------
create schema if not exists tlkv_backup_20261204;
revoke all on schema tlkv_backup_20261204 from public, anon, authenticated;
grant usage on schema tlkv_backup_20261204 to service_role;

do $$
begin
  if to_regclass('tlkv_backup_20261204.pos_employee_cash_accounts') is null then
    execute 'create table tlkv_backup_20261204.pos_employee_cash_accounts as select * from public.pos_employee_cash_accounts';
  end if;
  if to_regclass('tlkv_backup_20261204.pos_employee_cash_ledger') is null then
    execute 'create table tlkv_backup_20261204.pos_employee_cash_ledger as select * from public.pos_employee_cash_ledger';
  end if;
  if to_regclass('tlkv_backup_20261204.pos_employee_cash_requests') is null then
    execute 'create table tlkv_backup_20261204.pos_employee_cash_requests as select * from public.pos_employee_cash_requests';
  end if;
end $$;

revoke all on all tables in schema tlkv_backup_20261204 from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- G2: cột đánh dấu YC post cửa hàng (dual-path void)
-- ---------------------------------------------------------------------------
alter table public.pos_employee_cash_requests
  add column if not exists store_payment_id uuid;

comment on column public.pos_employee_cash_requests.store_payment_id is
  'P10-04: payment row (sale/buy) đã trigger cash_post CASH/BANK. Null = confirm cũ qua sổ NV.';

-- ---------------------------------------------------------------------------
-- G1: cutover idempotent STAFF balances → Admin pool
-- ---------------------------------------------------------------------------
create or replace function public.pos_employee_cash_p10_04_cutover_balances(
  p_idempotency_key text default 'p10-04-cutover-v1'
)
returns jsonb
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_actor text;
  v_pool uuid;
  v_staff public.pos_employee_cash_accounts%rowtype;
  v_group uuid;
  v_cash bigint;
  v_bank bigint;
  v_moved_cash bigint := 0;
  v_moved_bank bigint := 0;
  v_accounts int := 0;
  v_source_a uuid;
  v_source_b uuid;
begin
  v_actor := coalesce(nullif(trim(public.tlkv_current_email()), ''), 'system');
  -- Allow service_role / admin; staff cannot run cutover.
  if not public.tlkv_is_admin() and current_user not in ('service_role', 'postgres') then
    begin
      perform pos_private.require_admin();
    exception when others then
      if current_setting('role', true) is distinct from 'service_role' then
        raise;
      end if;
    end;
  end if;

  v_pool := pos_private.employee_cash_admin_pool_id();
  perform 1 from public.pos_employee_cash_accounts where id = v_pool for update;

  for v_staff in
    select *
    from public.pos_employee_cash_accounts
    where kind = 'STAFF'
    order by code
    for update
  loop
    v_cash := greatest(coalesce(v_staff.cash_balance_dong, 0), 0);
    v_bank := greatest(coalesce(v_staff.bank_balance_dong, 0), 0);
    if v_cash = 0 and v_bank = 0 then
      continue;
    end if;

    v_group := gen_random_uuid();
    v_accounts := v_accounts + 1;

    if v_cash > 0 then
      v_source_a := (
        '00000000-0000-4000-8000-' ||
        substr(md5(p_idempotency_key || ':cash-out:' || v_staff.id::text), 1, 12)
      )::uuid;
      v_source_b := (
        '00000000-0000-4000-8000-' ||
        substr(md5(p_idempotency_key || ':cash-in:' || v_staff.id::text), 1, 12)
      )::uuid;
      perform pos_private.employee_cash_post(
        v_staff.id, 'P10_04_CUTOVER', 'OUT', v_cash,
        'P10-04 cutover TM về Quỹ Admin', v_actor, now(),
        'Cutover số dư QT → Admin',
        'employee_cash_account', v_pool, 'QT-ADMIN',
        'emp_cash_p10_04_cutover', v_source_a, v_group, 'CASH'
      );
      perform pos_private.employee_cash_post(
        v_pool, 'P10_04_CUTOVER', 'IN', v_cash,
        'P10-04 nhận TM từ ' || v_staff.code, v_actor, now(),
        'Cutover số dư QT → Admin',
        'employee_cash_account', v_staff.id, v_staff.code,
        'emp_cash_p10_04_cutover', v_source_b, v_group, 'CASH'
      );
      v_moved_cash := v_moved_cash + v_cash;
    end if;

    if v_bank > 0 then
      v_source_a := (
        '00000000-0000-4000-8000-' ||
        substr(md5(p_idempotency_key || ':bank-out:' || v_staff.id::text), 1, 12)
      )::uuid;
      v_source_b := (
        '00000000-0000-4000-8000-' ||
        substr(md5(p_idempotency_key || ':bank-in:' || v_staff.id::text), 1, 12)
      )::uuid;
      perform pos_private.employee_cash_post(
        v_staff.id, 'P10_04_CUTOVER', 'OUT', v_bank,
        'P10-04 cutover CK về Quỹ Admin', v_actor, now(),
        'Cutover số dư QT → Admin',
        'employee_cash_account', v_pool, 'QT-ADMIN',
        'emp_cash_p10_04_cutover', v_source_a, v_group, 'BANK'
      );
      perform pos_private.employee_cash_post(
        v_pool, 'P10_04_CUTOVER', 'IN', v_bank,
        'P10-04 nhận CK từ ' || v_staff.code, v_actor, now(),
        'Cutover số dư QT → Admin',
        'employee_cash_account', v_staff.id, v_staff.code,
        'emp_cash_p10_04_cutover', v_source_b, v_group, 'BANK'
      );
      v_moved_bank := v_moved_bank + v_bank;
    end if;
  end loop;

  return jsonb_build_object(
    'ok', true,
    'accountsTouched', v_accounts,
    'movedCashDong', v_moved_cash,
    'movedBankDong', v_moved_bank,
    'idempotencyKey', p_idempotency_key
  );
end;
$$;

revoke all on function public.pos_employee_cash_p10_04_cutover_balances(text) from public, anon;
grant execute on function public.pos_employee_cash_p10_04_cutover_balances(text) to authenticated, service_role;

-- Run cutover once (idempotent via source_row_id on ledger).
select public.pos_employee_cash_p10_04_cutover_balances('p10-04-cutover-v1');

-- ---------------------------------------------------------------------------
-- G3: deprecate cash transfer / capital / allocate (reject new writes)
-- ---------------------------------------------------------------------------
create or replace function public.pos_employee_cash_transfer_create(
  p_from_account_id uuid,
  p_to_account_id uuid,
  p_amount_dong bigint,
  p_content text,
  p_money_kind text default 'CASH'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  raise exception 'EMP_CASH_FEATURE_REMOVED: CTCT đã ngừng (P10-04). Chỉ tra cứu lịch sử.'
    using errcode = '22023';
end;
$$;

create or replace function public.pos_employee_cash_transfer_confirm(p_transfer_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  raise exception 'EMP_CASH_FEATURE_REMOVED: CTCT đã ngừng (P10-04).'
    using errcode = '22023';
end;
$$;

create or replace function public.pos_employee_cash_admin_capital(
  p_idempotency_key text,
  p_direction text,
  p_amount_dong bigint,
  p_content text,
  p_reason text default null,
  p_money_kind text default 'CASH'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  raise exception 'EMP_CASH_FEATURE_REMOVED: Nạp/rút vốn Quỹ tiền NV đã ngừng (P10-04).'
    using errcode = '22023';
end;
$$;

create or replace function public.pos_employee_cash_admin_allocate(
  p_idempotency_key text,
  p_staff_account_id uuid,
  p_direction text,
  p_amount_dong bigint,
  p_content text,
  p_reason text default null,
  p_money_kind text default 'CASH'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
begin
  raise exception 'EMP_CASH_FEATURE_REMOVED: Phân bổ tiền QT đã ngừng (P10-04).'
    using errcode = '22023';
end;
$$;
