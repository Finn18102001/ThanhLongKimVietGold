-- P23 — Quản lý dòng tiền gộp quỹ phụ (CASH-PHU* / BANK-PHU*) vào tổng tiền cửa hàng.
-- Sổ: docs/pos-big-update/P23-00-CASH-FUND-MAIN-SUB.md
-- Backup: tlkv_backup_20261110._routines__p23 (pos_cashflow_overview, pos_cashflow_period_summary).
-- Contract: `cash` / `bank` = tổng theo loại tiền (id/name = CASH-001 / BANK-001, code = danh sách mã);
-- thêm `accounts` = từng tài khoản sổ quỹ (số dư riêng, dùng cho Nạp/Rút/Chuyển + lọc).
-- Không đổi chữ ký / GRANT (create or replace giữ ACL hiện có). Không bảng mới.

create or replace function public.pos_cashflow_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_today date;
  v_from7 date;
  v_today_start timestamptz;
  v_tomorrow timestamptz;
  v_from7_start timestamptz;
  v_accounts jsonb;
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

  with acc as (
    select a.id, a.code, a.name, a.account_type, a.balance_dong, a.sort_order
    from public.pos_cash_accounts a
    where a.account_type in ('CASH', 'BANK')
      and (a.is_active or a.balance_dong <> 0)
  ),
  today as (
    select
      l.account_id,
      sum(l.amount_dong) filter (where l.direction = 'IN' and l.txn_type <> 'TRANSFER') as in_dong,
      sum(l.amount_dong) filter (where l.direction = 'OUT' and l.txn_type <> 'TRANSFER') as out_dong,
      count(*) as txn_count
    from public.pos_cash_ledger l
    where l.account_id in (select id from acc)
      and l.occurred_at >= v_today_start
      and l.occurred_at < v_tomorrow
    group by l.account_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'id', acc.id,
      'code', acc.code,
      'name', acc.name,
      'accountType', acc.account_type,
      'balanceDong', acc.balance_dong,
      'inTodayDong', coalesce(t.in_dong, 0),
      'outTodayDong', coalesce(t.out_dong, 0),
      'txnToday', coalesce(t.txn_count, 0)
    ) order by acc.sort_order, acc.code), '[]'::jsonb)
  into v_accounts
  from acc
  left join today t on t.account_id = acc.id;

  select case when count(*) = 0 then null else jsonb_build_object(
      'id', max(e->>'id') filter (where e->>'code' = 'CASH-001'),
      'code', string_agg(e->>'code', ' · ' order by x.ord),
      'name', coalesce(max(e->>'name') filter (where e->>'code' = 'CASH-001'), 'Tiền mặt'),
      'accountType', 'CASH',
      'balanceDong', sum((e->>'balanceDong')::bigint),
      'inTodayDong', sum((e->>'inTodayDong')::bigint),
      'outTodayDong', sum((e->>'outTodayDong')::bigint),
      'txnToday', sum((e->>'txnToday')::bigint)
    ) end
  into v_cash
  from jsonb_array_elements(v_accounts) with ordinality as x(e, ord)
  where e->>'accountType' = 'CASH';

  select case when count(*) = 0 then null else jsonb_build_object(
      'id', max(e->>'id') filter (where e->>'code' = 'BANK-001'),
      'code', string_agg(e->>'code', ' · ' order by x.ord),
      'name', coalesce(max(e->>'name') filter (where e->>'code' = 'BANK-001'), 'Ngân hàng'),
      'accountType', 'BANK',
      'balanceDong', sum((e->>'balanceDong')::bigint),
      'inTodayDong', sum((e->>'inTodayDong')::bigint),
      'outTodayDong', sum((e->>'outTodayDong')::bigint),
      'txnToday', sum((e->>'txnToday')::bigint)
    ) end
  into v_bank
  from jsonb_array_elements(v_accounts) with ordinality as x(e, ord)
  where e->>'accountType' = 'BANK';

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
    'accounts', v_accounts,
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
$function$;

create or replace function public.pos_cashflow_period_summary(p_from date, p_to date)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_from_ts timestamptz := (p_from::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh');
  v_to_excl timestamptz := ((p_to + 1)::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh');
  v_accounts jsonb;
  v_cash jsonb;
  v_bank jsonb;
begin
  perform pos_private.require_admin();

  with accounts as (
    select a.id, a.code, a.name, a.account_type, a.sort_order
    from public.pos_cash_accounts a
    where a.account_type in ('CASH', 'BANK')
      and (a.is_active or a.balance_dong <> 0)
  ),
  kpi as (
    select
      a.id,
      a.code,
      a.name,
      a.account_type,
      a.sort_order,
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
      ), 0) as closing_dong
    from accounts a
  )
  select coalesce(jsonb_agg(jsonb_build_object(
      'accountId', id, 'accountCode', code, 'accountName', name,
      'accountType', account_type,
      'openingDong', opening_dong, 'inDong', in_dong, 'outDong', out_dong, 'closingDong', closing_dong
    ) order by sort_order, code), '[]'::jsonb)
  into v_accounts
  from kpi;

  select case when count(*) = 0 then null else jsonb_build_object(
      'accountId', max(e->>'accountId') filter (where e->>'accountCode' = 'CASH-001'),
      'accountCode', string_agg(e->>'accountCode', ' · ' order by x.ord),
      'accountName', coalesce(max(e->>'accountName') filter (where e->>'accountCode' = 'CASH-001'), 'Tiền mặt'),
      'accountType', 'CASH',
      'openingDong', sum((e->>'openingDong')::bigint),
      'inDong', sum((e->>'inDong')::bigint),
      'outDong', sum((e->>'outDong')::bigint),
      'closingDong', sum((e->>'closingDong')::bigint)
    ) end
  into v_cash
  from jsonb_array_elements(v_accounts) with ordinality as x(e, ord)
  where e->>'accountType' = 'CASH';

  select case when count(*) = 0 then null else jsonb_build_object(
      'accountId', max(e->>'accountId') filter (where e->>'accountCode' = 'BANK-001'),
      'accountCode', string_agg(e->>'accountCode', ' · ' order by x.ord),
      'accountName', coalesce(max(e->>'accountName') filter (where e->>'accountCode' = 'BANK-001'), 'Ngân hàng'),
      'accountType', 'BANK',
      'openingDong', sum((e->>'openingDong')::bigint),
      'inDong', sum((e->>'inDong')::bigint),
      'outDong', sum((e->>'outDong')::bigint),
      'closingDong', sum((e->>'closingDong')::bigint)
    ) end
  into v_bank
  from jsonb_array_elements(v_accounts) with ordinality as x(e, ord)
  where e->>'accountType' = 'BANK';

  return jsonb_build_object(
    'from', p_from,
    'to', p_to,
    'cash', v_cash,
    'bank', v_bank,
    'accounts', v_accounts,
    'total', jsonb_build_object(
      'openingDong', coalesce((v_cash->>'openingDong')::bigint, 0) + coalesce((v_bank->>'openingDong')::bigint, 0),
      'inDong', coalesce((v_cash->>'inDong')::bigint, 0) + coalesce((v_bank->>'inDong')::bigint, 0),
      'outDong', coalesce((v_cash->>'outDong')::bigint, 0) + coalesce((v_bank->>'outDong')::bigint, 0),
      'closingDong', coalesce((v_cash->>'closingDong')::bigint, 0) + coalesce((v_bank->>'closingDong')::bigint, 0)
    )
  );
end;
$function$;
