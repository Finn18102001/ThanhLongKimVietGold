-- Admin +/- quỹ tiền/vàng: tạo yêu cầu PENDING → chủ tài khoản xác nhận mới ghi sổ.
-- Snapshot baseline: tlkv_backup_20261110._routines (không đụng bảng giao dịch cũ).

create table if not exists public.pos_employee_fund_adj_requests (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  fund_kind text not null check (fund_kind in ('CASH', 'GOLD')),
  op_type text not null check (op_type in ('CAPITAL_IN', 'CAPITAL_OUT', 'ALLOCATE_IN', 'ALLOCATE_OUT')),
  status text not null default 'PENDING'
    check (status in ('PENDING', 'CONFIRMED', 'REJECTED', 'CANCELLED')),
  -- Ai phải xác nhận: Quỹ Admin (capital) hoặc QT/QV nhân viên (allocate).
  confirm_account_id uuid not null,
  staff_account_id uuid,
  amount_dong bigint,
  quantity numeric(18, 4),
  sku_id uuid,
  money_kind text,
  content text not null,
  reason text,
  created_by_email text not null,
  created_at timestamptz not null default now(),
  confirmed_by_email text,
  confirmed_at timestamptz,
  rejected_by_email text,
  rejected_at timestamptz,
  reject_reason text,
  apply_result jsonb
);

create index if not exists pos_employee_fund_adj_requests_pending_idx
  on public.pos_employee_fund_adj_requests (status, fund_kind, confirm_account_id, created_at desc);

alter table public.pos_employee_fund_adj_requests enable row level security;

grant select, insert, update on public.pos_employee_fund_adj_requests to authenticated;
grant select, insert, update, delete on public.pos_employee_fund_adj_requests to service_role;

create or replace function pos_private.next_fund_adj_code(p_fund text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_prefix text := case when upper(p_fund) = 'GOLD' then 'YCQV-' else 'YCQT-' end;
  v_n int;
begin
  select coalesce(max(nullif(regexp_replace(code, '^YCQT-|^YCQV-', ''), '')::int), 0) + 1
  into v_n
  from public.pos_employee_fund_adj_requests
  where code ~ ('^' || v_prefix || '[0-9]+$');
  return v_prefix || lpad(v_n::text, 6, '0');
exception when others then
  return v_prefix || to_char(now() at time zone 'Asia/Ho_Chi_Minh', 'YYMMDDHH24MISS');
end;
$$;

create or replace function public.pos_employee_fund_adj_create(
  p_fund_kind text,
  p_op_type text,
  p_staff_account_id uuid default null,
  p_amount_dong bigint default null,
  p_quantity numeric default null,
  p_sku_id uuid default null,
  p_money_kind text default 'CASH',
  p_content text default null,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_actor text;
  v_fund text := upper(trim(coalesce(p_fund_kind, '')));
  v_op text := upper(trim(coalesce(p_op_type, '')));
  v_pool uuid;
  v_confirm uuid;
  v_id uuid;
  v_code text;
  v_content text;
begin
  v_actor := pos_private.require_admin();
  if v_fund not in ('CASH', 'GOLD') then
    raise exception 'FUND_ADJ_FUND_INVALID' using errcode = '22023';
  end if;
  if v_op not in ('CAPITAL_IN', 'CAPITAL_OUT', 'ALLOCATE_IN', 'ALLOCATE_OUT') then
    raise exception 'FUND_ADJ_OP_INVALID' using errcode = '22023';
  end if;

  if v_fund = 'CASH' then
    v_pool := pos_private.employee_cash_admin_pool_id();
    if v_op in ('CAPITAL_IN', 'CAPITAL_OUT') then
      if p_amount_dong is null or p_amount_dong <= 0 then
        raise exception 'FUND_ADJ_AMOUNT_INVALID' using errcode = '22023';
      end if;
      v_confirm := v_pool;
    else
      if p_staff_account_id is null then
        raise exception 'FUND_ADJ_STAFF_REQUIRED' using errcode = '22023';
      end if;
      if p_amount_dong is null or p_amount_dong <= 0 then
        raise exception 'FUND_ADJ_AMOUNT_INVALID' using errcode = '22023';
      end if;
      if not exists (
        select 1 from public.pos_employee_cash_accounts a
        where a.id = p_staff_account_id and a.kind = 'STAFF' and a.is_active
      ) then
        raise exception 'FUND_ADJ_STAFF_INVALID' using errcode = '22023';
      end if;
      v_confirm := p_staff_account_id;
    end if;
  else
    v_pool := pos_private.employee_gold_admin_pool_id();
    if v_op in ('CAPITAL_IN', 'CAPITAL_OUT') then
      if p_sku_id is null or p_quantity is null or p_quantity <= 0 then
        raise exception 'FUND_ADJ_QTY_INVALID' using errcode = '22023';
      end if;
      v_confirm := v_pool;
    else
      if p_staff_account_id is null or p_sku_id is null or p_quantity is null or p_quantity <= 0 then
        raise exception 'FUND_ADJ_QTY_INVALID' using errcode = '22023';
      end if;
      if not exists (
        select 1 from public.pos_employee_gold_accounts a
        where a.id = p_staff_account_id and a.kind = 'STAFF' and a.is_active
      ) then
        raise exception 'FUND_ADJ_STAFF_INVALID' using errcode = '22023';
      end if;
      v_confirm := p_staff_account_id;
    end if;
  end if;

  v_content := coalesce(nullif(trim(p_content), ''), v_op);
  v_code := pos_private.next_fund_adj_code(v_fund);

  insert into public.pos_employee_fund_adj_requests (
    code, fund_kind, op_type, status, confirm_account_id, staff_account_id,
    amount_dong, quantity, sku_id, money_kind, content, reason, created_by_email
  ) values (
    v_code, v_fund, v_op, 'PENDING', v_confirm, p_staff_account_id,
    p_amount_dong, p_quantity, p_sku_id,
    case when v_fund = 'CASH' then upper(coalesce(nullif(trim(p_money_kind), ''), 'CASH')) else null end,
    v_content, nullif(trim(coalesce(p_reason, '')), ''), v_actor
  )
  returning id into v_id;

  return jsonb_build_object(
    'ok', true, 'id', v_id, 'code', v_code, 'status', 'PENDING',
    'confirmAccountId', v_confirm
  );
end;
$$;

create or replace function public.pos_employee_fund_adj_list(
  p_fund_kind text default null,
  p_status text default 'PENDING',
  p_limit integer default 50,
  p_offset integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_email text := lower(trim(coalesce(auth.jwt() ->> 'email', '')));
  v_admin boolean := false;
  v_cash_ids uuid[];
  v_gold_ids uuid[];
  v_total int;
  v_items jsonb;
  v_fund text := nullif(upper(trim(coalesce(p_fund_kind, ''))), '');
  v_status text := nullif(upper(trim(coalesce(p_status, ''))), '');
  v_limit int := least(greatest(coalesce(p_limit, 50), 1), 100);
  v_offset int := greatest(coalesce(p_offset, 0), 0);
begin
  perform pos_private.require_pos_user();
  select exists (
    select 1 from public.pos_staff s
    where lower(s.email) = v_email and s.role in ('ADMIN', 'ADMIN_READONLY') and s.is_active
  ) into v_admin;

  select coalesce(array_agg(a.id), '{}') into v_cash_ids
  from public.pos_employee_cash_accounts a
  join public.pos_staff s on s.id = a.staff_id
  where lower(s.email) = v_email and a.is_active;

  select coalesce(array_agg(a.id), '{}') into v_gold_ids
  from public.pos_employee_gold_accounts a
  join public.pos_staff s on s.id = a.staff_id
  where lower(s.email) = v_email and a.is_active;

  if v_admin then
    -- Admin thấy mọi yêu cầu + Quỹ Admin pool.
    select coalesce(array_agg(id), v_cash_ids) into v_cash_ids
    from (
      select unnest(v_cash_ids) as id
      union
      select pos_private.employee_cash_admin_pool_id()
    ) x;
    select coalesce(array_agg(id), v_gold_ids) into v_gold_ids
    from (
      select unnest(v_gold_ids) as id
      union
      select pos_private.employee_gold_admin_pool_id()
    ) x;
  end if;

  select count(*)::int into v_total
  from public.pos_employee_fund_adj_requests r
  where (v_fund is null or r.fund_kind = v_fund)
    and (v_status is null or r.status = v_status)
    and (
      (r.fund_kind = 'CASH' and r.confirm_account_id = any (v_cash_ids))
      or (r.fund_kind = 'GOLD' and r.confirm_account_id = any (v_gold_ids))
      or v_admin
    );

  select coalesce(jsonb_agg(row_to_json(t)::jsonb), '[]'::jsonb)
  into v_items
  from (
    select
      r.id,
      r.code,
      r.fund_kind as "fundKind",
      r.op_type as "opType",
      r.status,
      r.confirm_account_id as "confirmAccountId",
      r.staff_account_id as "staffAccountId",
      r.amount_dong as "amountDong",
      r.quantity,
      r.sku_id as "skuId",
      r.money_kind as "moneyKind",
      r.content,
      r.reason,
      r.created_by_email as "createdByEmail",
      r.created_at as "createdAt",
      r.confirmed_by_email as "confirmedByEmail",
      r.confirmed_at as "confirmedAt",
      ca.code as "cashAccountCode",
      ca.name as "cashAccountName",
      ga.code as "goldAccountCode",
      ga.name as "goldAccountName",
      sk.sku as "skuCode",
      (
        (r.fund_kind = 'CASH' and r.confirm_account_id = any (v_cash_ids))
        or (r.fund_kind = 'GOLD' and r.confirm_account_id = any (v_gold_ids))
      )
      and r.status = 'PENDING' as "canConfirm"
    from public.pos_employee_fund_adj_requests r
    left join public.pos_employee_cash_accounts ca on ca.id = r.confirm_account_id and r.fund_kind = 'CASH'
    left join public.pos_employee_gold_accounts ga on ga.id = r.confirm_account_id and r.fund_kind = 'GOLD'
    left join public.pos_skus sk on sk.id = r.sku_id
    where (v_fund is null or r.fund_kind = v_fund)
      and (v_status is null or r.status = v_status)
      and (
        (r.fund_kind = 'CASH' and r.confirm_account_id = any (v_cash_ids))
        or (r.fund_kind = 'GOLD' and r.confirm_account_id = any (v_gold_ids))
        or v_admin
      )
    order by r.created_at desc
    limit v_limit offset v_offset
  ) t;

  return jsonb_build_object(
    'items', v_items, 'total', v_total, 'limit', v_limit, 'offset', v_offset
  );
end;
$$;

create or replace function public.pos_employee_fund_adj_confirm(
  p_request_id uuid,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_email text := lower(trim(coalesce(auth.jwt() ->> 'email', '')));
  v_admin boolean := false;
  v_req public.pos_employee_fund_adj_requests%rowtype;
  v_allowed boolean := false;
  v_apply jsonb;
  v_key text := coalesce(nullif(trim(p_idempotency_key), ''), gen_random_uuid()::text);
  v_pool uuid;
  v_dir text;
  v_kind text;
  v_staff_cash public.pos_employee_cash_accounts%rowtype;
  v_staff_gold public.pos_employee_gold_accounts%rowtype;
  v_group uuid := gen_random_uuid();
  v_source uuid;
  v_source_a uuid;
  v_source_b uuid;
  v_ledger uuid;
  v_ledger_pool uuid;
  v_ledger_staff uuid;
  v_content text;
  v_qty integer;
begin
  perform pos_private.require_pos_user();
  select exists (
    select 1 from public.pos_staff s
    where lower(s.email) = v_email and s.role in ('ADMIN', 'ADMIN_READONLY') and s.is_active
  ) into v_admin;

  select * into v_req
  from public.pos_employee_fund_adj_requests
  where id = p_request_id
  for update;
  if not found then
    raise exception 'FUND_ADJ_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_req.status <> 'PENDING' then
    return jsonb_build_object(
      'ok', true, 'alreadyDone', true, 'code', v_req.code, 'status', v_req.status
    );
  end if;

  if v_req.fund_kind = 'CASH' then
    select exists (
      select 1
      from public.pos_employee_cash_accounts a
      left join public.pos_staff s on s.id = a.staff_id
      where a.id = v_req.confirm_account_id
        and (
          (a.kind = 'ADMIN_POOL' and v_admin)
          or lower(coalesce(s.email, '')) = v_email
        )
    ) into v_allowed;
  else
    select exists (
      select 1
      from public.pos_employee_gold_accounts a
      left join public.pos_staff s on s.id = a.staff_id
      where a.id = v_req.confirm_account_id
        and (
          (a.kind = 'ADMIN_POOL' and v_admin)
          or lower(coalesce(s.email, '')) = v_email
        )
    ) into v_allowed;
  end if;

  if not v_allowed then
    raise exception 'FUND_ADJ_FORBIDDEN' using errcode = '42501';
  end if;

  -- Ghi sổ trực tiếp (không gọi RPC admin_*) để chủ QT/QV xác nhận được.
  if v_req.fund_kind = 'CASH' then
    v_pool := pos_private.employee_cash_admin_pool_id();
    v_kind := upper(coalesce(nullif(trim(v_req.money_kind), ''), 'CASH'));
    v_content := coalesce(nullif(trim(v_req.content), ''), v_req.op_type);
    if v_req.op_type in ('CAPITAL_IN', 'CAPITAL_OUT') then
      v_dir := case when v_req.op_type = 'CAPITAL_IN' then 'IN' else 'OUT' end;
      v_source := (
        '00000000-0000-4000-8000-' || substr(md5('emp-cash-capital:' || v_key), 1, 12)
      )::uuid;
      v_ledger := pos_private.employee_cash_post(
        v_pool,
        case when v_dir = 'IN' then 'ADMIN_CAPITAL_IN' else 'ADMIN_CAPITAL_OUT' end,
        v_dir, v_req.amount_dong, v_content, v_email, now(), v_req.reason,
        'admin_capital', v_pool, null, 'emp_cash_capital', v_source, null, v_kind
      );
      v_apply := jsonb_build_object(
        'ok', true, 'ledgerId', v_ledger, 'poolAccountId', v_pool,
        'direction', v_dir, 'moneyKind', v_kind
      );
    else
      select * into v_staff_cash
      from public.pos_employee_cash_accounts
      where id = v_req.staff_account_id
      for update;
      if not found or v_staff_cash.kind <> 'STAFF' or not v_staff_cash.is_active then
        raise exception 'FUND_ADJ_STAFF_INVALID' using errcode = '22023';
      end if;
      perform 1 from public.pos_employee_cash_accounts where id = v_pool for update;
      v_dir := case when v_req.op_type = 'ALLOCATE_IN' then 'IN' else 'OUT' end;
      v_source_a := (
        '00000000-0000-4000-8000-' || substr(md5('emp-cash-alloc-a:' || v_key), 1, 12)
      )::uuid;
      v_source_b := (
        '00000000-0000-4000-8000-' || substr(md5('emp-cash-alloc-b:' || v_key), 1, 12)
      )::uuid;
      if v_dir = 'IN' then
        v_ledger_pool := pos_private.employee_cash_post(
          v_pool, 'ADMIN_ALLOCATE', 'OUT', v_req.amount_dong, v_content, v_email, now(), v_req.reason,
          'employee_cash_account', v_req.staff_account_id, v_staff_cash.code,
          'emp_cash_allocate', v_source_a, v_group, v_kind
        );
        v_ledger_staff := pos_private.employee_cash_post(
          v_req.staff_account_id, 'ADMIN_ALLOCATE', 'IN', v_req.amount_dong, v_content, v_email, now(), v_req.reason,
          'employee_cash_account', v_pool, 'QT-ADMIN',
          'emp_cash_allocate', v_source_b, v_group, v_kind
        );
      else
        v_ledger_staff := pos_private.employee_cash_post(
          v_req.staff_account_id, 'ADMIN_ALLOCATE', 'OUT', v_req.amount_dong, v_content, v_email, now(), v_req.reason,
          'employee_cash_account', v_pool, 'QT-ADMIN',
          'emp_cash_allocate', v_source_a, v_group, v_kind
        );
        v_ledger_pool := pos_private.employee_cash_post(
          v_pool, 'ADMIN_ALLOCATE', 'IN', v_req.amount_dong, v_content, v_email, now(), v_req.reason,
          'employee_cash_account', v_req.staff_account_id, v_staff_cash.code,
          'emp_cash_allocate', v_source_b, v_group, v_kind
        );
      end if;
      v_apply := jsonb_build_object(
        'ok', true, 'transferGroupId', v_group, 'poolLedgerId', v_ledger_pool,
        'staffLedgerId', v_ledger_staff, 'direction', v_dir, 'moneyKind', v_kind
      );
    end if;
  else
    v_pool := pos_private.employee_gold_admin_pool_id();
    v_qty := trunc(coalesce(v_req.quantity, 0))::integer;
    if v_qty <= 0 then
      raise exception 'FUND_ADJ_QTY_INVALID' using errcode = '22023';
    end if;
    v_content := coalesce(nullif(trim(v_req.content), ''), v_req.op_type);
    if v_req.op_type in ('CAPITAL_IN', 'CAPITAL_OUT') then
      v_dir := case when v_req.op_type = 'CAPITAL_IN' then 'IN' else 'OUT' end;
      v_source := (
        '00000000-0000-4000-8000-' || substr(md5('emp-gold-capital:' || v_key), 1, 12)
      )::uuid;
      v_ledger := pos_private.employee_gold_post(
        v_pool, v_req.sku_id,
        case when v_dir = 'IN' then 'ADMIN_CAPITAL_IN' else 'ADMIN_CAPITAL_OUT' end,
        v_dir, v_qty, v_content, v_email, now(), v_req.reason,
        'admin_capital', v_pool, null, 'emp_gold_capital', v_source, null
      );
      v_apply := jsonb_build_object(
        'ok', true, 'ledgerId', v_ledger, 'poolAccountId', v_pool, 'direction', v_dir
      );
    else
      select * into v_staff_gold
      from public.pos_employee_gold_accounts
      where id = v_req.staff_account_id
      for update;
      if not found or v_staff_gold.kind <> 'STAFF' or not v_staff_gold.is_active then
        raise exception 'FUND_ADJ_STAFF_INVALID' using errcode = '22023';
      end if;
      perform 1 from public.pos_employee_gold_accounts where id = v_pool for update;
      v_dir := case when v_req.op_type = 'ALLOCATE_IN' then 'IN' else 'OUT' end;
      v_source_a := (
        '00000000-0000-4000-8000-' || substr(md5('emp-gold-alloc-a:' || v_key), 1, 12)
      )::uuid;
      v_source_b := (
        '00000000-0000-4000-8000-' || substr(md5('emp-gold-alloc-b:' || v_key), 1, 12)
      )::uuid;
      if v_dir = 'IN' then
        v_ledger_pool := pos_private.employee_gold_post(
          v_pool, v_req.sku_id, 'ADMIN_ALLOCATE', 'OUT', v_qty, v_content, v_email, now(), v_req.reason,
          'employee_gold_account', v_req.staff_account_id, v_staff_gold.code,
          'emp_gold_allocate', v_source_a, v_group
        );
        v_ledger_staff := pos_private.employee_gold_post(
          v_req.staff_account_id, v_req.sku_id, 'ADMIN_ALLOCATE', 'IN', v_qty, v_content, v_email, now(), v_req.reason,
          'employee_gold_account', v_pool, 'QV-ADMIN',
          'emp_gold_allocate', v_source_b, v_group
        );
      else
        v_ledger_staff := pos_private.employee_gold_post(
          v_req.staff_account_id, v_req.sku_id, 'ADMIN_ALLOCATE', 'OUT', v_qty, v_content, v_email, now(), v_req.reason,
          'employee_gold_account', v_pool, 'QV-ADMIN',
          'emp_gold_allocate', v_source_a, v_group
        );
        v_ledger_pool := pos_private.employee_gold_post(
          v_pool, v_req.sku_id, 'ADMIN_ALLOCATE', 'IN', v_qty, v_content, v_email, now(), v_req.reason,
          'employee_gold_account', v_req.staff_account_id, v_staff_gold.code,
          'emp_gold_allocate', v_source_b, v_group
        );
      end if;
      v_apply := jsonb_build_object(
        'ok', true, 'transferGroupId', v_group, 'poolLedgerId', v_ledger_pool,
        'staffLedgerId', v_ledger_staff, 'direction', v_dir
      );
    end if;
  end if;

  update public.pos_employee_fund_adj_requests
  set status = 'CONFIRMED',
      confirmed_by_email = v_email,
      confirmed_at = now(),
      apply_result = v_apply
  where id = v_req.id;

  return jsonb_build_object(
    'ok', true, 'code', v_req.code, 'status', 'CONFIRMED', 'apply', v_apply
  );
end;
$$;

create or replace function public.pos_employee_fund_adj_reject(
  p_request_id uuid,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_email text := lower(trim(coalesce(auth.jwt() ->> 'email', '')));
  v_admin boolean := false;
  v_req public.pos_employee_fund_adj_requests%rowtype;
  v_allowed boolean := false;
begin
  perform pos_private.require_pos_user();
  select exists (
    select 1 from public.pos_staff s
    where lower(s.email) = v_email and s.role in ('ADMIN', 'ADMIN_READONLY') and s.is_active
  ) into v_admin;

  select * into v_req from public.pos_employee_fund_adj_requests where id = p_request_id for update;
  if not found then
    raise exception 'FUND_ADJ_NOT_FOUND' using errcode = 'P0002';
  end if;
  if v_req.status <> 'PENDING' then
    return jsonb_build_object('ok', true, 'alreadyDone', true, 'code', v_req.code, 'status', v_req.status);
  end if;

  if v_req.fund_kind = 'CASH' then
    select exists (
      select 1 from public.pos_employee_cash_accounts a
      left join public.pos_staff s on s.id = a.staff_id
      where a.id = v_req.confirm_account_id
        and (
          (a.kind = 'ADMIN_POOL' and v_admin)
          or lower(coalesce(s.email, '')) = v_email
        )
    ) into v_allowed;
  else
    select exists (
      select 1 from public.pos_employee_gold_accounts a
      left join public.pos_staff s on s.id = a.staff_id
      where a.id = v_req.confirm_account_id
        and (
          (a.kind = 'ADMIN_POOL' and v_admin)
          or lower(coalesce(s.email, '')) = v_email
        )
    ) into v_allowed;
  end if;
  if not coalesce(v_allowed, false) then
    raise exception 'FUND_ADJ_FORBIDDEN' using errcode = '42501';
  end if;

  update public.pos_employee_fund_adj_requests
  set status = 'REJECTED',
      rejected_by_email = v_email,
      rejected_at = now(),
      reject_reason = nullif(trim(coalesce(p_reason, '')), '')
  where id = v_req.id;

  return jsonb_build_object('ok', true, 'code', v_req.code, 'status', 'REJECTED');
end;
$$;

-- Also expose customer_id on YC list for print enrichment
do $patch$
declare
  def text;
begin
  select pg_get_functiondef(p.oid) into def
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'pos_employee_cash_request_list';
  if def is null then
    raise notice 'pos_employee_cash_request_list not found - skip customerId patch';
    return;
  end if;
  if position('customerId' in def) > 0 then
    return;
  end if;
  if position('r.customer_name as "customerName"' in def) = 0 then
    raise exception 'cash request list customerName anchor missing';
  end if;
  def := replace(
    def,
    'r.customer_name as "customerName"',
    'r.customer_id as "customerId", r.customer_name as "customerName"'
  );
  execute def;
end;
$patch$;

revoke all on function public.pos_employee_fund_adj_create(text, text, uuid, bigint, numeric, uuid, text, text, text) from public, anon;
revoke all on function public.pos_employee_fund_adj_list(text, text, integer, integer) from public, anon;
revoke all on function public.pos_employee_fund_adj_confirm(uuid, text) from public, anon;
revoke all on function public.pos_employee_fund_adj_reject(uuid, text) from public, anon;
grant execute on function public.pos_employee_fund_adj_create(text, text, uuid, bigint, numeric, uuid, text, text, text) to authenticated, service_role;
grant execute on function public.pos_employee_fund_adj_list(text, text, integer, integer) to authenticated, service_role;
grant execute on function public.pos_employee_fund_adj_confirm(uuid, text) to authenticated, service_role;
grant execute on function public.pos_employee_fund_adj_reject(uuid, text) to authenticated, service_role;
