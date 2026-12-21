-- Hóa đơn Excel: lọc Trạng thái trả vàng / loại giao dịch / giao hàng giống danh sách
-- + trả transactionType / fulfillmentStatus để điền cột «Trạng thái trả vàng».
-- Signature đổi (thêm 3 tham số optional) → drop bản cũ, tạo lại, GRANT EXECUTE lại như cũ.
-- Snapshot function trước khi replace (00-BACKUP-ROLLBACK §3). Không DDL bảng.

do $snap$
begin
  if to_regclass('tlkv_backup_20261110._routine_snapshots') is not null then
    insert into tlkv_backup_20261110._routine_snapshots (
      schema_name, proname, identity_args, definition, note
    )
    select
      'public',
      'pos_export_documents',
      pg_get_function_identity_arguments(p.oid),
      pg_get_functiondef(p.oid),
      'pre 20261222101000_pos_export_documents_gold_delivery'
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'pos_export_documents';
  end if;
end
$snap$;

drop function if exists public.pos_export_documents(text, text, date, date, text, integer, text, text, integer);

CREATE OR REPLACE FUNCTION public.pos_export_documents(p_document_type text DEFAULT NULL::text, p_payment_status text DEFAULT NULL::text, p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date, p_q text DEFAULT NULL::text, p_limit integer DEFAULT 50, p_payment_method text DEFAULT NULL::text, p_receive_account_kind text DEFAULT NULL::text, p_offset integer DEFAULT 0, p_transaction_type text DEFAULT NULL::text, p_fulfillment text DEFAULT NULL::text, p_gold_delivery text DEFAULT NULL::text)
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
  v_method text := nullif(upper(trim(coalesce(p_payment_method, ''))), '');
  v_kind text := nullif(upper(trim(coalesce(p_receive_account_kind, ''))), '');
begin
  perform set_config('statement_timeout', '120s', true);
  perform pos_private.require_pos_user();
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
    where (
        r.document_status = 'COMPLETED'
        or r.document_status = 'CANCELLED'
        or r.voided_at is not null
      )
      and (p_document_type is null or p_document_type = 'STOCK_RECEIPT')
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

revoke all on function public.pos_export_documents(text, text, date, date, text, integer, text, text, integer, text, text, text) from public;
grant execute on function public.pos_export_documents(text, text, date, date, text, integer, text, text, integer, text, text, text) to authenticated;
grant execute on function public.pos_export_documents(text, text, date, date, text, integer, text, text, integer, text, text, text) to service_role;
