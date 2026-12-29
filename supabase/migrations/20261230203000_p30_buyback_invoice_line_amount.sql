-- P30 t352u — Trả thêm thành tiền dòng hóa đơn để UI hiện giá giống hóa đơn.
-- Không đổi công thức trả khách, không đổi intake. Không tạo bảng mới.

insert into tlkv_backup_20261110._routines (schema_name, proname, args, definition)
select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid), pg_get_functiondef(p.oid)
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname = 'pos_check_buyback_invoice'
  and not exists (
    select 1
    from tlkv_backup_20261110._routines r
    where r.schema_name = n.nspname
      and r.proname = p.proname
      and r.args = pg_get_function_identity_arguments(p.oid)
      and r.definition = pg_get_functiondef(p.oid)
  );

create or replace function public.pos_check_buyback_invoice(p_invoice_no text)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $function$
declare
  v_inv record;
  v_vouchers jsonb;
  v_lines jsonb;
  v_customer_id uuid;
  v_customer_no text;
  v_customer_name text;
  v_customer_phone text;
  v_walk_in boolean;
  v_used boolean;
begin
  perform pos_private.require_pos_user();
  if nullif(trim(coalesce(p_invoice_no, '')), '') is null then
    raise exception 'Nhập mã hóa đơn' using errcode = '22023';
  end if;

  select * into v_inv from pos_private.buyback_invoice_base(p_invoice_no);
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'Không tìm thấy hóa đơn.');
  end if;
  if v_inv.invoice_status is distinct from 'ISSUED' or v_inv.sale_status is distinct from 'COMPLETED' then
    return jsonb_build_object(
      'ok', false,
      'reason', 'Hóa đơn không còn hiệu lực.',
      'invoiceNo', v_inv.invoice_no,
      'issuedAt', v_inv.issued_at,
      'baseDong', v_inv.base_dong
    );
  end if;
  if v_inv.base_dong is null or v_inv.base_dong <= 0 then
    return jsonb_build_object('ok', false, 'reason', 'Hóa đơn không có tổng tiền gốc.');
  end if;

  select exists (
    select 1
    from public.pos_buys b
    where b.buyback_invoice_id = v_inv.invoice_id
      and b.status not in ('CANCELLED', 'VOIDED', 'FAILED')
  ) into v_used;
  if v_used then
    return jsonb_build_object(
      'ok', false,
      'reason', 'Hóa đơn này đã được dùng cho phiếu mua lại.',
      'invoiceNo', v_inv.invoice_no,
      'issuedAt', v_inv.issued_at,
      'baseDong', v_inv.base_dong
    );
  end if;

  select s.customer_id, c.customer_no, c.name, c.phone, c.is_walk_in
    into v_customer_id, v_customer_no, v_customer_name, v_customer_phone, v_walk_in
  from public.pos_sales s
  left join public.pos_customers c on c.id = s.customer_id
  where s.id = v_inv.sale_id;

  select coalesce(jsonb_agg(jsonb_build_object(
    'skuId', si.sku_id,
    'sku', coalesce(si.sku_snapshot, sk.sku),
    'name', coalesce(si.product_name_snapshot, sk.name),
    'quantity', si.quantity,
    'weightChi', si.weight_chi,
    'totalPriceDong', si.total_price_dong,
    'isMarketGold', coalesce(sk.is_market_gold, false),
    'jewelryBuyClass', sk.jewelry_buy_class,
    'marketClass', sk.market_purity_class,
    'metalClass', coalesce(si.tier_metal_class, p.metal_class),
    'goldAge', p.gold_age,
    'goldType', coalesce(p.metal_class, sk.name),
    'allowDirectBuy', coalesce(sk.allow_direct_buy, false),
    'stoneWeightChi', coalesce(si.stone_weight_chi, 0),
    'stoneQuantity', coalesce(si.stone_quantity, 0),
    'stoneUnitPriceDong', coalesce(si.stone_unit_price_dong, 0)
  ) order by si.id), '[]'::jsonb)
  into v_lines
  from public.pos_sale_items si
  left join public.pos_skus sk on sk.id = si.sku_id
  left join public.products p on p.id = sk.catalog_product_id
  where si.sale_id = v_inv.sale_id;

  if v_lines = '[]'::jsonb then
    return jsonb_build_object('ok', false, 'reason', 'Hóa đơn không có sản phẩm.');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', v.id,
    'code', v.code,
    'name', v.name,
    'discountValue', v.discount_value,
    'invoiceWindowMonths', v.invoice_window_months,
    'buybackAmountDong', round(v_inv.base_dong::numeric * v.discount_value / 100.0)::bigint
  ) order by v.code), '[]'::jsonb)
  into v_vouchers
  from public.pos_vouchers v
  where v.branch_id = pos_private.require_current_branch_id()
    and v.usage_scope = 'BUY'
    and v.is_active
    and v.discount_type = 'PERCENT'
    and v.starts_at <= now()
    and v.ends_at >= now()
    and pos_private.invoice_within_buyback_window(v_inv.issued_at, v.invoice_window_months);

  return jsonb_build_object(
    'ok', true,
    'invoiceId', v_inv.invoice_id,
    'invoiceNo', v_inv.invoice_no,
    'issuedAt', v_inv.issued_at,
    'baseDong', v_inv.base_dong,
    'customerId', v_customer_id,
    'customerNo', v_customer_no,
    'customerName', v_customer_name,
    'customerPhone', v_customer_phone,
    'customerWalkIn', coalesce(v_walk_in, false),
    'lines', v_lines,
    'voucherEligible', v_vouchers <> '[]'::jsonb,
    'vouchers', v_vouchers,
    'reason', case
      when v_vouchers = '[]'::jsonb then 'Không có voucher mua hàng phù hợp với ngày mua.'
      else null
    end
  );
end;
$function$;

revoke all on function public.pos_check_buyback_invoice(text) from public, anon;
grant execute on function public.pos_check_buyback_invoice(text) to authenticated, service_role;
