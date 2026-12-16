-- PERF: cashflow + invoice list date filters use timestamptz bounds (index-friendly).
-- Also: pos_cashflow_period_summary replaces 4x pos_cashflow_list for KPI.
-- Snapshot → tlkv_backup_20261110.
-- ECO0692_ANHNT - perf-cashflow-invoice - 16/12/2026

do $$
begin
  create schema if not exists tlkv_backup_20261110;
  create table if not exists tlkv_backup_20261110._routines_perf_date_bounds_20261216 (
    saved_at timestamptz not null default now(),
    schema_name text not null,
    proname text not null,
    identity_args text not null,
    definition text not null,
    primary key (schema_name, proname, identity_args, saved_at)
  );
  insert into tlkv_backup_20261110._routines_perf_date_bounds_20261216 (
    schema_name, proname, identity_args, definition
  )
  select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid), pg_get_functiondef(p.oid)
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname in (
      'pos_cashflow_overview',
      'pos_cashflow_list',
      'pos_list_documents',
      'pos_cashflow_period_summary'
    );
end $$;

create or replace function public.pos_cashflow_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_today date;
  v_from7 date;
  v_today_start timestamptz;
  v_tomorrow timestamptz;
  v_from7_start timestamptz;
  v_cash jsonb;
  v_bank jsonb;
  v_total bigint;
  v_in7 bigint;
  v_out7 bigint;
  v_recv bigint;
  v_pay bigint;
  v_pay_buys bigint;
  v_pay_receipts bigint;
  v_stock_capital bigint;
begin
  perform pos_private.require_admin();
  v_today := (timezone('Asia/Ho_Chi_Minh', now()))::date;
  v_from7 := v_today - 6;
  v_today_start := (v_today::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh');
  v_tomorrow := ((v_today + 1)::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh');
  v_from7_start := (v_from7::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh');

  select jsonb_build_object(
    'id', a.id, 'code', a.code, 'name', a.name, 'accountType', a.account_type,
    'balanceDong', a.balance_dong,
    'inTodayDong', coalesce((
      select sum(l.amount_dong) from public.pos_cash_ledger l
      where l.account_id = a.id and l.direction = 'IN' and l.txn_type <> 'TRANSFER'
        and l.occurred_at >= v_today_start and l.occurred_at < v_tomorrow
    ), 0),
    'outTodayDong', coalesce((
      select sum(l.amount_dong) from public.pos_cash_ledger l
      where l.account_id = a.id and l.direction = 'OUT' and l.txn_type <> 'TRANSFER'
        and l.occurred_at >= v_today_start and l.occurred_at < v_tomorrow
    ), 0),
    'txnToday', coalesce((
      select count(*) from public.pos_cash_ledger l
      where l.account_id = a.id
        and l.occurred_at >= v_today_start and l.occurred_at < v_tomorrow
    ), 0)
  ) into v_cash
  from public.pos_cash_accounts a where a.code = 'CASH-001';

  select jsonb_build_object(
    'id', a.id, 'code', a.code, 'name', a.name, 'accountType', a.account_type,
    'balanceDong', a.balance_dong,
    'inTodayDong', coalesce((
      select sum(l.amount_dong) from public.pos_cash_ledger l
      where l.account_id = a.id and l.direction = 'IN' and l.txn_type <> 'TRANSFER'
        and l.occurred_at >= v_today_start and l.occurred_at < v_tomorrow
    ), 0),
    'outTodayDong', coalesce((
      select sum(l.amount_dong) from public.pos_cash_ledger l
      where l.account_id = a.id and l.direction = 'OUT' and l.txn_type <> 'TRANSFER'
        and l.occurred_at >= v_today_start and l.occurred_at < v_tomorrow
    ), 0),
    'txnToday', coalesce((
      select count(*) from public.pos_cash_ledger l
      where l.account_id = a.id
        and l.occurred_at >= v_today_start and l.occurred_at < v_tomorrow
    ), 0)
  ) into v_bank
  from public.pos_cash_accounts a where a.code = 'BANK-001';

  v_total := coalesce((v_cash->>'balanceDong')::bigint, 0)
           + coalesce((v_bank->>'balanceDong')::bigint, 0);

  select coalesce(sum(case when direction = 'IN' then amount_dong else 0 end), 0),
         coalesce(sum(case when direction = 'OUT' then amount_dong else 0 end), 0)
  into v_in7, v_out7
  from public.pos_cash_ledger
  where txn_type <> 'TRANSFER'
    and occurred_at >= v_from7_start
    and occurred_at < v_tomorrow;

  select coalesce(sum(s.remaining_dong), 0)
  into v_recv
  from public.pos_sales s
  where s.transaction_type in ('PREORDER', 'DEPOSIT')
    and s.status = 'COMPLETED'
    and s.voided_at is null
    and s.remaining_dong > 0
    and s.fulfillment_status is distinct from 'CANCELLED';

  select coalesce(sum(b.remaining_dong), 0)
  into v_pay_buys
  from public.pos_buys b
  where b.status = 'COMPLETED'
    and b.remaining_dong > 0;

  select coalesce(sum(r.remaining_dong), 0)
  into v_pay_receipts
  from public.pos_purchase_receipts r
  where r.voided_at is null
    and r.remaining_dong > 0
    and coalesce(r.goods_status, '') is distinct from 'CANCELLED';

  v_pay := v_pay_buys + v_pay_receipts;

  select coalesce(sum(s.quantity::bigint * coalesce(s.last_cost_dong, 0)), 0)
  into v_stock_capital
  from public.pos_inventory_stock s
  where s.quantity > 0;

  return jsonb_build_object(
    'businessDate', v_today,
    'cash', v_cash,
    'bank', v_bank,
    'availableDong', v_total,
    'sevenDay', jsonb_build_object(
      'inDong', v_in7,
      'outDong', v_out7,
      'netDong', v_in7 - v_out7
    ),
    'receivableDong', v_recv,
    'payableDong', v_pay,
    'stockCapitalDong', v_stock_capital
  );
end;
$$;

create or replace function public.pos_cashflow_list(
  p_from date,
  p_to date,
  p_account_id uuid default null,
  p_txn_type text default null,
  p_direction text default null,
  p_q text default null,
  p_limit integer default 100,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_items jsonb;
  v_total integer;
  v_in bigint;
  v_out bigint;
  v_from_ts timestamptz := (p_from::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh');
  v_to_excl timestamptz := ((p_to + 1)::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh');
begin
  perform pos_private.require_admin();

  select count(*),
         coalesce(sum(case when l.direction = 'IN' and l.txn_type <> 'TRANSFER' then l.amount_dong else 0 end), 0),
         coalesce(sum(case when l.direction = 'OUT' and l.txn_type <> 'TRANSFER' then l.amount_dong else 0 end), 0)
  into v_total, v_in, v_out
  from public.pos_cash_ledger l
  join public.pos_cash_accounts a on a.id = l.account_id
  where l.occurred_at >= v_from_ts
    and l.occurred_at < v_to_excl
    and (p_account_id is null or l.account_id = p_account_id)
    and (p_txn_type is null or p_txn_type = '' or l.txn_type = p_txn_type)
    and (p_direction is null or p_direction = '' or l.direction = p_direction)
    and (
      p_q is null or trim(p_q) = ''
      or l.content ilike '%' || trim(p_q) || '%'
      or coalesce(l.reference_code, '') ilike '%' || trim(p_q) || '%'
      or l.actor_email ilike '%' || trim(p_q) || '%'
    );

  select coalesce(jsonb_agg(row_to_json(t)::jsonb), '[]'::jsonb)
  into v_items
  from (
    select
      l.id,
      l.occurred_at as "occurredAt",
      l.txn_type as "txnType",
      l.direction,
      l.amount_dong as "amountDong",
      l.balance_after_dong as "balanceAfterDong",
      l.content,
      a.code as "accountCode",
      a.name as "accountName",
      l.reference_code as "referenceCode",
      l.actor_email as "actorEmail",
      coalesce(c_sale.name, c_buy.name, c_inv.name, c_buy_void.name) as "customerName",
      coalesce(
        c_sale.citizen_id,
        c_buy.citizen_id,
        c_inv.citizen_id,
        c_buy_void.citizen_id
      ) as "customerCitizenId"
    from public.pos_cash_ledger l
    join public.pos_cash_accounts a on a.id = l.account_id
    left join public.pos_sales s
      on l.reference_type = 'sale' and s.id = l.reference_id
    left join public.pos_customers c_sale
      on c_sale.id = s.customer_id
    left join public.pos_buys b
      on l.reference_type = 'buy' and b.id = l.reference_id
    left join public.pos_customers c_buy
      on c_buy.id = b.customer_id
    left join public.pos_invoices inv
      on l.reference_type = 'INVOICE_VOID' and inv.id = l.reference_id
    left join public.pos_customers c_inv
      on c_inv.id = inv.customer_id
    left join public.pos_buys b_void
      on l.reference_type = 'BUY_VOID' and b_void.id = l.reference_id
    left join public.pos_customers c_buy_void
      on c_buy_void.id = b_void.customer_id
    where l.occurred_at >= v_from_ts
      and l.occurred_at < v_to_excl
      and (p_account_id is null or l.account_id = p_account_id)
      and (p_txn_type is null or p_txn_type = '' or l.txn_type = p_txn_type)
      and (p_direction is null or p_direction = '' or l.direction = p_direction)
      and (
        p_q is null or trim(p_q) = ''
        or l.content ilike '%' || trim(p_q) || '%'
        or coalesce(l.reference_code, '') ilike '%' || trim(p_q) || '%'
        or l.actor_email ilike '%' || trim(p_q) || '%'
      )
    order by l.occurred_at desc, l.created_at desc
    limit greatest(1, least(coalesce(p_limit, 100), 5000))
    offset greatest(0, coalesce(p_offset, 0))
  ) t;

  return jsonb_build_object(
    'items', v_items,
    'total', v_total,
    'sumInDong', v_in,
    'sumOutDong', v_out,
    'netDong', v_in - v_out
  );
end;
$$;

create or replace function public.pos_cashflow_period_summary(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_from_ts timestamptz := (p_from::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh');
  v_to_excl timestamptz := ((p_to + 1)::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh');
  v_cash jsonb;
  v_bank jsonb;
begin
  perform pos_private.require_admin();

  with accounts as (
    select a.id, a.code, a.name, a.account_type
    from public.pos_cash_accounts a
    where a.code in ('CASH-001', 'BANK-001')
  ),
  kpi as (
    select
      a.id,
      a.code,
      a.name,
      a.account_type,
      coalesce((
        select l.balance_after_dong
        from public.pos_cash_ledger l
        where l.account_id = a.id
          and l.occurred_at < v_from_ts
        order by l.occurred_at desc, l.created_at desc
        limit 1
      ), 0) as opening_dong,
      coalesce((
        select sum(l.amount_dong)
        from public.pos_cash_ledger l
        where l.account_id = a.id
          and l.direction = 'IN'
          and l.txn_type <> 'TRANSFER'
          and l.occurred_at >= v_from_ts
          and l.occurred_at < v_to_excl
      ), 0) as in_dong,
      coalesce((
        select sum(l.amount_dong)
        from public.pos_cash_ledger l
        where l.account_id = a.id
          and l.direction = 'OUT'
          and l.txn_type <> 'TRANSFER'
          and l.occurred_at >= v_from_ts
          and l.occurred_at < v_to_excl
      ), 0) as out_dong,
      coalesce((
        select l.balance_after_dong
        from public.pos_cash_ledger l
        where l.account_id = a.id
          and l.occurred_at < v_to_excl
        order by l.occurred_at desc, l.created_at desc
        limit 1
      ), coalesce((
        select l.balance_after_dong
        from public.pos_cash_ledger l
        where l.account_id = a.id
          and l.occurred_at < v_from_ts
        order by l.occurred_at desc, l.created_at desc
        limit 1
      ), 0)) as closing_dong
    from accounts a
  )
  select
    (select jsonb_build_object(
      'accountId', id, 'accountCode', code, 'accountName', name,
      'accountType', account_type,
      'openingDong', opening_dong, 'inDong', in_dong, 'outDong', out_dong, 'closingDong', closing_dong
    ) from kpi where code = 'CASH-001'),
    (select jsonb_build_object(
      'accountId', id, 'accountCode', code, 'accountName', name,
      'accountType', account_type,
      'openingDong', opening_dong, 'inDong', in_dong, 'outDong', out_dong, 'closingDong', closing_dong
    ) from kpi where code = 'BANK-001')
  into v_cash, v_bank;

  return jsonb_build_object(
    'from', p_from,
    'to', p_to,
    'cash', v_cash,
    'bank', v_bank,
    'total', jsonb_build_object(
      'openingDong', coalesce((v_cash->>'openingDong')::bigint, 0) + coalesce((v_bank->>'openingDong')::bigint, 0),
      'inDong', coalesce((v_cash->>'inDong')::bigint, 0) + coalesce((v_bank->>'inDong')::bigint, 0),
      'outDong', coalesce((v_cash->>'outDong')::bigint, 0) + coalesce((v_bank->>'outDong')::bigint, 0),
      'closingDong', coalesce((v_cash->>'closingDong')::bigint, 0) + coalesce((v_bank->>'closingDong')::bigint, 0)
    )
  );
end;
$$;

-- patched pos_list_documents appended below
CREATE OR REPLACE FUNCTION public.pos_list_documents(p_document_type text DEFAULT NULL::text, p_payment_status text DEFAULT NULL::text, p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date, p_q text DEFAULT NULL::text, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0, p_payment_method text DEFAULT NULL::text, p_receive_account_kind text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_limit int := least(greatest(coalesce(p_limit, 20), 1), 100);
  v_offset int := greatest(coalesce(p_offset, 0), 0);
  v_q text := nullif(lower(trim(coalesce(p_q, ''))), '');
  v_q_doc boolean := v_q is not null and v_q ~ '^[0-9a-z\-]+$' and v_q ~ '[0-9]';
  v_total int;
  v_items jsonb;
  v_actor text;
  v_admin boolean;
  v_method text := nullif(upper(trim(coalesce(p_payment_method, ''))), '');
  v_kind text := nullif(upper(trim(coalesce(p_receive_account_kind, ''))), '');
  -- PERF: VN day bounds as timestamptz so issued_at indexes can be used
  v_from_ts timestamptz := case
    when p_from is null then null
    else (p_from::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh')
  end;
  v_to_excl timestamptz := case
    when p_to is null then null
    else ((p_to + 1)::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh')
  end;
begin
  v_actor := pos_private.require_pos_user();
  v_admin := public.tlkv_can_admin_read();

  if p_document_type is not null and p_document_type not in (
    'SALE_TO_CUSTOMER', 'PURCHASE_FROM_CUSTOMER', 'STOCK_RECEIPT'
  ) then
    raise exception 'Loai chung tu khong hop le' using errcode = '22023';
  end if;
  if p_payment_status is not null and btrim(p_payment_status) <> '' then
    if exists (
      select 1
      from unnest(string_to_array(replace(upper(btrim(p_payment_status)), ' ', ''), ',')) as s(code)
      where code is distinct from ''
        and code not in ('UNPAID', 'PARTIALLY_PAID', 'PAID', 'OVERDUE', 'VOIDED')
    ) then
      raise exception 'Trang thai thanh toan khong hop le' using errcode = '22023';
    end if;
  end if;
  if v_method is not null and v_method not in ('CASH', 'TRANSFER') then
    raise exception 'Phuong thuc thanh toan khong hop le' using errcode = '22023';
  end if;
  if v_kind is not null and v_kind not in ('COMPANY', 'PERSONAL') then
    raise exception 'Loai tai khoan khong hop le' using errcode = '22023';
  end if;

  with docs as (
    select
      i.id,
      i.invoice_no as document_no,
      'SALE_TO_CUSTOMER'::text as document_type,
      i.issued_at,
      c.name as party_name,
      c.phone as party_phone,
      s.total_dong,
      s.paid_dong,
      s.remaining_dong,
      s.payment_status,
      s.payment_method,
      s.sale_no as ref_no,
      s.transaction_type::text as transaction_type,
      coalesce(
        s.fulfillment_status::text,
        case
          when s.transaction_type::text in ('PREORDER', 'DEPOSIT') then 'UNFULFILLED'
          else 'DELIVERED'
        end
      ) as fulfillment_status,
      (i.status = 'VOIDED' or i.voided_at is not null or s.status = 'VOIDED') as is_voided,
      s.note
    from public.pos_invoices i
    join public.pos_sales s on s.id = i.sale_id
    join public.pos_customers c on c.id = i.customer_id
    where (
        (
          s.status = 'COMPLETED'
          and i.status is distinct from 'VOIDED'
          and i.voided_at is null
        )
        or i.status = 'VOIDED'
        or i.voided_at is not null
        or s.status = 'VOIDED'
      )
      and (v_admin or lower(trim(coalesce(i.actor_email, s.actor_email, ''))) = v_actor)
      and (p_document_type is null or p_document_type = 'SALE_TO_CUSTOMER')
      and (v_from_ts is null or i.issued_at >= v_from_ts)
      and (v_to_excl is null or i.issued_at < v_to_excl)
      and (
        pos_private.document_payment_status_matches(
          p_payment_status,
          s.payment_status,
          (i.status = 'VOIDED' or i.voided_at is not null or s.status = 'VOIDED')
        )
      )
      and (
        v_q is null
        or i.invoice_no ilike '%' || v_q || '%'
        or s.sale_no ilike '%' || v_q || '%'
        or c.phone ilike '%' || v_q || '%'
        or (not v_q_doc and c.name ilike '%' || v_q || '%')
      )
      and (
        v_method is null
        or exists (
          select 1 from public.pos_sale_payments sp
          where sp.sale_id = s.id and sp.payment_method = v_method
        )
        or (
          not exists (select 1 from public.pos_sale_payments sp where sp.sale_id = s.id)
          and (s.payment_method = v_method or s.payment_method = 'MIXED')
        )
        or exists (
          select 1 from public.pos_employee_cash_requests y
          where y.source_type = 'sale' and y.source_id = s.id
            and y.payment_method = v_method
            and y.status is distinct from 'REJECTED'
        )
      )
      and (
        v_kind is null
        or exists (
          select 1 from public.pos_sale_payments sp
          where sp.sale_id = s.id
            and sp.payment_method = 'TRANSFER'
            and sp.receive_account_kind = v_kind
        )
        or exists (
          select 1 from public.pos_employee_cash_requests y
          where y.source_type = 'sale' and y.source_id = s.id
            and y.payment_method = 'TRANSFER'
            and y.receive_account_kind = v_kind
            and y.status is distinct from 'REJECTED'
        )
      )

    union all

    select
      b.id,
      b.buy_no,
      'PURCHASE_FROM_CUSTOMER',
      coalesce(b.completed_at, b.created_at),
      coalesce(b.customer_name_snapshot, c.name),
      coalesce(b.customer_phone_snapshot, c.phone),
      b.total_dong,
      b.paid_dong,
      b.remaining_dong,
      b.payment_status,
      b.payment_method,
      b.buy_no,
      'SALE'::text,
      'DELIVERED'::text,
      (b.status = 'VOIDED' or b.voided_at is not null) as is_voided,
      b.note
    from public.pos_buys b
    join public.pos_customers c on c.id = b.customer_id
    where (
        (
          b.status = 'COMPLETED'
          or (
            b.status = 'PROCESSING'
            and b.workflow_status in ('INVOICE_ISSUED', 'FORM02_READY')
          )
        )
        or b.status = 'VOIDED'
        or b.voided_at is not null
      )
      and (p_document_type is null or p_document_type = 'PURCHASE_FROM_CUSTOMER')
      and (v_from_ts is null or coalesce(b.completed_at, b.created_at) >= v_from_ts)
      and (v_to_excl is null or coalesce(b.completed_at, b.created_at) < v_to_excl)
      and (
        pos_private.document_payment_status_matches(
          p_payment_status,
          b.payment_status,
          (b.status = 'VOIDED' or b.voided_at is not null)
        )
      )
      and (
        v_q is null
        or b.buy_no ilike '%' || v_q || '%'
        or coalesce(b.customer_phone_snapshot, c.phone) ilike '%' || v_q || '%'
        or (
          not v_q_doc
          and coalesce(b.customer_name_snapshot, c.name) ilike '%' || v_q || '%'
        )
      )
      and (
        v_method is null
        or exists (
          select 1 from public.pos_buy_payments bp
          where bp.buy_id = b.id and bp.payment_method = v_method
        )
        or (
          not exists (select 1 from public.pos_buy_payments bp where bp.buy_id = b.id)
          and (
            b.payment_method = v_method
            or b.payment_method = 'MIXED'
            or (
              b.status = 'PROCESSING'
              and (b.payment_method = v_method or b.payment_method = 'MIXED')
            )
          )
        )
        or exists (
          select 1 from public.pos_employee_cash_requests y
          where y.source_type = 'buy' and y.source_id = b.id
            and y.payment_method = v_method
            and y.status is distinct from 'REJECTED'
        )
      )
      and (
        v_kind is null
        or exists (
          select 1 from public.pos_buy_payments bp
          where bp.buy_id = b.id
            and bp.payment_method = 'TRANSFER'
            and bp.receive_account_kind = v_kind
        )
        or (
          not exists (select 1 from public.pos_buy_payments bp where bp.buy_id = b.id)
          and b.payment_method = 'TRANSFER'
          and b.receive_account_kind = v_kind
        )
        or exists (
          select 1 from public.pos_employee_cash_requests y
          where y.source_type = 'buy' and y.source_id = b.id
            and y.payment_method = 'TRANSFER'
            and y.receive_account_kind = v_kind
            and y.status is distinct from 'REJECTED'
        )
      )

    union all

    select
      r.id,
      r.receipt_no,
      'STOCK_RECEIPT',
      coalesce(r.completed_at, r.received_at, r.created_at),
      r.supplier_name,
      null::text,
      r.total_dong,
      r.paid_dong,
      r.remaining_dong,
      r.payment_status,
      r.payment_method,
      r.receipt_no,
      'SALE'::text,
      'DELIVERED'::text,
      (
        r.document_status = 'CANCELLED'
        or coalesce(r.status, '') = 'CANCELLED'
        or r.voided_at is not null
      ) as is_voided,
      r.note
    from public.pos_purchase_receipts r
    where (
        r.document_status = 'COMPLETED'
        or r.document_status = 'CANCELLED'
        or r.voided_at is not null
      )
      and (p_document_type is null or p_document_type = 'STOCK_RECEIPT')
      and (v_from_ts is null or coalesce(r.completed_at, r.received_at, r.created_at) >= v_from_ts)
      and (v_to_excl is null or coalesce(r.completed_at, r.received_at, r.created_at) < v_to_excl)
      and (
        pos_private.document_payment_status_matches(
          p_payment_status,
          r.payment_status,
          (
            r.document_status = 'CANCELLED'
            or coalesce(r.status, '') = 'CANCELLED'
            or r.voided_at is not null
          )
        )
      )
      and (
        v_q is null
        or r.receipt_no ilike '%' || v_q || '%'
        or (not v_q_doc and r.supplier_name ilike '%' || v_q || '%')
      )
      and (v_method is null or r.payment_method = v_method or r.payment_method = 'MIXED')
      and (v_kind is null)
  ),
  counted as (
    select count(*)::int as total from docs
  ),
  paged as (
    select
      d.id,
      d.document_no as "documentNo",
      d.document_type as "documentType",
      d.issued_at as "issuedAt",
      d.party_name as "partyName",
      d.party_phone as "partyPhone",
      d.total_dong as "totalDong",
      d.paid_dong as "paidDong",
      d.remaining_dong as "remainingDong",
      d.payment_status as "paymentStatus",
      d.payment_method as "paymentMethod",
      d.ref_no as "refNo",
      d.transaction_type as "transactionType",
      d.fulfillment_status as "fulfillmentStatus",
      d.is_voided as "isVoided",
      nullif(trim(coalesce(d.note, '')), '') as "note"
    from docs d
    order by d.issued_at desc
    limit v_limit offset v_offset
  )
  select
    (select total from counted),
    coalesce((select jsonb_agg(to_jsonb(p)) from paged p), '[]'::jsonb)
  into v_total, v_items;

  return jsonb_build_object(
    'items', v_items,
    'total', v_total,
    'limit', v_limit,
    'offset', v_offset
  );
end;
$function$;

revoke all on function public.pos_cashflow_overview() from public, anon;
grant execute on function public.pos_cashflow_overview() to authenticated;

revoke all on function public.pos_cashflow_list(date, date, uuid, text, text, text, integer, integer) from public, anon;
grant execute on function public.pos_cashflow_list(date, date, uuid, text, text, text, integer, integer) to authenticated;

revoke all on function public.pos_cashflow_period_summary(date, date) from public, anon;
grant execute on function public.pos_cashflow_period_summary(date, date) to authenticated;

revoke all on function public.pos_list_documents(text, text, date, date, text, integer, integer, text, text)
  from public, anon;
grant execute on function public.pos_list_documents(text, text, date, date, text, integer, integer, text, text)
  to authenticated;
