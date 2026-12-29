-- P29: catalog buy — gán products.metal_class từ lệnh mua khi SP chưa phân loại.

create or replace function pos_private.p29_apply_catalog_metal_class(
  p_sku_id uuid,
  p_metal_class text
)
returns void
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_product_id text;
  v_current text;
  v_norm text := upper(trim(coalesce(p_metal_class, '')));
begin
  if p_sku_id is null or v_norm = '' then
    return;
  end if;
  if v_norm not in (
    'GOLD_INVESTMENT', 'GOLD_JEWELRY', 'SILVER_INVESTMENT', 'SILVER_JEWELRY'
  ) then
    raise exception 'metal_class không hợp lệ: %', p_metal_class using errcode = '22023';
  end if;

  select nullif(trim(coalesce(catalog_product_id, '')), '') into v_product_id
  from public.pos_skus
  where id = p_sku_id and coalesce(is_market_gold, false) = false;

  if v_product_id is null then
    return;
  end if;

  select metal_class into v_current
  from public.products
  where id = v_product_id
  for update;

  if not found then
    return;
  end if;
  if v_current is not null and trim(v_current) <> '' then
    if upper(trim(v_current)) <> v_norm then
      raise exception 'Sản phẩm đã có loại vàng/bạc — không đổi qua phiếu mua' using errcode = '22023';
    end if;
    return;
  end if;

  update public.products set metal_class = v_norm where id = v_product_id;
end;
$$;

create or replace function public.pos_apply_buy_catalog_metal_class(
  p_sku_id uuid,
  p_metal_class text
)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform pos_private.p29_apply_catalog_metal_class(p_sku_id, p_metal_class);
end;
$$;

revoke all on function public.pos_apply_buy_catalog_metal_class(uuid, text) from public;
grant execute on function public.pos_apply_buy_catalog_metal_class(uuid, text) to authenticated;
grant execute on function public.pos_apply_buy_catalog_metal_class(uuid, text) to service_role;

comment on function public.pos_apply_buy_catalog_metal_class(uuid, text) is
  'P29 — NV mua catalog chọn metal_class trước HĐ/Phiếu 02; ghi products nếu đang null.';