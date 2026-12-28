-- P22 Giai đoạn 4: ADMIN/ADMIN_VIEWER xem «Tất cả cơ sở»; mặc định vẫn cơ sở đang làm việc.
-- Không CREATE TABLE public. Backup function defs. §32.1 đã đọc. Không bật multi_branch_ready().

create table if not exists tlkv_backup_20261110._p22s_function_defs as
select n.nspname as schema_name, p.proname, pg_get_function_identity_arguments(p.oid) as args,
       pg_get_functiondef(p.oid) as definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname in ('public', 'pos_private')
  and p.proname in (
    'pos_list_documents', 'pos_get_dashboard', 'get_dashboard', 'pos_get_reporting',
    'pos_export_transactions', 'pos_export_documents', 'pos_report_staff_sales',
    'pos_cashflow_overview', 'pos_cashflow_list', 'pos_cashflow_period_summary',
    'pos_cashflow_capital_by_group'
  );
alter table tlkv_backup_20261110._p22s_function_defs enable row level security;
revoke all on table tlkv_backup_20261110._p22s_function_defs from public, anon, authenticated;

create or replace function pos_private.report_all_allowed(p_all boolean)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select coalesce(p_all, false)
    and coalesce(public.tlkv_staff_role(), '') in ('ADMIN', 'ADMIN_VIEWER');
$$;

create or replace function pos_private.report_branch_ok(p_branch_id uuid, p_all boolean)
returns boolean
language sql
stable
security definer
set search_path to 'public'
as $$
  select pos_private.report_all_allowed(p_all)
    or p_branch_id = pos_private.require_current_branch_id();
$$;

drop function if exists public.pos_list_documents(text, text, date, date, text, integer, integer, text, text);
drop function if exists public.pos_get_dashboard();
drop function if exists pos_private.get_dashboard();
drop function if exists public.pos_get_reporting(date, date, text);
drop function if exists public.pos_export_transactions(date, date);
drop function if exists public.pos_export_documents(text, text, date, date, text, integer, text, text, integer, text, text, text);
drop function if exists public.pos_report_staff_sales(date, date);
drop function if exists public.pos_cashflow_overview();
drop function if exists public.pos_cashflow_list(date, date, uuid, text, text, text, integer, integer);
drop function if exists public.pos_cashflow_period_summary(date, date);
drop function if exists public.pos_cashflow_capital_by_group();

CREATE OR REPLACE FUNCTION public.pos_list_documents(p_document_type text DEFAULT NULL::text, p_payment_status text DEFAULT NULL::text, p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date, p_q text DEFAULT NULL::text, p_limit integer DEFAULT 20, p_offset integer DEFAULT 0, p_payment_method text DEFAULT NULL::text, p_receive_account_kind text DEFAULT NULL::text, p_all_branches boolean DEFAULT false)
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
      s.note,
      i.branch_id
    from public.pos_invoices i
    join public.pos_sales s on s.id = i.sale_id
    join public.pos_customers c on c.id = i.customer_id
    where pos_private.report_branch_ok(i.branch_id, p_all_branches)
      and (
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
      b.note,
      b.branch_id
    from public.pos_buys b
    join public.pos_customers c on c.id = b.customer_id
    where pos_private.report_branch_ok(b.branch_id, p_all_branches)
      and (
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
      r.note,
      r.branch_id
    from public.pos_purchase_receipts r
    where pos_private.report_branch_ok(r.branch_id, p_all_branches)
      and (
        r.document_status = 'COMPLETED'
        or r.document_status = 'CANCELLED'
        or r.voided_at is not null
      )
      and (p_document_type is null or p_document_type = 'STOCK_RECEIPT')
      and v_admin -- P25_STAFF_HIDE_STOCK_RECEIPT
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
      nullif(trim(coalesce(d.note, '')), '') as "note",
      coalesce((select brn.name from public.pos_branches brn where brn.id = d.branch_id), '') as "branchName"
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

CREATE OR REPLACE FUNCTION pos_private.get_dashboard(p_all_branches boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_today date;
  v_yesterday date;
  v_rev_today bigint;
  v_rev_yesterday bigint;
  v_sold_today integer;
  v_sold_yesterday integer;
  v_invoices_today integer;
  v_invoices_yesterday integer;
  v_stock_qty integer;
begin
  perform pos_private.require_admin_reader();
  v_today := (timezone('Asia/Ho_Chi_Minh', now()))::date;
  v_yesterday := v_today - 1;

  select coalesce(sum(s.total_dong), 0), count(*)
  into v_rev_today, v_invoices_today
  from public.pos_sales s
  where s.status = 'COMPLETED'
    and (timezone('Asia/Ho_Chi_Minh', s.completed_at))::date = v_today
    and pos_private.report_branch_ok(s.branch_id, p_all_branches);

  select coalesce(sum(s.total_dong), 0), count(*)
  into v_rev_yesterday, v_invoices_yesterday
  from public.pos_sales s
  where s.status = 'COMPLETED'
    and (timezone('Asia/Ho_Chi_Minh', s.completed_at))::date = v_yesterday
    and pos_private.report_branch_ok(s.branch_id, p_all_branches);

  select coalesce(sum(i.quantity), 0)
  into v_sold_today
  from public.pos_sale_items i
  join public.pos_sales s on s.id = i.sale_id
  where s.status = 'COMPLETED'
    and (timezone('Asia/Ho_Chi_Minh', s.completed_at))::date = v_today
    and pos_private.report_branch_ok(s.branch_id, p_all_branches);

  select coalesce(sum(i.quantity), 0)
  into v_sold_yesterday
  from public.pos_sale_items i
  join public.pos_sales s on s.id = i.sale_id
  where s.status = 'COMPLETED'
    and (timezone('Asia/Ho_Chi_Minh', s.completed_at))::date = v_yesterday
    and pos_private.report_branch_ok(s.branch_id, p_all_branches);

  select coalesce(sum(quantity), 0) into v_stock_qty from public.pos_inventory_stock where pos_private.report_branch_ok(branch_id, p_all_branches);

  return jsonb_build_object(
    'isPreview', false,
    'businessDate', v_today,
    'kpis', jsonb_build_object(
      'revenueToday', v_rev_today,
      'revenueYesterday', v_rev_yesterday,
      'soldToday', v_sold_today,
      'soldYesterday', v_sold_yesterday,
      'stockQty', v_stock_qty,
      'invoicesToday', v_invoices_today,
      'invoicesYesterday', v_invoices_yesterday
    )
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.pos_get_dashboard(p_all_branches boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select pos_private.get_dashboard(p_all_branches);
$function$;

CREATE OR REPLACE FUNCTION public.pos_get_reporting(p_from date, p_to date, p_actor_email text DEFAULT NULL::text, p_all_branches boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_total_revenue bigint;
  v_invoice_count integer;
  v_avg_invoice bigint;
  v_daily jsonb;
  v_top jsonb;
  v_returns_total bigint;
begin
  perform pos_private.require_admin_reader();

  if p_from is null or p_to is null then
    raise exception 'Cần chọn khoảng thời gian' using errcode = '22023';
  end if;
  if p_from > p_to then
    raise exception 'Từ ngày phải <= đến ngày' using errcode = '22023';
  end if;

  select coalesce(sum(s.total_dong), 0), count(*)
  into v_total_revenue, v_invoice_count
  from public.pos_sales s
  where s.status = 'COMPLETED'
    and (timezone('Asia/Ho_Chi_Minh', s.completed_at))::date between p_from and p_to
    and pos_private.report_branch_ok(s.branch_id, p_all_branches)
    and (p_actor_email is null or lower(s.actor_email) = lower(p_actor_email));

  v_avg_invoice := case when v_invoice_count = 0 then 0 else v_total_revenue / v_invoice_count end;

  select coalesce(sum(r.total_dong), 0) into v_returns_total
  from public.pos_returns r
  where pos_private.report_branch_ok(r.branch_id, p_all_branches)
    and r.status = 'COMPLETED'
    and (timezone('Asia/Ho_Chi_Minh', r.created_at))::date between p_from and p_to
    and (p_actor_email is null or lower(r.actor_email) = lower(p_actor_email));

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'date', d.day,
      'revenue_dong', d.revenue_dong,
      'invoice_count', d.invoice_count
    ) order by d.day
  ), '[]'::jsonb)
  into v_daily
  from (
    select
      (timezone('Asia/Ho_Chi_Minh', s.completed_at))::date as day,
      coalesce(sum(s.total_dong), 0) as revenue_dong,
      count(*) as invoice_count
    from public.pos_sales s
    where s.status = 'COMPLETED'
      and (timezone('Asia/Ho_Chi_Minh', s.completed_at))::date between p_from and p_to
    and pos_private.report_branch_ok(s.branch_id, p_all_branches)
      and (p_actor_email is null or lower(s.actor_email) = lower(p_actor_email))
    group by 1
  ) d;

  select coalesce(jsonb_agg(
    jsonb_build_object(
      'sku', x.sku,
      'name', x.name,
      'quantity_sold', x.quantity_sold,
      'revenue_dong', x.revenue_dong
    ) order by x.quantity_sold desc
  ), '[]'::jsonb)
  into v_top
  from (
    select sk.sku, sk.name,
      sum(i.quantity) as quantity_sold,
      sum(i.total_price_dong) as revenue_dong
    from public.pos_sale_items i
    join public.pos_sales s on s.id = i.sale_id
    join public.pos_skus sk on sk.id = i.sku_id
    where s.status = 'COMPLETED'
      and (timezone('Asia/Ho_Chi_Minh', s.completed_at))::date between p_from and p_to
    and pos_private.report_branch_ok(s.branch_id, p_all_branches)
      and (p_actor_email is null or lower(s.actor_email) = lower(p_actor_email))
    group by sk.sku, sk.name
    order by sum(i.quantity) desc
    limit 10
  ) x;

  return jsonb_build_object(
    'from', p_from,
    'to', p_to,
    'total_revenue_dong', v_total_revenue,
    'invoice_count', v_invoice_count,
    'avg_invoice_dong', v_avg_invoice,
    'returns_total_dong', v_returns_total,
    'net_revenue_dong', v_total_revenue - v_returns_total,
    'daily', v_daily,
    'top_products', v_top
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
  perform pos_private.require_admin();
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

CREATE OR REPLACE FUNCTION public.pos_export_documents(p_document_type text DEFAULT NULL::text, p_payment_status text DEFAULT NULL::text, p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date, p_q text DEFAULT NULL::text, p_limit integer DEFAULT 50, p_payment_method text DEFAULT NULL::text, p_receive_account_kind text DEFAULT NULL::text, p_offset integer DEFAULT 0, p_transaction_type text DEFAULT NULL::text, p_fulfillment text DEFAULT NULL::text, p_gold_delivery text DEFAULT NULL::text, p_all_branches boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
 SET statement_timeout TO '120s'
AS $function$
declare
  v_q text := nullif(lower(trim(coalesce(p_q, ''))), '');
  v_q_doc boolean := v_q is not null and v_q ~ '^[0-9a-z\-]+$' and v_q ~ '[0-9]';
  v_doc_limit int := case
    when p_limit is null or p_limit <= 0 then 5000
    else least(greatest(p_limit, 1), 5000)
  end;
  v_offset int := greatest(coalesce(p_offset, 0), 0);
  v_result jsonb;
  v_admin boolean;
  v_method text := nullif(upper(trim(coalesce(p_payment_method, ''))), '');
  v_kind text := nullif(upper(trim(coalesce(p_receive_account_kind, ''))), '');
begin
  perform set_config('statement_timeout', '120s', true);
  perform pos_private.require_pos_user();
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
    -- Lightweight header rows only (no per-row payment/gold correlated subqueries).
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
      s.id as sale_id,
      null::uuid as buy_id,
      null::uuid as receipt_id,
      s.note,
      s.pickup_due_at,
      s.transaction_type,
      s.fulfillment_status
    from public.pos_invoices i
    join public.pos_sales s on s.id = i.sale_id
    join public.pos_customers c on c.id = i.customer_id
    where pos_private.report_branch_ok(i.branch_id, p_all_branches)
      and (
        (
          s.status = 'COMPLETED'
          and i.status is distinct from 'VOIDED'
          and i.voided_at is null
        )
        or i.status = 'VOIDED'
        or i.voided_at is not null
        or s.status = 'VOIDED'
      )
      and (p_document_type is null or p_document_type = 'SALE_TO_CUSTOMER')
      and (p_transaction_type is null or s.transaction_type = p_transaction_type)
      and (
        p_fulfillment is null
        or (p_fulfillment = 'UNFULFILLED' and s.fulfillment_status in ('UNFULFILLED', 'READY', 'PARTIAL'))
        or (p_fulfillment = 'FULFILLED' and s.fulfillment_status in ('FULFILLED', 'DELIVERED'))
      )
      and (
        p_gold_delivery is null
        or (
          p_gold_delivery = 'UNFULFILLED'
          and s.transaction_type in ('PREORDER', 'DEPOSIT')
          and s.fulfillment_status in ('UNFULFILLED', 'READY', 'PARTIAL')
        )
        or (
          p_gold_delivery = 'DELIVERED'
          and s.transaction_type in ('PREORDER', 'DEPOSIT')
          and s.fulfillment_status = 'FULFILLED'
        )
      )
      and (p_from is null or (i.issued_at at time zone 'Asia/Ho_Chi_Minh')::date >= p_from)
      and (p_to is null or (i.issued_at at time zone 'Asia/Ho_Chi_Minh')::date <= p_to)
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
      null::uuid,
      b.id,
      null::uuid,
      b.note,
      null::timestamptz,
      null::text,
      null::text
    from public.pos_buys b
    join public.pos_customers c on c.id = b.customer_id
    where pos_private.report_branch_ok(b.branch_id, p_all_branches)
      and (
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
      and p_transaction_type is null and p_fulfillment is null and p_gold_delivery is null
      and (p_from is null or (coalesce(b.completed_at, b.created_at) at time zone 'Asia/Ho_Chi_Minh')::date >= p_from)
      and (p_to is null or (coalesce(b.completed_at, b.created_at) at time zone 'Asia/Ho_Chi_Minh')::date <= p_to)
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
      null::uuid,
      null::uuid,
      r.id,
      r.note,
      null::timestamptz,
      null::text,
      null::text
    from public.pos_purchase_receipts r
    where pos_private.report_branch_ok(r.branch_id, p_all_branches)
      and (
        r.document_status = 'COMPLETED'
        or r.document_status = 'CANCELLED'
        or r.voided_at is not null
      )
      and (p_document_type is null or p_document_type = 'STOCK_RECEIPT')
      and v_admin -- P25_STAFF_HIDE_STOCK_RECEIPT
      and p_transaction_type is null and p_fulfillment is null and p_gold_delivery is null
      and (p_from is null or (coalesce(r.completed_at, r.received_at, r.created_at) at time zone 'Asia/Ho_Chi_Minh')::date >= p_from)
      and (p_to is null or (coalesce(r.completed_at, r.received_at, r.created_at) at time zone 'Asia/Ho_Chi_Minh')::date <= p_to)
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
  limited_docs as (
    select d.*
    from docs d
    order by d.issued_at desc, d.document_no
    limit v_doc_limit offset v_offset
  ),
  sale_ids as (
    select distinct ld.sale_id
    from limited_docs ld
    where ld.sale_id is not null
  ),
  gold_by_sale as (
    select t.reference_id as sale_id, min(t.created_at) as gold_delivered_at
    from public.pos_inventory_transactions t
    where t.type in ('PREORDER_FULFILL', 'SALE')
      and t.reference_id in (select sale_id from sale_ids)
    group by t.reference_id
  ),
  pay_agg as (
    select
      p.sale_id,
      (array_agg(p.amount_dong order by p.paid_at asc, p.id asc))[1]::bigint as first_paid_dong,
      (
        coalesce(sum(p.amount_dong), 0)
        - coalesce((array_agg(p.amount_dong order by p.paid_at asc, p.id asc))[1], 0)
      )::bigint as second_paid_dong
    from public.pos_sale_payments p
    where p.sale_id in (select sale_id from sale_ids)
    group by p.sale_id
  ),
  limited_enriched as (
    select
      d.id,
      d.document_no,
      d.document_type,
      d.issued_at,
      d.party_name,
      d.party_phone,
      d.total_dong,
      d.paid_dong,
      d.remaining_dong,
      d.payment_status,
      d.payment_method,
      d.ref_no,
      d.sale_id,
      d.buy_id,
      d.receipt_id,
      d.note,
      d.pickup_due_at,
      g.gold_delivered_at,
      pa.first_paid_dong,
      pa.second_paid_dong
    from limited_docs d
    left join gold_by_sale g on g.sale_id = d.sale_id
    left join pay_agg pa on pa.sale_id = d.sale_id
  ),
  lines as (
    select
      d.id,
      d.document_no,
      d.document_type,
      d.issued_at,
      d.party_name,
      d.party_phone,
      d.total_dong,
      d.paid_dong,
      d.remaining_dong,
      d.payment_status,
      d.payment_method,
      d.ref_no,
      coalesce(nullif(trim(si.product_name_snapshot), ''), sk.name, '') as product_name,
      si.quantity::numeric as quantity,
      si.weight_chi as weight_chi,
      coalesce(nullif(trim(br.name), ''), '') as brand_name,
      coalesce(d.note, '') as note,
      d.pickup_due_at,
      d.gold_delivered_at,
      d.first_paid_dong,
      d.second_paid_dong,
      si.unit_price_dong as unit_price_dong,
      si.reference_unit_price_dong as reference_unit_price_dong,
      (
        select pi.cost_price_dong
        from public.pos_purchase_items pi
        join public.pos_purchase_receipts r on r.id = pi.receipt_id
        where pi.sku_id = si.sku_id
          and pi.cost_price_dong is not null
          and r.document_status = 'COMPLETED'
          and r.voided_at is null
          and coalesce(r.completed_at, r.received_at, r.created_at) <= d.issued_at
        order by coalesce(r.completed_at, r.received_at, r.created_at) desc
        limit 1
      ) as cost_unit_price_dong,
      pos_private.sku_purity(si.sku_id) as purity,
      pos_private.sku_is_silver(si.sku_id) as is_silver,
      1 as line_ord
    from limited_enriched d
    join public.pos_sale_items si on si.sale_id = d.sale_id
    left join public.pos_skus sk on sk.id = si.sku_id
    left join public.brands br on br.id = sk.brand_id
    where d.document_type = 'SALE_TO_CUSTOMER'

    union all

    select
      d.id,
      d.document_no,
      d.document_type,
      d.issued_at,
      d.party_name,
      d.party_phone,
      d.total_dong,
      d.paid_dong,
      d.remaining_dong,
      d.payment_status,
      d.payment_method,
      d.ref_no,
      coalesce(nullif(trim(bi.product_name_snapshot), ''), sk.name, '') as product_name,
      bi.quantity::numeric,
      bi.weight_chi,
      coalesce(nullif(trim(bi.brand_name), ''), br.name, ''),
      coalesce(d.note, ''),
      d.pickup_due_at,
      d.gold_delivered_at,
      d.first_paid_dong,
      d.second_paid_dong,
      bi.unit_price_dong,
      null::bigint,
      null::bigint,
      coalesce(nullif(trim(bi.gold_age), ''), pos_private.sku_purity(bi.sku_id)),
      pos_private.sku_is_silver(bi.sku_id),
      1
    from limited_enriched d
    join public.pos_buy_items bi on bi.buy_id = d.buy_id
    left join public.pos_skus sk on sk.id = bi.sku_id
    left join public.brands br on br.id = coalesce(bi.brand_id, sk.brand_id)
    where d.document_type = 'PURCHASE_FROM_CUSTOMER'

    union all

    select
      d.id,
      d.document_no,
      d.document_type,
      d.issued_at,
      d.party_name,
      d.party_phone,
      d.total_dong,
      d.paid_dong,
      d.remaining_dong,
      d.payment_status,
      d.payment_method,
      d.ref_no,
      coalesce(sk.name, '') as product_name,
      pi.received_qty::numeric,
      sk.weight_chi,
      coalesce(nullif(trim(br.name), ''), ''),
      coalesce(d.note, ''),
      d.pickup_due_at,
      d.gold_delivered_at,
      d.first_paid_dong,
      d.second_paid_dong,
      coalesce(pi.cost_price_dong, 0)::bigint,
      null::bigint,
      pi.cost_price_dong,
      pos_private.sku_purity(pi.sku_id),
      pos_private.sku_is_silver(pi.sku_id),
      1
    from limited_enriched d
    join public.pos_purchase_items pi on pi.receipt_id = d.receipt_id
    left join public.pos_skus sk on sk.id = pi.sku_id
    left join public.brands br on br.id = sk.brand_id
    where d.document_type = 'STOCK_RECEIPT'

    union all

    select
      d.id,
      d.document_no,
      d.document_type,
      d.issued_at,
      d.party_name,
      d.party_phone,
      d.total_dong,
      d.paid_dong,
      d.remaining_dong,
      d.payment_status,
      d.payment_method,
      d.ref_no,
      ''::text,
      null::numeric,
      null::numeric,
      ''::text,
      coalesce(d.note, ''),
      d.pickup_due_at,
      d.gold_delivered_at,
      d.first_paid_dong,
      d.second_paid_dong,
      null::bigint,
      null::bigint,
      null::bigint,
      null::text,
      false,
      0
    from limited_enriched d
    where (
      d.document_type = 'SALE_TO_CUSTOMER'
      and not exists (select 1 from public.pos_sale_items si where si.sale_id = d.sale_id)
    ) or (
      d.document_type = 'PURCHASE_FROM_CUSTOMER'
      and not exists (select 1 from public.pos_buy_items bi where bi.buy_id = d.buy_id)
    ) or (
      d.document_type = 'STOCK_RECEIPT'
      and not exists (select 1 from public.pos_purchase_items pi where pi.receipt_id = d.receipt_id)
    )
  ),
  paged as (
    select
      l.id,
      l.document_no as "documentNo",
      l.document_type as "documentType",
      l.issued_at as "issuedAt",
      l.party_name as "partyName",
      l.party_phone as "partyPhone",
      l.total_dong as "totalDong",
      l.paid_dong as "paidDong",
      l.remaining_dong as "remainingDong",
      l.payment_status as "paymentStatus",
      l.payment_method as "paymentMethod",
      l.ref_no as "refNo",
      l.product_name as "productName",
      l.quantity as "quantity",
      l.weight_chi as "weightChi",
      l.brand_name as "brandName",
      l.note as "note",
      coalesce((
        select brn.name
        from public.pos_branches brn
        where brn.id = coalesce(
          (select i.branch_id from public.pos_invoices i where i.id = l.id),
          (select b.branch_id from public.pos_buys b where b.id = l.id),
          (select r.branch_id from public.pos_purchase_receipts r where r.id = l.id)
        )
      ), '') as "branchName",
      l.pickup_due_at as "pickupDueAt",
      l.gold_delivered_at as "goldDeliveredAt",
      l.first_paid_dong as "firstPaidDong",
      l.second_paid_dong as "secondPaidDong",
      l.unit_price_dong as "unitPriceDong",
      l.reference_unit_price_dong as "referenceUnitPriceDong",
      l.cost_unit_price_dong as "costUnitPriceDong",
      l.purity as "purity",
      l.is_silver as "isSilver",
      ld.transaction_type as "transactionType",
      ld.fulfillment_status as "fulfillmentStatus"
    from lines l
    left join limited_docs ld on ld.id = l.id and ld.document_type = l.document_type
    order by l.issued_at desc, l.document_no, l.line_ord, l.product_name
  )
  select jsonb_build_object(
    'items', coalesce((select jsonb_agg(to_jsonb(p)) from paged p), '[]'::jsonb),
    'total', (select total from counted),
    'exportedDocuments', (select count(*)::int from limited_docs),
    'limit', v_doc_limit,
    'offset', v_offset
  )
  into v_result;

  return v_result;
end;
$function$;

CREATE OR REPLACE FUNCTION public.pos_report_staff_sales(p_from date, p_to date, p_all_branches boolean DEFAULT false)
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
    select jsonb_agg(jsonb_build_object(
      'actorEmail', x.actor_email,
      'invoiceCount', x.invoice_count,
      'grossDong', x.gross_dong,
      'collectedDong', x.collected_dong,
      'remainingDong', x.remaining_dong
    ) order by x.collected_dong desc)
    from (
      select
        s.actor_email,
        count(*)::int as invoice_count,
        coalesce(sum(s.total_dong), 0)::bigint as gross_dong,
        coalesce(sum(s.paid_dong), 0)::bigint as collected_dong,
        coalesce(sum(s.remaining_dong), 0)::bigint as remaining_dong
      from public.pos_sales s
      where pos_private.report_branch_ok(s.branch_id, p_all_branches)
        and s.status = 'COMPLETED'
        and s.completed_at::date >= p_from
        and s.completed_at::date <= p_to
      group by s.actor_email
    ) x
  ), '[]'::jsonb);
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
  perform pos_private.require_admin();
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
  perform pos_private.require_admin();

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
  perform pos_private.require_admin();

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

CREATE OR REPLACE FUNCTION public.pos_cashflow_capital_by_group(p_all_branches boolean DEFAULT false)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_rows jsonb;
  v_total bigint;
begin
  perform pos_private.require_admin_reader();

  with stock as (
    select
      s.quantity,
      coalesce(s.last_cost_dong, 0) as cost,
      sk.name,
      sk.is_market_gold,
      b.slug as brand_slug,
      b.name as brand_name
    from public.pos_inventory_stock s
    join public.pos_skus sk on sk.id = s.sku_id and pos_private.report_branch_ok(s.branch_id, p_all_branches)
    left join public.brands b on b.id = sk.brand_id
    where s.quantity > 0
  ),
  grouped as (
    select
      case
        when coalesce(is_market_gold, false) or brand_slug = 'vang-thi-truong'
          then 'Vàng thị trường'
        when brand_slug = 'bao-tin-minh-chau' or brand_name ilike '%minh châu%'
          then 'BTMC'
        when lower(name) ~ '(bông lúa|hạt gạo|nhẫn tròn)'
          then 'Bông lúa / Hạt gạo / Nhẫn tròn'
        when lower(name) ~ '(nhẫn|dây|lắc|bông tai|trang sức)'
          then 'Trang sức'
        else 'Khác'
      end as group_name,
      sum(quantity::bigint * cost) as capital_dong
    from stock
    group by 1
  ),
  totals as (
    select coalesce(sum(capital_dong), 0) as total_dong from grouped
  )
  select
    t.total_dong,
    coalesce(jsonb_agg(jsonb_build_object(
      'groupName', g.group_name,
      'capitalDong', g.capital_dong,
      'sharePercent', case when t.total_dong > 0
        then round((g.capital_dong::numeric * 100) / t.total_dong, 1)
        else 0 end
    ) order by g.capital_dong desc) filter (where g.group_name is not null), '[]'::jsonb)
  into v_total, v_rows
  from totals t
  left join grouped g on true
  group by t.total_dong;

  return jsonb_build_object(
    'totalDong', coalesce(v_total, 0),
    'groups', coalesce(v_rows, '[]'::jsonb)
  );
end;
$function$;

grant execute on function public.pos_list_documents(text, text, date, date, text, integer, integer, text, text, boolean) to authenticated, service_role;
grant execute on function public.pos_get_dashboard(boolean) to authenticated, service_role;
grant execute on function public.pos_get_reporting(date, date, text, boolean) to authenticated, service_role;
grant execute on function public.pos_export_transactions(date, date, boolean) to authenticated, service_role;
grant execute on function public.pos_export_documents(text, text, date, date, text, integer, text, text, integer, text, text, text, boolean) to anon, authenticated, service_role;
grant execute on function public.pos_report_staff_sales(date, date, boolean) to authenticated, service_role;
grant execute on function public.pos_cashflow_overview(boolean) to authenticated, service_role;
grant execute on function public.pos_cashflow_list(date, date, uuid, text, text, text, integer, integer, boolean) to authenticated, service_role;
grant execute on function public.pos_cashflow_period_summary(date, date, boolean) to authenticated, service_role;
grant execute on function public.pos_cashflow_capital_by_group(boolean) to authenticated, service_role;
revoke all on function pos_private.report_all_allowed(boolean) from public, anon, authenticated;
revoke all on function pos_private.report_branch_ok(uuid, boolean) from public, anon, authenticated;
revoke all on function pos_private.get_dashboard(boolean) from public, anon, authenticated;
