-- PO 2026-12-15: Excel / nhận Order gửi order_product.gold_age nhưng
-- pos_receive_order_purchase + create_order_jewelry_sku bỏ qua → products.gold_age luôn null
-- (chỉ path pos_receive_label_order_purchase mới ghi). Hệ quả: HĐ/tem/tab SP thiếu tuổi,
-- fallback board 999,9 trước khi có sku_purity HESO.

do $snap$
begin
  if to_regclass('tlkv_backup_20261110._routine_snapshots') is not null then
    insert into tlkv_backup_20261110._routine_snapshots (
      schema_name, proname, identity_args, definition, note
    )
    select
      n.nspname,
      p.proname,
      pg_get_function_identity_arguments(p.oid),
      pg_get_functiondef(p.oid),
      'pre receive_order persist gold_age 2026-12-15'
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public'
      and p.proname = 'pos_receive_order_purchase'
      and pg_get_function_identity_arguments(p.oid) =
        'p_idempotency_key text, p_supplier_name text, p_reason text, p_items jsonb, p_paid_dong bigint, p_payment_method text, p_goods_status text, p_expected_receive_at date, p_note text, p_paid_cash_dong bigint, p_paid_transfer_dong bigint';
  end if;
end
$snap$;

create or replace function public.pos_receive_order_purchase(
  p_idempotency_key text,
  p_supplier_name text,
  p_reason text,
  p_items jsonb,
  p_paid_dong bigint default null,
  p_payment_method text default 'CASH',
  p_goods_status text default 'RECEIVED',
  p_expected_receive_at date default null,
  p_note text default null,
  p_paid_cash_dong bigint default null,
  p_paid_transfer_dong bigint default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_existing jsonb;
  v_item jsonb;
  v_order jsonb;
  v_out jsonb := '[]'::jsonb;
  v_codes jsonb := '[]'::jsonb;
  v_sku uuid;
  v_code text;
  v_weight numeric;
  v_result jsonb;
  v_gold_age_raw text;
  v_gold_age numeric;
begin
  perform pos_private.require_admin();

  select k.response into v_existing
  from public.pos_idempotency_keys k
  where k.key = trim(p_idempotency_key);

  if v_existing is not null
     and coalesce(v_existing ->> 'status', '') <> 'pending'
     and v_existing ? 'receipt_id' then
    return v_existing;
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Danh sách hàng trống' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_order := v_item -> 'order_product';
    if v_order is not null and jsonb_typeof(v_order) = 'object' then
      v_weight := nullif(v_item ->> 'weight_chi', '')::numeric;
      select created.sku_id, created.sku_code
      into v_sku, v_code
      from pos_private.create_order_jewelry_sku(
        v_order ->> 'name',
        nullif(v_order ->> 'brand_id', '')::uuid,
        nullif(v_order ->> 'category_id', '')::uuid,
        nullif(v_order ->> 'price_row_id', ''),
        v_order ->> 'price_note',
        coalesce(nullif(v_order ->> 'weight_chi', '')::numeric, v_weight),
        v_order ->> 'sku_prefix',
        coalesce((v_order ->> 'visible')::boolean, false),
        nullif(v_order ->> 'product_type_id', '')::uuid,
        nullif(v_order ->> 'metal_class', '')
      ) as created;

      -- Ghi tuổi vàng từ order_product (Excel / form nhận) — trước đây bị bỏ.
      v_gold_age_raw := nullif(trim(coalesce(v_order ->> 'gold_age', '')), '');
      v_gold_age := null;
      if v_gold_age_raw is not null then
        if v_gold_age_raw !~ '^[0-9]{1,4}(\.[0-9]{1,3})?$' then
          raise exception 'Tuổi vàng là số, tối đa 3 chữ số thập phân' using errcode = '22023';
        end if;
        v_gold_age := v_gold_age_raw::numeric;
        if v_gold_age <= 0 or v_gold_age > 1000 then
          raise exception 'Tuổi vàng phải lớn hơn 0 và không quá 1000' using errcode = '22023';
        end if;
        update public.products
        set gold_age = v_gold_age
        where id = v_code;
      end if;

      v_item := (v_item - 'order_product') || jsonb_build_object('sku_id', v_sku);
      v_codes := v_codes || jsonb_build_array(v_code);
    end if;
    v_out := v_out || jsonb_build_array(v_item);
  end loop;

  v_result := pos_private.receive_purchase(
    p_idempotency_key,
    p_supplier_name,
    p_reason,
    v_out,
    p_paid_dong,
    p_payment_method,
    p_goods_status,
    p_expected_receive_at,
    p_note,
    p_paid_cash_dong,
    p_paid_transfer_dong
  );

  return v_result || jsonb_build_object('orderSkus', v_codes);
end;
$function$;

revoke all on function public.pos_receive_order_purchase(text, text, text, jsonb, bigint, text, text, date, text, bigint, bigint)
  from public, anon;
grant execute on function public.pos_receive_order_purchase(text, text, text, jsonb, bigint, text, text, date, text, bigint, bigint)
  to authenticated, service_role;

-- Backfill còn sót: HESO class 610 thiếu gold_age (import sau backfill trước / RPC bỏ field).
update public.products p
set gold_age = 610
from public.pos_skus sk
where sk.catalog_product_id = p.id
  and p.gold_age is null
  and sk.sell_pricing_mode = 'HESO'
  and sk.sell_pricing_hl is not null
  and sk.sell_pricing_hl >= 0.60
  and sk.sell_pricing_hl <= 0.64;
