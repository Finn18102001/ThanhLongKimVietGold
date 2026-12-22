-- P19 Phase 2d: PO-approved metal_class cleanup (Tab 1 + Tab 2) and Customer Tier backfill
-- Approved by PO on 2026-12-22:
--   1. Tab 1: category containing "trang sức" -> GOLD_JEWELRY (gold) / SILVER_JEWELRY (silver); category "VÀNG 24K" -> GOLD_INVESTMENT.
--   2. Tab 2: fix 13 misclassified products in named categories to match category metal_class (keep empty-category "DÂY CHUYỀN 18K" as GOLD_JEWELRY).
--   3. Backfill pos_sale_items.tier_metal_class and recompute pos_customer_tiers for all customers with completed sales.

-- Step 1: Tab 1 (products with metal_class IS NULL)
update public.products p
set metal_class = 'GOLD_JEWELRY'
from (
  select p2.id
  from public.products p2
  left join public.categories c on c.id = p2.category_id
  where p2.metal_class is null
    and lower(coalesce(c.name, p2.category, '')) like '%trang sức%'
    and lower(coalesce(c.name, p2.category, '')) not like '%bạc%'
) target
where p.id = target.id;

update public.products p
set metal_class = 'SILVER_JEWELRY'
from (
  select p2.id
  from public.products p2
  left join public.categories c on c.id = p2.category_id
  where p2.metal_class is null
    and lower(coalesce(c.name, p2.category, '')) like '%trang sức%'
    and lower(coalesce(c.name, p2.category, '')) like '%bạc%'
) target
where p.id = target.id;

update public.products p
set metal_class = 'GOLD_INVESTMENT'
from (
  select p2.id
  from public.products p2
  left join public.categories c on c.id = p2.category_id
  where p2.metal_class is null
    and lower(coalesce(c.name, p2.category, '')) = 'vàng 24k'
) target
where p.id = target.id;

-- Step 2: Tab 2 (13 misclassified products in named categories)
update public.products p
set metal_class = 'SILVER_JEWELRY'
from (
  select p2.id
  from public.products p2
  left join public.categories c on c.id = p2.category_id
  where coalesce(c.name, p2.category, '') = 'Bạc Trang Sức'
    and p2.metal_class = 'SILVER_INVESTMENT'
) target
where p.id = target.id;

update public.products p
set metal_class = 'GOLD_JEWELRY'
from (
  select p2.id
  from public.products p2
  left join public.categories c on c.id = p2.category_id
  where coalesce(c.name, p2.category, '') in ('TRANG SỨC 10K', 'TRANG SỨC 24K')
    and p2.metal_class is not null
    and p2.metal_class <> 'GOLD_JEWELRY'
) target
where p.id = target.id;

-- Step 3: Backfill pos_sale_items.tier_metal_class snapshot for historical lines
update public.pos_sale_items si
set tier_metal_class = p.metal_class
from public.pos_skus k
join public.products p on p.id = k.catalog_product_id
where si.sku_id = k.id
  and si.tier_metal_class is null
  and p.metal_class is not null;

-- Step 4: Backfill pos_customer_tiers for all customers with at least one COMPLETED sale
do $$
declare
  v_cid uuid;
begin
  for v_cid in
    select distinct customer_id
    from public.pos_sales
    where status = 'COMPLETED'
      and customer_id is not null
  loop
    perform pos_private.recompute_customer_tier(v_cid, null, 'BACKFILL');
  end loop;
end;
$$;
