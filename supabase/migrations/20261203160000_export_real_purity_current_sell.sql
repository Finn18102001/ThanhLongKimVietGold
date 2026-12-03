-- Báo cáo Excel: thêm Hàm lượng thật (buy gold_age) + Đơn giá bán hiện tại (đ/chỉ, batch).
-- Không đổi cột Hàm lượng / Đơn giá lịch sử. Không backfill.

create or replace function pos_private.sku_current_sell_per_chi(p_sku_id uuid)
returns bigint
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_sku public.pos_skus%rowtype;
  v_unit bigint;
  v_weight numeric;
begin
  if p_sku_id is null then
    return null;
  end if;

  select * into v_sku from public.pos_skus s where s.id = p_sku_id;
  if not found then
    return null;
  end if;

  v_weight := coalesce(v_sku.weight_chi, 0);
  begin
    select u.unit_price_dong into v_unit
    from pos_private.compute_unit_price(v_sku) u;
  exception
    when others then
      return null;
  end;

  if v_unit is null then
    return null;
  end if;

  if v_weight > 0 then
    return round(v_unit::numeric / v_weight)::bigint;
  end if;

  return v_unit;
end;
$function$;

revoke all on function pos_private.sku_current_sell_per_chi(uuid) from public, anon, authenticated;

create or replace function public.pos_list_sku_current_sell_per_chi(p_sku_ids uuid[])
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
begin
  perform pos_private.require_admin();
  return coalesce((
    select jsonb_object_agg(x.id::text, x.price)
    from (
      select distinct s.id, pos_private.sku_current_sell_per_chi(s.id) as price
      from unnest(coalesce(p_sku_ids, array[]::uuid[])) as s(id)
      where pos_private.sku_current_sell_per_chi(s.id) is not null
    ) x
  ), '{}'::jsonb);
end;
$function$;

revoke all on function public.pos_list_sku_current_sell_per_chi(uuid[]) from public, anon;
grant execute on function public.pos_list_sku_current_sell_per_chi(uuid[]) to authenticated, service_role;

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
    with sku_ids as (
      select distinct si.sku_id as id
      from public.pos_sales s
      join public.pos_sale_items si on si.sale_id = s.id
      where s.status = 'COMPLETED'
        and s.completed_at::date >= p_from
        and s.completed_at::date <= p_to
        and si.sku_id is not null
      union
      select distinct bi.sku_id
      from public.pos_buys b
      join public.pos_buy_items bi on bi.buy_id = b.id
      where b.status = 'COMPLETED'
        and b.completed_at::date >= p_from
        and b.completed_at::date <= p_to
        and bi.sku_id is not null
    ),
    price_map as (
      select s.id, pos_private.sku_current_sell_per_chi(s.id) as price
      from sku_ids s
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
        coalesce(
          (select nullif(trim(st.full_name), '') from public.pos_staff st where st.id = s.operator_staff_id),
          s.actor_email
        ) as "actorEmail",
        s.completed_at as "completedAt",
        si.quantity::bigint as "quantitySold",
        (si.quantity * si.weight_chi)::numeric as "weightChiSold",
        coalesce(nullif(trim(si.sku_snapshot), ''), sk.sku, '') as "sku",
        coalesce(nullif(trim(br.name), ''), '') as "brandName",
        coalesce(pos_private.price_row_purity(si.price_row_id), pos_private.sku_purity(si.sku_id)) as "purity",
        null::text as "realPurity",
        coalesce(nullif(trim(si.product_name_snapshot), ''), sk.name, '') as "productName",
        coalesce(s.note, '') as "note",
        case
          when coalesce(si.weight_chi, 0) > 0 then round(si.unit_price_dong::numeric / si.weight_chi)::bigint
          else si.unit_price_dong
        end as "unitPriceDong",
        pm.price as "currentUnitPriceDong",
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
        ), 0)::bigint as "extraChargesDong"
      from public.pos_sales s
      join public.pos_customers c on c.id = s.customer_id
      join public.pos_sale_items si on si.sale_id = s.id
      left join public.pos_invoices i on i.sale_id = s.id
      left join public.pos_skus sk on sk.id = si.sku_id
      left join public.brands br on br.id = sk.brand_id
      left join price_map pm on pm.id = si.sku_id
      where s.status = 'COMPLETED'
        and s.completed_at::date >= p_from
        and s.completed_at::date <= p_to
      union all
      select
        'BUY'::text, b.buy_no, null::text, c.name, c.phone,
        coalesce(nullif(trim(c.citizen_id), ''), ''),
        b.total_dong,
        bi.total_price_dong,
        b.paid_dong,
        (b.total_dong - b.paid_dong)::bigint,
        b.payment_status, b.payment_method, b.due_date,
        b.actor_email, b.completed_at, bi.quantity::bigint, (bi.quantity * bi.weight_chi)::numeric,
        coalesce(sk.sku, ''), coalesce(nullif(trim(bi.brand_name), ''), br.name, ''),
        coalesce(nullif(trim(bi.gold_age), ''), pos_private.price_row_purity(bi.price_row_id), pos_private.sku_purity(bi.sku_id)),
        nullif(trim(bi.gold_age), ''),
        coalesce(nullif(trim(bi.product_name_snapshot), ''), sk.name, ''), coalesce(b.note, ''),
        bi.unit_price_dong,
        pm.price,
        ''::text, null::timestamptz, null::timestamptz,
        0::bigint, 0::bigint
      from public.pos_buys b
      join public.pos_customers c on c.id = b.customer_id
      join public.pos_buy_items bi on bi.buy_id = b.id
      left join public.pos_skus sk on sk.id = bi.sku_id
      left join public.brands br on br.id = coalesce(bi.brand_id, sk.brand_id)
      left join price_map pm on pm.id = bi.sku_id
      where b.status = 'COMPLETED'
        and b.completed_at::date >= p_from
        and b.completed_at::date <= p_to
    ) t
  ), '[]'::jsonb);
end;
$function$;

revoke all on function public.pos_export_transactions(date, date) from public, anon;
grant execute on function public.pos_export_transactions(date, date) to authenticated, service_role;
