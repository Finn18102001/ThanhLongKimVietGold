-- Báo cáo Excel: thêm chứng từ đã hủy (Trạng thái TT = Đã hủy hóa đơn) + cột Loại vàng/bạc.
-- - Sales / buys status VOIDED included; "isVoided" flag for UI/CSV.
-- - "metalClass" = products.metal_class via pos_skus.catalog_product_id (no invented fallback).
-- - Voided sale without completed_at falls back to created_at for the date window.
-- Snapshot function trước khi replace (00-BACKUP-ROLLBACK §3). No table DDL → no §32.1 GRANT change.

do $snap$
begin
  if to_regclass('tlkv_backup_20261110._routine_snapshots') is not null then
    insert into tlkv_backup_20261110._routine_snapshots (
      schema_name, proname, identity_args, definition, note
    )
    select
      'public',
      'pos_export_transactions',
      pg_get_function_identity_arguments(p.oid),
      pg_get_functiondef(p.oid),
      'pre 20261222100000_pos_export_transactions_voided_metal_class'
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'pos_export_transactions'
      and pg_get_function_identity_arguments(p.oid) = 'p_from date, p_to date';
  end if;
end
$snap$;

create or replace function public.pos_export_transactions(p_from date, p_to date)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
begin
  perform pos_private.require_admin();
  if p_from is null or p_to is null or p_from > p_to then
    raise exception 'Khoảng ngày không hợp lệ' using errcode = '22023';
  end if;
  return coalesce((
    with sale_scope as (
      select s.*
      from public.pos_sales s
      where s.status in ('COMPLETED', 'VOIDED')
        and coalesce(s.completed_at, s.created_at)::date >= p_from
        and coalesce(s.completed_at, s.created_at)::date <= p_to
    ),
    buy_scope as (
      select b.*
      from public.pos_buys b
      where b.status in ('COMPLETED', 'VOIDED')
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
          where pi.sku_id = si.sku_id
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
          else 'Đã giao'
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
        coalesce(nullif(trim(pr.metal_class), ''), '') as "metalClass"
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
        coalesce(nullif(trim(pr.metal_class), ''), '')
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
