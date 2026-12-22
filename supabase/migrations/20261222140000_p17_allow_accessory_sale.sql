-- P17 (2026-12-22): PO cho phép bán sản phẩm phụ (ACCESSORY) như SP vàng/bạc bình thường.
-- Bỏ chặn trên pos_sale_items và pos_held_order_items; giữ nguyên chặn ở Mua vào (pos_buy_items) và Quỹ vàng (pos_employee_gold_stock).

drop trigger if exists trg_p17_forbid_accessory_sale_line on public.pos_sale_items;
drop trigger if exists trg_p17_forbid_accessory_held_line on public.pos_held_order_items;

create or replace function pos_private.forbid_accessory_sku_line()
returns trigger
language plpgsql
security definer
set search_path = public, pos_private
as $$
declare
  v_is_accessory boolean;
begin
  if new.sku_id is null then
    return new;
  end if;

  select (
    s.receive_metal_kind = 'ACCESSORY'
    or p.metal_class = 'ACCESSORY'
  )
  into v_is_accessory
  from public.pos_skus s
  left join public.products p on p.id = s.catalog_product_id
  where s.id = new.sku_id;

  if coalesce(v_is_accessory, false) then
    raise exception 'Sản phẩm phụ không được mua vào hoặc gán quỹ vàng'
      using errcode = 'P0001';
  end if;

  return new;
end;
$$;
