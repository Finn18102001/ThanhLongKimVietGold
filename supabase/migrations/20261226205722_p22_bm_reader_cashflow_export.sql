-- P22: BRANCH_MANAGER / ADMIN_VIEWER đọc dòng tiền + xuất báo cáo theo cơ sở.
-- Backup function: tlkv_backup_20261110._p22_bm_reader_fn
-- Ghi (nạp/rút/chuyển quỹ) vẫn require_admin().

CREATE OR REPLACE FUNCTION public.pos_cashflow_list(p_from date, p_to date, p_account_id uuid DEFAULT NULL::uuid, p_txn_type text DEFAULT NULL::text, p_direction text DEFAULT NULL::text, p_q text DEFAULT NULL::text, p_limit integer DEFAULT 100, p_offset integer DEFAULT 0, p_all_branches boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_items jsonb;
  v_total integer;
  v_in bigint;
  v_out bigint;
  v_from_ts timestamptz := (p_from::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh');
  v_to_excl timestamptz := ((p_to + 1)::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh');
begin
  perform pos_private.require_admin_reader();

  select count(*),
         coalesce(sum(case when l.direction = 'IN' and l.txn_type <> 'TRANSFER' then l.amount_dong else 0 end), 0),
         coalesce(sum(case when l.direction = 'OUT' and l.txn_type <> 'TRANSFER' then l.amount_dong else 0 end), 0)
  into v_total, v_in, v_out
  from public.pos_cash_ledger l
  join public.pos_cash_accounts a on a.id = l.account_id
  where pos_private.report_branch_ok(l.branch_id, p_all_branches)
    and l.occurred_at >= v_from_ts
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
      coalesce((select brn.name from public.pos_branches brn where brn.id = l.branch_id), '') as "branchName",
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
    where pos_private.report_branch_ok(l.branch_id, p_all_branches)
    and l.occurred_at >= v_from_ts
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
$function$;

CREATE OR REPLACE FUNCTION public.pos_cashflow_overview(p_all_branches boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
  perform pos_private.require_admin_reader();
  v_today := (timezone('Asia/Ho_Chi_Minh', now()))::date;
  v_from7 := v_today - 6;
  v_today_start := (v_today::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh');
  v_tomorrow := ((v_today + 1)::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh');
  v_from7_start := (v_from7::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh');

  with acc as (
    select a.id, a.code, a.name, a.account_type, a.balance_dong, a.sort_order
    from public.pos_cash_accounts a
    where pos_private.report_branch_ok(a.branch_id, p_all_branches)
      and a.account_type in ('CASH', 'BANK')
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
    and pos_private.report_branch_ok(branch_id, p_all_branches)
    and occurred_at >= v_from7_start
    and occurred_at < v_tomorrow;

  select coalesce(sum(s.remaining_dong), 0)
  into v_recv
  from public.pos_sales s
  where pos_private.report_branch_ok(s.branch_id, p_all_branches)
    and s.transaction_type in ('PREORDER', 'DEPOSIT')
    and s.status = 'COMPLETED'
    and s.voided_at is null
    and s.remaining_dong > 0
    and s.fulfillment_status is distinct from 'CANCELLED';

  select coalesce(sum(b.remaining_dong), 0)
  into v_pay_buys
  from public.pos_buys b
  where pos_private.report_branch_ok(b.branch_id, p_all_branches)
    and b.status = 'COMPLETED'
    and b.remaining_dong > 0;

  select coalesce(sum(r.remaining_dong), 0)
  into v_pay_receipts
  from public.pos_purchase_receipts r
  where pos_private.report_branch_ok(r.branch_id, p_all_branches)
    and r.voided_at is null
    and r.remaining_dong > 0
    and coalesce(r.goods_status, '') is distinct from 'CANCELLED';

  v_pay := v_pay_buys + v_pay_receipts;

  select coalesce(sum(s.quantity::bigint * coalesce(s.last_cost_dong, 0)), 0)
  into v_stock_capital
  from public.pos_inventory_stock s
  where s.quantity > 0 and pos_private.report_branch_ok(s.branch_id, p_all_branches);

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

CREATE OR REPLACE FUNCTION public.pos_cashflow_period_summary(p_from date, p_to date, p_all_branches boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_from_ts timestamptz := (p_from::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh');
  v_to_excl timestamptz := ((p_to + 1)::timestamp without time zone AT TIME ZONE 'Asia/Ho_Chi_Minh');
  v_accounts jsonb;
  v_cash jsonb;
  v_bank jsonb;
begin
  perform pos_private.require_admin_reader();

  with accounts as (
    select a.id, a.code, a.name, a.account_type, a.sort_order
    from public.pos_cash_accounts a
    where pos_private.report_branch_ok(a.branch_id, p_all_branches)
      and a.account_type in ('CASH', 'BANK')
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

CREATE OR REPLACE FUNCTION public.pos_export_transactions(p_from date, p_to date, p_all_branches boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform pos_private.require_admin_reader();
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'Khoảng ngày không hợp lệ' using errcode = '22023';
  end if;
  return coalesce((
    with sale_scope as (
      select s.*
      from public.pos_sales s
      where pos_private.report_branch_ok(s.branch_id, p_all_branches)
        and s.status in ('COMPLETED', 'VOIDED')
        and coalesce(s.completed_at, s.created_at)::date >= p_from
        and coalesce(s.completed_at, s.created_at)::date <= p_to
    ),
    buy_scope as (
      select b.*
      from public.pos_buys b
      where pos_private.report_branch_ok(b.branch_id, p_all_branches)
        and b.status in ('COMPLETED', 'VOIDED')
        and coalesce(b.completed_at, b.created_at)::date >= p_from
        and coalesce(b.completed_at, b.created_at)::date <= p_to
    ),
    sku_ids as (
      select distinct si.sku_id as id
      from sale_scope s
      join public.pos_sale_items si on si.sale_id = s.id
      where si.sku_id is not null
      union
      select distinct bi.sku_id
      from buy_scope b
      join public.pos_buy_items bi on bi.buy_id = b.id
      where bi.sku_id is not null
    ),
    price_map as (
      select s.id, pos_private.sku_current_sell_per_chi(s.id) as price
      from sku_ids s
    ),
    sale_last_paid as (
      select p.sale_id, max(p.paid_at) as last_paid_at
      from public.pos_sale_payments p
      join sale_scope s on s.id = p.sale_id
      group by p.sale_id
    ),
    buy_last_paid as (
      select p.buy_id, max(p.paid_at) as last_paid_at
      from public.pos_buy_payments p
      join buy_scope b on b.id = p.buy_id
      group by p.buy_id
    )
    select jsonb_agg(row_to_json(t)::jsonb order by t."completedAt" desc, t."code", t."productName")
    from (
      select
        'SELL'::text as "type",
        s.sale_no as "code",
        i.invoice_no as "invoiceNo",
        c.name as "customerName",
        c.phone as "customerPhone",
        coalesce(nullif(trim(c.citizen_id), ''), '') as "customerCccd",
        s.total_dong as "totalDong",
        si.total_price_dong as "lineTotalDong",
        s.paid_dong as "paidDong",
        (s.total_dong - s.paid_dong)::bigint as "remainingDong",
        s.payment_status as "paymentStatus",
        s.payment_method as "paymentMethod",
        s.due_date as "dueDate",
        lp.last_paid_at as "lastPaidAt",
        coalesce(
          (select nullif(trim(st.full_name), '') from public.pos_staff st where st.id = s.operator_staff_id),
          s.actor_email
        ) as "actorEmail",
        coalesce(s.completed_at, s.created_at) as "completedAt",
        si.quantity::bigint as "quantitySold",
        (si.quantity * si.weight_chi)::numeric as "weightChiSold",
        coalesce(nullif(trim(si.sku_snapshot), ''), sk.sku, '') as "sku",
        coalesce(nullif(trim(br.name), ''), '') as "brandName",
        pos_private.sku_purity(si.sku_id) as "purity",
        null::text as "realPurity",
        coalesce(nullif(trim(si.product_name_snapshot), ''), sk.name, '') as "productName",
        coalesce(s.note, '') as "note",
        case
          when coalesce(si.weight_chi, 0) > 0 then round(si.unit_price_dong::numeric / si.weight_chi)::bigint
          else si.unit_price_dong
        end as "unitPriceDong",
        pm.price as "currentUnitPriceDong",
        si.reference_unit_price_dong as "referenceUnitPriceDong",
        (
          select pi.cost_price_dong
          from public.pos_purchase_items pi
          join public.pos_purchase_receipts r on r.id = pi.receipt_id
          where pos_private.report_branch_ok(r.branch_id, p_all_branches)
            and pi.sku_id = si.sku_id
            and pi.cost_price_dong is not null
            and r.document_status = 'COMPLETED'
            and r.voided_at is null
            and coalesce(r.completed_at, r.received_at, r.created_at) <= coalesce(s.completed_at, s.created_at)
          order by coalesce(r.completed_at, r.received_at, r.created_at) desc
          limit 1
        ) as "costUnitPriceDong",
        case
          when s.transaction_type in ('PREORDER', 'DEPOSIT') and s.fulfillment_status = 'FULFILLED' then 'Đã trả vàng'
          when s.transaction_type in ('PREORDER', 'DEPOSIT') and s.fulfillment_status = 'CANCELLED' then 'Đã hủy'
          when s.transaction_type in ('PREORDER', 'DEPOSIT') and s.fulfillment_status = 'READY' then 'Sẵn sàng giao'
          when s.transaction_type in ('PREORDER', 'DEPOSIT') then 'Chưa trả vàng'
          when s.fulfillment_status = 'CANCELLED' then 'Đã hủy'
          when s.fulfillment_status in ('DELIVERED', 'FULFILLED') then 'Đã giao'
          else 'Chưa giao'
        end as "goldReturnStatus",
        s.pickup_due_at as "goldReturnDueAt",
        case
          when s.transaction_type in ('PREORDER', 'DEPOSIT') then (
            select max(t.created_at) from public.pos_inventory_transactions t
            where t.reference_id = s.id and t.type = 'PREORDER_FULFILL'
          )
          else (
            select min(t.created_at) from public.pos_inventory_transactions t
            where t.reference_id = s.id and t.type = 'SALE'
          )
        end as "goldReturnedAt",
        (coalesce(si.labor_final_dong, 0) * si.quantity)::bigint as "laborFinalDong",
        coalesce((
          select sum(ch.amount_dong)::bigint
          from public.pos_sale_charges ch
          where ch.sale_id = s.id
        ), 0)::bigint as "extraChargesDong",
        (s.status = 'VOIDED') as "isVoided",
        coalesce(nullif(trim(pr.metal_class), ''), '') as "metalClass",
        coalesce((select brn.name from public.pos_branches brn where brn.id = s.branch_id), '') as "branchName"
      from sale_scope s
      join public.pos_customers c on c.id = s.customer_id
      join public.pos_sale_items si on si.sale_id = s.id
      left join public.pos_invoices i on i.sale_id = s.id
      left join public.pos_skus sk on sk.id = si.sku_id
      left join public.products pr on pr.id::text = sk.catalog_product_id
      left join public.brands br on br.id = sk.brand_id
      left join price_map pm on pm.id = si.sku_id
      left join sale_last_paid lp on lp.sale_id = s.id
      union all
      select
        'BUY'::text, b.buy_no, null::text, c.name, c.phone,
        coalesce(nullif(trim(c.citizen_id), ''), ''),
        b.total_dong,
        bi.total_price_dong,
        b.paid_dong,
        (b.total_dong - b.paid_dong)::bigint,
        b.payment_status, b.payment_method, b.due_date,
        blp.last_paid_at,
        b.actor_email, coalesce(b.completed_at, b.created_at), bi.quantity::bigint, (bi.quantity * bi.weight_chi)::numeric,
        coalesce(sk.sku, ''), coalesce(nullif(trim(bi.brand_name), ''), br.name, ''),
        coalesce(nullif(trim(bi.gold_age), ''), pos_private.sku_purity(bi.sku_id)),
        nullif(trim(bi.gold_age), ''),
        coalesce(nullif(trim(bi.product_name_snapshot), ''), sk.name, ''), coalesce(b.note, ''),
        bi.unit_price_dong,
        pm.price,
        null::bigint,
        null::bigint,
        ''::text, null::timestamptz, null::timestamptz,
        0::bigint, 0::bigint,
        (b.status = 'VOIDED'),
        coalesce(nullif(trim(pr.metal_class), ''), ''),
        coalesce((select brn.name from public.pos_branches brn where brn.id = b.branch_id), '')
      from buy_scope b
      join public.pos_customers c on c.id = b.customer_id
      join public.pos_buy_items bi on bi.buy_id = b.id
      left join public.pos_skus sk on sk.id = bi.sku_id
      left join public.products pr on pr.id::text = sk.catalog_product_id
      left join public.brands br on br.id = coalesce(bi.brand_id, sk.brand_id)
      left join price_map pm on pm.id = bi.sku_id
      left join buy_last_paid blp on blp.buy_id = b.id
    ) t
  ), '[]'::jsonb);
end;
$function$;
