-- P10-04 G2: YC confirm posts CASH-001/BANK-001 via sale/buy payments; dual-path reverse.

create or replace function public.pos_employee_cash_request_confirm(
  p_request_id uuid,
  p_payment_method text default null,
  p_amount_dong bigint default null,
  p_pay_mode text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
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
begin
  perform pos_private.require_pos_user();
  v_email := public.tlkv_current_email();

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

  -- Attribution QT account (not balance gate).
  v_cash_id := pos_private.employee_cash_my_staff_account_id();
  if v_cash_id is null and v_is_admin then v_cash_id := pos_private.employee_cash_admin_pool_id(); end if;
  if v_cash_id is null then raise exception 'EMP_CASH_YC_CONFIRM_NO_ACCOUNT'; end if;
  select * into v_cash from public.pos_employee_cash_accounts where id = v_cash_id for update;
  if not found or not v_cash.is_active then raise exception 'EMP_CASH_ACCOUNT_NOT_FOUND'; end if;

  v_staff_id := v_cash.staff_id;
  v_kind := pos_private.employee_cash_money_kind_from_method(v_method);

  -- P10-04: post shared store cash via payment trigger (no employee_cash_post).
  if v_req.source_type = 'sale' and v_sale.id is not null then
    select id into v_payment_id
    from public.pos_sale_payments
    where idempotency_key = 'yc-confirm:' || v_req.id::text
    limit 1;
    if v_payment_id is null then
      insert into public.pos_sale_payments (
        sale_id, amount_dong, payment_method, paid_at, actor_email, note,
        idempotency_key, received_by_staff_id
      ) values (
        v_sale.id, v_amount, v_method, now(), v_email,
        'P10-04 YC confirm ' || v_req.code,
        'yc-confirm:' || v_req.id::text,
        v_staff_id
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
        buy_id, amount_dong, payment_method, paid_at, actor_email, note, idempotency_key
      ) values (
        v_buy.id, v_amount, v_method, now(), v_email,
        'P10-04 YC confirm ' || v_req.code,
        'yc-confirm:' || v_req.id::text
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
    'moneyKind', v_kind,
    'paymentMethod', v_method,
    'amountDong', v_amount,
    'payMode', v_pay_mode,
    'sourcePaymentStatus', v_status
  );
end;
$$;

-- Dual-path reverse: store-funded YC skip employee ledger (void already refunds payments).
create or replace function pos_private.employee_cash_reverse_requests_for_source(
  p_source_type text,
  p_source_id uuid,
  p_actor_email text,
  p_reason text,
  p_void_ref_type text,
  p_void_ref_id uuid,
  p_void_ref_code text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_src text := lower(trim(coalesce(p_source_type, '')));
  v_actor text := lower(trim(coalesce(p_actor_email, '')));
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_req public.pos_employee_cash_requests%rowtype;
  v_dir text;
  v_ledger uuid;
  v_lines jsonb := '[]'::jsonb;
  v_pending_closed int := 0;
  v_reversed int := 0;
begin
  if v_src not in ('sale', 'buy') then
    raise exception 'EMP_CASH_YC_SOURCE_INVALID' using errcode = '22023';
  end if;
  if p_source_id is null then
    raise exception 'EMP_CASH_YC_SOURCE_REQUIRED' using errcode = '22023';
  end if;
  if v_actor = '' then
    v_actor := 'system';
  end if;
  if v_reason is null then
    v_reason := 'Hủy chứng từ — đảo Quỹ tiền YC';
  end if;

  for v_req in
    select *
    from public.pos_employee_cash_requests
    where source_type = v_src
      and source_id = p_source_id
    order by created_at asc, id asc
    for update
  loop
    if v_req.status = 'REVERSED' then
      v_lines := v_lines || jsonb_build_array(jsonb_build_object(
        'requestId', v_req.id,
        'code', v_req.code,
        'status', 'REVERSED',
        'alreadyReversed', true,
        'reverseLedgerId', v_req.reverse_ledger_id
      ));
      continue;
    end if;

    if v_req.status = 'REJECTED' then
      continue;
    end if;

    if v_req.status = 'PENDING' then
      update public.pos_employee_cash_requests
      set status = 'REJECTED',
          rejected_by_email = v_actor,
          rejected_at = now(),
          reject_reason = left('Hủy chứng từ — đóng YC PENDING. ' || v_reason, 500),
          updated_at = now()
      where id = v_req.id;
      v_pending_closed := v_pending_closed + 1;
      v_lines := v_lines || jsonb_build_array(jsonb_build_object(
        'requestId', v_req.id,
        'code', v_req.code,
        'status', 'REJECTED',
        'closedPending', true
      ));
      continue;
    end if;

    if v_req.status <> 'CONFIRMED' then
      continue;
    end if;

    -- P10-04 store path: payment void already reverses CASH/BANK.
    if v_req.store_payment_id is not null or v_req.ledger_id is null then
      update public.pos_employee_cash_requests
      set status = 'REVERSED',
          reverse_ledger_id = null,
          reversed_at = now(),
          reversed_by_email = v_actor,
          updated_at = now()
      where id = v_req.id;
      v_reversed := v_reversed + 1;
      v_lines := v_lines || jsonb_build_array(jsonb_build_object(
        'requestId', v_req.id,
        'code', v_req.code,
        'kind', v_req.kind,
        'amountDong', v_req.amount_dong,
        'storePaymentId', v_req.store_payment_id,
        'status', 'REVERSED',
        'storePath', true
      ));
      continue;
    end if;

    if v_req.cash_account_id is null then
      raise exception 'EMP_CASH_YC_REVERSE_NO_ACCOUNT: %', v_req.code using errcode = 'P0001';
    end if;

    if v_req.kind = 'THU' then
      v_dir := 'OUT';
    elsif v_req.kind = 'CHI' then
      v_dir := 'IN';
    else
      raise exception 'EMP_CASH_YC_KIND_INVALID: %', v_req.code using errcode = '22023';
    end if;

    if v_dir = 'OUT' then
      v_ledger := pos_private.employee_cash_post_allow_negative(
        v_req.cash_account_id,
        'VOID_REVERSAL',
        v_dir,
        v_req.amount_dong,
        format(
          'Hủy %s — đảo %s %s (%s). %s',
          coalesce(p_void_ref_code, p_void_ref_type, 'chung-tu'),
          v_req.kind,
          v_req.code,
          to_char(v_req.amount_dong, 'FM999,999,999,999'),
          v_reason
        ),
        v_actor,
        now(),
        v_reason,
        coalesce(p_void_ref_type, 'EMP_CASH_YC_VOID'),
        coalesce(p_void_ref_id, v_req.id),
        coalesce(p_void_ref_code, v_req.source_code, v_req.code),
        'emp_cash_yc_void',
        v_req.id,
        null
      );
    else
      v_ledger := pos_private.employee_cash_post(
        v_req.cash_account_id,
        'VOID_REVERSAL',
        v_dir,
        v_req.amount_dong,
        format(
          'Hủy %s — đảo %s %s (%s). %s',
          coalesce(p_void_ref_code, p_void_ref_type, 'chung-tu'),
          v_req.kind,
          v_req.code,
          to_char(v_req.amount_dong, 'FM999,999,999,999'),
          v_reason
        ),
        v_actor,
        now(),
        v_reason,
        coalesce(p_void_ref_type, 'EMP_CASH_YC_VOID'),
        coalesce(p_void_ref_id, v_req.id),
        coalesce(p_void_ref_code, v_req.source_code, v_req.code),
        'emp_cash_yc_void',
        v_req.id,
        null
      );
    end if;

    update public.pos_employee_cash_requests
    set status = 'REVERSED',
        reverse_ledger_id = v_ledger,
        reversed_at = now(),
        reversed_by_email = v_actor,
        updated_at = now()
    where id = v_req.id;

    v_reversed := v_reversed + 1;
    v_lines := v_lines || jsonb_build_array(jsonb_build_object(
      'requestId', v_req.id,
      'code', v_req.code,
      'kind', v_req.kind,
      'amountDong', v_req.amount_dong,
      'cashAccountId', v_req.cash_account_id,
      'status', 'REVERSED',
      'reverseLedgerId', v_ledger,
      'direction', v_dir
    ));
  end loop;

  return jsonb_build_object(
    'ok', true,
    'sourceType', v_src,
    'sourceId', p_source_id,
    'reversedCount', v_reversed,
    'pendingClosedCount', v_pending_closed,
    'lines', v_lines
  );
end;
$$;
