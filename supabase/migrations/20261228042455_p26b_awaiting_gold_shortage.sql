-- P26b (28/12/2026) — Cảnh báo thiếu vàng trên danh sách đơn chờ trả vàng.
-- pos_employee_sale_list_awaiting_gold trả thêm "goldShortages": dòng hàng mà Quỹ vàng sẽ trừ
-- (QV của NV bán, nếu không có thì QV của người đang xem — cùng quy tắc employee_sale_confirm_gold)
-- hoặc Kho cơ sở không đủ. UI dùng để báo Quỹ vàng chính / Admin cấp trước khi bấm xác nhận.
-- Chỉ đọc; không đổi điều kiện hiển thị / canConfirmGold / canActGold của P26.
-- Backup định nghĩa trước: tlkv_backup_20261110._routines__p26_20261228
--   (proname = 'pos_employee_sale_list_awaiting_gold__before_p26b').
-- Không tạo/sửa bảng → không cần GRANT bảng (§32.1); giữ nguyên quyền EXECUTE của function.

create or replace function public.pos_employee_sale_list_awaiting_gold(p_limit integer default 50, p_offset integer default 0)
 returns jsonb
 language plpgsql
 stable security definer
 set search_path to 'public'
 set row_security to 'off'
as $function$
declare
  v_is_admin boolean := public.tlkv_is_admin();
  v_email text := public.tlkv_current_email();
  v_staff_id uuid;
  v_can_act boolean;
  v_my_gold uuid;
  v_total integer;
  v_items jsonb;
begin
  perform pos_private.require_pos_user();
  if not pos_private.employee_fund_flag_on() then
    return jsonb_build_object('items', '[]'::jsonb, 'total', 0);
  end if;

  select s.id into v_staff_id from public.pos_staff s where lower(s.email) = lower(v_email) limit 1;

  select a.id into v_my_gold
  from public.pos_employee_gold_accounts a
  join public.pos_staff st on st.id = a.staff_id
  where a.kind = 'STAFF' and a.is_active and lower(st.email) = lower(v_email)
  limit 1;

  v_can_act := v_is_admin or v_my_gold is not null;

  select count(*)::int into v_total
  from public.pos_sales s
  where s.branch_id = (select pos_private.require_current_branch_id())
    and s.status = 'COMPLETED'
    and s.transaction_type = 'SALE'
    and s.fulfillment_status = 'UNFULFILLED'
    and (
      v_is_admin
      or s.operator_staff_id = v_staff_id
      or lower(s.actor_email) = lower(v_email)
      or exists (
        select 1 from public.pos_invoices inv
        where inv.sale_id = s.id and lower(inv.actor_email) = lower(v_email)
      )
    );

  select coalesce(jsonb_agg(row_to_json(t)::jsonb), '[]'::jsonb)
  into v_items
  from (
    select
      s.id as "saleId",
      s.sale_no as "saleNo",
      i.invoice_no as "invoiceNo",
      s.total_dong as "totalDong",
      s.paid_dong as "paidDong",
      s.payment_status as "paymentStatus",
      s.fulfillment_status as "fulfillmentStatus",
      s.created_at as "createdAt",
      c.name as "customerName",
      (
        select count(*)::int from public.pos_employee_cash_requests r
        where r.source_type = 'sale' and r.source_id = s.id and r.kind = 'THU' and r.status = 'PENDING'
      ) as "pendingYcCount",
      (
        select count(*)::int from public.pos_employee_cash_requests r
        where r.source_type = 'sale' and r.source_id = s.id and r.kind = 'THU' and r.status = 'CONFIRMED'
      ) as "confirmedYcCount",
      (
        select count(*)::int from public.pos_employee_cash_requests r
        where r.source_type = 'sale' and r.source_id = s.id and r.kind = 'THU' and r.status = 'PENDING'
      ) = 0
      and (
        select count(*)::int from public.pos_employee_cash_requests r
        where r.source_type = 'sale' and r.source_id = s.id and r.kind = 'THU' and r.status = 'CONFIRMED'
      ) > 0 as "canConfirmGold",
      v_can_act as "canActGold",
      (
        select coalesce(jsonb_agg(jsonb_build_object(
          'skuCode', x.sku_code,
          'productName', x.product_name,
          'need', x.need,
          'fundCode', gf.code,
          'fundQty', x.fund_qty,
          'storeQty', x.store_qty
        ) order by x.sku_code), '[]'::jsonb)
        from (
          select
            coalesce(nullif(si.sku_snapshot, ''), si.sku_id::text) as sku_code,
            coalesce(max(si.product_name_snapshot), '') as product_name,
            sum(si.quantity)::int as need,
            (
              select coalesce(sum(st.quantity), 0)::int
              from public.pos_inventory_stock st
              where st.branch_id = s.branch_id and st.sku_id = si.sku_id
            ) as store_qty,
            case when gf.apply_custody then coalesce((
              select gs.quantity from public.pos_employee_gold_stock gs
              where gs.account_id = gf.id and gs.sku_id = si.sku_id
            ), 0)::int end as fund_qty
          from public.pos_sale_items si
          where si.sale_id = s.id
          group by si.sku_id, coalesce(nullif(si.sku_snapshot, ''), si.sku_id::text)
        ) x
        where x.store_qty < x.need or (x.fund_qty is not null and x.fund_qty < x.need)
      ) as "goldShortages"
    from public.pos_sales s
    left join lateral (
      select invoice_no from public.pos_invoices where sale_id = s.id order by issued_at desc limit 1
    ) i on true
    left join public.pos_customers c on c.id = s.customer_id
    left join lateral (
      select a.id, a.code, not pos_private.employee_gold_uses_store_inventory(a.id) as apply_custody
      from public.pos_employee_gold_accounts a
      where a.id = coalesce(
        (
          select a2.id from public.pos_employee_gold_accounts a2
          where a2.kind = 'STAFF' and a2.is_active and a2.staff_id = s.operator_staff_id
          limit 1
        ),
        v_my_gold
      )
    ) gf on true
    where s.branch_id = (select pos_private.require_current_branch_id())
      and s.status = 'COMPLETED'
      and s.transaction_type = 'SALE'
      and s.fulfillment_status = 'UNFULFILLED'
      and (
        v_is_admin
        or s.operator_staff_id = v_staff_id
        or lower(s.actor_email) = lower(v_email)
        or exists (
          select 1 from public.pos_invoices inv
          where inv.sale_id = s.id and lower(inv.actor_email) = lower(v_email)
        )
      )
    order by s.created_at desc nulls last
    limit greatest(1, least(coalesce(p_limit, 50), 100))
    offset greatest(0, coalesce(p_offset, 0))
  ) t;

  return jsonb_build_object('items', v_items, 'total', v_total);
end;
$function$;
