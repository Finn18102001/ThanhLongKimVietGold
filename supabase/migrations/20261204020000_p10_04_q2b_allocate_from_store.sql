-- P10-04 Q2 → B (2026-12-04): Admin cấp vàng theo tồn Kho CH.
-- Confirm ALLOCATE_IN: gate pos_inventory_stock; tự CAPITAL_IN shortfall vào QV-ADMIN rồi OUT+IN như cũ.
-- Snapshot: giữ ledger; không xóa CAPITAL thủ công.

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

      -- Q2-B: ALLOCATE_IN gate theo tồn cửa hàng; tự bù QV-ADMIN nếu thiếu trước khi OUT.
      if v_dir = 'IN' then
        select coalesce(quantity, 0)::integer into v_store_qty
        from public.pos_inventory_stock
        where sku_id = v_req.sku_id;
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
      v_apply := jsonb_build_object(
        'ok', true, 'transferGroupId', v_group, 'poolLedgerId', v_ledger_pool,
        'staffLedgerId', v_ledger_staff, 'direction', v_dir,
        'autoCapitalLedgerId', v_ledger_cap, 'storeQtyGate', v_store_qty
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

revoke all on function public.pos_employee_fund_adj_confirm(uuid, text) from public, anon;
grant execute on function public.pos_employee_fund_adj_confirm(uuid, text) to authenticated, service_role;

comment on function public.pos_employee_fund_adj_confirm(uuid, text) is
  'P10-04 Q2-B: GOLD ALLOCATE_IN gated by store stock; auto CAPITAL_IN shortfall to QV-ADMIN then allocate.';
