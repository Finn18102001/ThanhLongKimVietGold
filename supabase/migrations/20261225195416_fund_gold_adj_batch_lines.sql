-- Quỹ vàng: một lần cấp / thu hồi nhiều SKU = một phiếu YCQV, chủ quỹ xác nhận một lần.
-- Backup: tlkv_backup_20261110.pos_employee_fund_adj_requests__fgbatch
--         + _routines__p23 (create/list/confirm/reject trước khi sửa).
-- Bảng con RPC-only: không expose Data API cho anon/authenticated.
-- Phiếu cũ (1 SKU trên header, chưa có dòng) vẫn xác nhận được.

create table if not exists public.pos_employee_fund_adj_request_lines (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.pos_employee_fund_adj_requests(id),
  line_no integer not null,
  sku_id uuid not null references public.pos_skus(id),
  quantity numeric(18, 4) not null check (quantity > 0),
  created_at timestamptz not null default now(),
  unique (request_id, sku_id),
  unique (request_id, line_no)
);

create index if not exists pos_employee_fund_adj_request_lines_request_idx
  on public.pos_employee_fund_adj_request_lines (request_id, line_no);

alter table public.pos_employee_fund_adj_request_lines enable row level security;
revoke all on table public.pos_employee_fund_adj_request_lines from public, anon, authenticated;
grant select, insert, update, delete on table public.pos_employee_fund_adj_request_lines to service_role;

comment on table public.pos_employee_fund_adj_request_lines is
  'Dòng SKU của phiếu cấp/thu hồi quỹ vàng. RPC-only; không grant anon/authenticated.';

-- Phiếu vàng cũ: một dòng tương ứng sku_id trên header.
insert into public.pos_employee_fund_adj_request_lines (request_id, line_no, sku_id, quantity)
select r.id, 1, r.sku_id, r.quantity
from public.pos_employee_fund_adj_requests r
where r.fund_kind = 'GOLD'
  and r.sku_id is not null
  and r.quantity is not null
  and r.quantity > 0
  and not exists (
    select 1 from public.pos_employee_fund_adj_request_lines l where l.request_id = r.id
  );

create or replace function public.pos_employee_fund_adj_create_gold_batch(
  p_op_type text,
  p_staff_account_id uuid,
  p_lines jsonb,
  p_content text default null,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $function$
declare
  v_actor text;
  v_op text := upper(trim(coalesce(p_op_type, '')));
  v_confirm uuid;
  v_id uuid;
  v_code text;
  v_content text;
  v_line jsonb;
  v_sku uuid;
  v_qty integer;
  v_line_no integer := 0;
  v_seen uuid[] := '{}';
  v_total numeric := 0;
  v_store integer;
  v_branch uuid;
  v_sku_code text;
begin
  v_actor := pos_private.require_admin();
  if v_op not in ('ALLOCATE_IN', 'ALLOCATE_OUT') then
    raise exception 'FUND_ADJ_OP_INVALID' using errcode = '22023';
  end if;
  if p_staff_account_id is null then
    raise exception 'FUND_ADJ_STAFF_REQUIRED' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.pos_employee_gold_accounts a
    where a.id = p_staff_account_id and a.kind = 'STAFF' and a.is_active
  ) then
    raise exception 'FUND_ADJ_STAFF_INVALID' using errcode = '22023';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) < 1 then
    raise exception 'FUND_ADJ_QTY_INVALID' using errcode = '22023';
  end if;
  if jsonb_array_length(p_lines) > 2000 then
    raise exception 'FUND_ADJ_LINES_LIMIT' using errcode = '22023';
  end if;

  v_branch := pos_private.require_current_branch_id();
  v_confirm := p_staff_account_id;
  v_content := coalesce(nullif(trim(p_content), ''), v_op);
  v_code := pos_private.next_fund_adj_code('GOLD');

  insert into public.pos_employee_fund_adj_requests (
    code, fund_kind, op_type, status, confirm_account_id, staff_account_id,
    amount_dong, quantity, sku_id, money_kind, content, reason, created_by_email
  ) values (
    v_code, 'GOLD', v_op, 'PENDING', v_confirm, p_staff_account_id,
    null, 0, null, null,
    v_content, nullif(trim(coalesce(p_reason, '')), ''), v_actor
  )
  returning id into v_id;

  for v_line in select value from jsonb_array_elements(p_lines)
  loop
    v_sku := nullif(v_line ->> 'skuId', '')::uuid;
    v_qty := trunc(coalesce((v_line ->> 'quantity')::numeric, 0))::integer;
    if v_sku is null or v_qty <= 0 then
      raise exception 'FUND_ADJ_QTY_INVALID' using errcode = '22023';
    end if;
    if v_sku = any (v_seen) then
      raise exception 'FUND_ADJ_SKU_DUP' using errcode = '22023';
    end if;
    select s.sku into v_sku_code from public.pos_skus s where s.id = v_sku;
    if v_sku_code is null then
      raise exception 'FUND_ADJ_SKU_INVALID' using errcode = '22023';
    end if;
    if v_op = 'ALLOCATE_IN' then
      select coalesce(quantity, 0)::integer into v_store
      from public.pos_inventory_stock
      where sku_id = v_sku and branch_id = v_branch;
      v_store := coalesce(v_store, 0);
      if v_store < v_qty then
        raise exception 'EMP_GOLD_STORE_INSUFFICIENT: % Kho CH chỉ còn %, yêu cầu cấp %',
          v_sku_code, v_store, v_qty
          using errcode = 'P0001';
      end if;
    end if;
    v_seen := array_append(v_seen, v_sku);
    v_line_no := v_line_no + 1;
    v_total := v_total + v_qty;
    insert into public.pos_employee_fund_adj_request_lines (request_id, line_no, sku_id, quantity)
    values (v_id, v_line_no, v_sku, v_qty);
  end loop;

  update public.pos_employee_fund_adj_requests
  set quantity = v_total,
      sku_id = case when v_line_no = 1 then v_seen[1] else null end
  where id = v_id;

  return jsonb_build_object(
    'ok', true, 'id', v_id, 'code', v_code, 'status', 'PENDING',
    'confirmAccountId', v_confirm, 'lineCount', v_line_no, 'quantity', v_total
  );
end;
$function$;

revoke all on function public.pos_employee_fund_adj_create_gold_batch(text, uuid, jsonb, text, text) from public, anon;
grant execute on function public.pos_employee_fund_adj_create_gold_batch(text, uuid, jsonb, text, text) to authenticated, service_role;

create or replace function public.pos_employee_fund_adj_list(
  p_fund_kind text default null,
  p_status text default 'PENDING',
  p_limit integer default 50,
  p_offset integer default 0
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $function$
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
      and r.status = 'PENDING' as "canConfirm",
      coalesce((
        select jsonb_agg(jsonb_build_object(
          'skuId', l.sku_id,
          'skuCode', lsk.sku,
          'skuName', lsk.name,
          'quantity', l.quantity
        ) order by l.line_no)
        from public.pos_employee_fund_adj_request_lines l
        left join public.pos_skus lsk on lsk.id = l.sku_id
        where l.request_id = r.id
      ), '[]'::jsonb) as lines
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
$function$;

create or replace function public.pos_employee_fund_adj_confirm(
  p_request_id uuid,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $function$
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
  v_source_cap uuid;
  v_ledger uuid;
  v_ledger_pool uuid;
  v_ledger_staff uuid;
  v_ledger_cap uuid;
  v_content text;
  v_qty integer;
  v_store_qty integer;
  v_pool_qty integer;
  v_need integer;
  v_line record;
  v_line_count integer := 0;
  v_sku_code text;
  v_line_results jsonb := '[]'::jsonb;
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
    v_content := coalesce(nullif(trim(v_req.content), ''), v_req.op_type);
    if v_req.op_type in ('CAPITAL_IN', 'CAPITAL_OUT') then
      v_qty := trunc(coalesce(v_req.quantity, 0))::integer;
      if v_qty <= 0 or v_req.sku_id is null then
        raise exception 'FUND_ADJ_QTY_INVALID' using errcode = '22023';
      end if;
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

      for v_line in
        select l.sku_id, trunc(l.quantity)::integer as quantity
        from public.pos_employee_fund_adj_request_lines l
        where l.request_id = v_req.id
        order by l.sku_id
      loop
        v_line_count := v_line_count + 1;
        v_qty := v_line.quantity;
        if v_qty <= 0 then
          raise exception 'FUND_ADJ_QTY_INVALID' using errcode = '22023';
        end if;
        select s.sku into v_sku_code from public.pos_skus s where s.id = v_line.sku_id;
        v_source_a := (
          '00000000-0000-4000-8000-' || substr(md5('emp-gold-alloc-a:' || v_key || ':' || v_line.sku_id::text), 1, 12)
        )::uuid;
        v_source_b := (
          '00000000-0000-4000-8000-' || substr(md5('emp-gold-alloc-b:' || v_key || ':' || v_line.sku_id::text), 1, 12)
        )::uuid;
        v_ledger_cap := null;
        v_store_qty := null;

        if v_dir = 'IN' then
          select coalesce(quantity, 0)::integer into v_store_qty
          from public.pos_inventory_stock
          where sku_id = v_line.sku_id
            and branch_id = (select pos_private.require_current_branch_id());
          v_store_qty := coalesce(v_store_qty, 0);
          if v_store_qty < v_qty then
            raise exception 'EMP_GOLD_STORE_INSUFFICIENT: % Kho CH chỉ còn %, yêu cầu cấp %',
              coalesce(v_sku_code, v_line.sku_id::text), v_store_qty, v_qty
              using errcode = 'P0001';
          end if;

          select coalesce(quantity, 0)::integer into v_pool_qty
          from public.pos_employee_gold_stock
          where account_id = v_pool and sku_id = v_line.sku_id
          for update;
          v_pool_qty := coalesce(v_pool_qty, 0);
          v_need := v_qty - v_pool_qty;
          if v_need > 0 then
            v_source_cap := (
              '00000000-0000-4000-8000-' || substr(md5('emp-gold-autocap:' || v_key || ':' || v_line.sku_id::text), 1, 12)
            )::uuid;
            v_ledger_cap := pos_private.employee_gold_post(
              v_pool, v_line.sku_id, 'ADMIN_CAPITAL_IN', 'IN', v_need,
              coalesce(v_content, 'Auto nạp QV-ADMIN khi cấp NV (Q2-B)'),
              v_email, now(), coalesce(v_req.reason, 'auto_capital_on_allocate'),
              'admin_capital', v_pool, null, 'emp_gold_autocapital', v_source_cap, v_group
            );
          end if;

          v_ledger_pool := pos_private.employee_gold_post(
            v_pool, v_line.sku_id, 'ADMIN_ALLOCATE', 'OUT', v_qty, v_content, v_email, now(), v_req.reason,
            'employee_gold_account', v_req.staff_account_id, v_staff_gold.code,
            'emp_gold_allocate', v_source_a, v_group
          );
          v_ledger_staff := pos_private.employee_gold_post(
            v_req.staff_account_id, v_line.sku_id, 'ADMIN_ALLOCATE', 'IN', v_qty, v_content, v_email, now(), v_req.reason,
            'employee_gold_account', v_pool, 'QV-ADMIN',
            'emp_gold_allocate', v_source_b, v_group
          );
        else
          v_ledger_staff := pos_private.employee_gold_post(
            v_req.staff_account_id, v_line.sku_id, 'ADMIN_ALLOCATE', 'OUT', v_qty, v_content, v_email, now(), v_req.reason,
            'employee_gold_account', v_pool, 'QV-ADMIN',
            'emp_gold_allocate', v_source_a, v_group
          );
          v_ledger_pool := pos_private.employee_gold_post(
            v_pool, v_line.sku_id, 'ADMIN_ALLOCATE', 'IN', v_qty, v_content, v_email, now(), v_req.reason,
            'employee_gold_account', v_req.staff_account_id, v_staff_gold.code,
            'emp_gold_allocate', v_source_b, v_group
          );
        end if;

        v_line_results := v_line_results || jsonb_build_array(jsonb_build_object(
          'skuId', v_line.sku_id,
          'quantity', v_qty,
          'poolLedgerId', v_ledger_pool,
          'staffLedgerId', v_ledger_staff,
          'autoCapitalLedgerId', v_ledger_cap,
          'storeQtyGate', v_store_qty
        ));
      end loop;

      -- Phiếu cũ chưa kịp backfill dòng: giữ đường một SKU trên header.
      if v_line_count = 0 then
        if v_req.sku_id is null then
          raise exception 'FUND_ADJ_QTY_INVALID' using errcode = '22023';
        end if;
        v_qty := trunc(coalesce(v_req.quantity, 0))::integer;
        if v_qty <= 0 then
          raise exception 'FUND_ADJ_QTY_INVALID' using errcode = '22023';
        end if;
        v_source_a := (
          '00000000-0000-4000-8000-' || substr(md5('emp-gold-alloc-a:' || v_key), 1, 12)
        )::uuid;
        v_source_b := (
          '00000000-0000-4000-8000-' || substr(md5('emp-gold-alloc-b:' || v_key), 1, 12)
        )::uuid;
        if v_dir = 'IN' then
          select coalesce(quantity, 0)::integer into v_store_qty
          from public.pos_inventory_stock
          where sku_id = v_req.sku_id
            and branch_id = (select pos_private.require_current_branch_id());
          v_store_qty := coalesce(v_store_qty, 0);
          if v_store_qty < v_qty then
            raise exception 'EMP_GOLD_STORE_INSUFFICIENT: Kho CH chỉ còn %, yêu cầu cấp %',
              v_store_qty, v_qty
              using errcode = 'P0001';
          end if;
          select coalesce(quantity, 0)::integer into v_pool_qty
          from public.pos_employee_gold_stock
          where account_id = v_pool and sku_id = v_req.sku_id
          for update;
          v_pool_qty := coalesce(v_pool_qty, 0);
          v_need := v_qty - v_pool_qty;
          if v_need > 0 then
            v_source_cap := (
              '00000000-0000-4000-8000-' || substr(md5('emp-gold-autocap:' || v_key), 1, 12)
            )::uuid;
            v_ledger_cap := pos_private.employee_gold_post(
              v_pool, v_req.sku_id, 'ADMIN_CAPITAL_IN', 'IN', v_need,
              coalesce(v_content, 'Auto nạp QV-ADMIN khi cấp NV (Q2-B)'),
              v_email, now(), coalesce(v_req.reason, 'auto_capital_on_allocate'),
              'admin_capital', v_pool, null, 'emp_gold_autocapital', v_source_cap, v_group
            );
          end if;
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
        v_line_count := 1;
      end if;

      v_apply := jsonb_build_object(
        'ok', true, 'transferGroupId', v_group, 'direction', v_dir,
        'lineCount', v_line_count, 'lines', v_line_results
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
$function$;
