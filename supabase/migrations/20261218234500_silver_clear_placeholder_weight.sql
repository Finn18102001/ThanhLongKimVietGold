-- PO 2026-12-18 (t179u): bạc có KL → «N chỉ», không KL → «chiếc». UI dựa vào products.weight
-- (pos_skus.weight_chi luôn > 0, tự = 1 khi trống). Một số SKU bạc nhập với KL 0 nhưng products.weight = 1
-- → trả về NULL. Chỉ SKU: bạc, products.weight = 1, pos_skus.weight_chi = 1, mọi dòng phiếu nhập weight = 0.
-- Không đụng pos_skus.weight_chi (CHECK > 0). Không SKU nào hiện Website / link bảng giá (kiểm 18/12).

create table if not exists tlkv_backup_20261110.products_weight_silver_20261218 (
  product_id text primary key,
  sku text not null,
  old_weight numeric,
  backed_up_at timestamptz not null default now()
);
-- Backup schema không expose Data API.
revoke all on tlkv_backup_20261110.products_weight_silver_20261218 from public, anon, authenticated;

insert into tlkv_backup_20261110.products_weight_silver_20261218 (product_id, sku, old_weight)
select p.id, s.sku, p.weight
from public.products p
join public.pos_skus s on s.catalog_product_id = p.id
where (
    upper(coalesce(s.receive_metal_kind, '')) = 'SILVER'
    or (
      upper(coalesce(s.receive_metal_kind, '')) <> 'GOLD'
      and upper(coalesce(p.metal_class, '')) like 'SILVER%'
    )
  )
  and p.weight = 1
  and s.weight_chi = 1
  and exists (select 1 from public.pos_purchase_items pi where pi.sku_id = s.id)
  and not exists (
    select 1 from public.pos_purchase_items pi where pi.sku_id = s.id and pi.weight_chi > 0
  )
on conflict (product_id) do nothing;

update public.products p
set weight = null
from tlkv_backup_20261110.products_weight_silver_20261218 b
where p.id = b.product_id
  and p.weight = b.old_weight;
