-- Cursor - p19-customer-tier - 22/12/2026
-- PO duyệt (t211u): backfill snapshot tier_metal_class cho 4 dòng bán COMPLETED thuộc 8 SP VÀNG 10K mục 4-11
-- (đã gán GOLD_JEWELRY ở 20261223002000), rồi tính lại hạng 4 khách liên quan.
-- Không đụng dòng nào khác: chỉ các sku có catalog_product_id thuộc danh sách 8 SP này.

-- 1) Snapshot theo 00-BACKUP-ROLLBACK.md §3
create table if not exists tlkv_backup_20261110.pos_sale_items__p19 as table public.pos_sale_items;
create table if not exists tlkv_backup_20261110.pos_customer_tiers__p19 as table public.pos_customer_tiers;
create table if not exists tlkv_backup_20261110.pos_customer_tier_history__p19 as table public.pos_customer_tier_history;
alter table tlkv_backup_20261110.pos_sale_items__p19 enable row level security;
alter table tlkv_backup_20261110.pos_customer_tiers__p19 enable row level security;
alter table tlkv_backup_20261110.pos_customer_tier_history__p19 enable row level security;
revoke all on tlkv_backup_20261110.pos_sale_items__p19 from anon, authenticated;
revoke all on tlkv_backup_20261110.pos_customer_tiers__p19 from anon, authenticated;
revoke all on tlkv_backup_20261110.pos_customer_tier_history__p19 from anon, authenticated;

-- 2) Backfill snapshot + recompute, có kiểm tra
do $$
declare
  n_items int;
  r record;
begin
  update public.pos_sale_items si
     set tier_metal_class = p.metal_class
    from public.pos_skus k
    join public.products p on p.id = k.catalog_product_id
   where si.sku_id = k.id
     and si.tier_metal_class is null
     and p.metal_class is not null
     and p.id in (
       'c58af743-6a60-4265-b197-3289463b0616',
       '2faa41af-6dff-49e7-8b9f-e852432f46cf',
       '0e689439-d03c-4146-9e72-a7936ae639f9',
       '73214d14-4f59-4937-9252-7ccee706eacc',
       '37bc46d0-1b48-436e-b560-80c5828ba697',
       '424c126a-ccef-4573-bc14-78c919e2a6e0',
       'b7188002-343d-4c0e-809e-7329967cff50',
       'a5b744ea-06b9-4850-8a9d-70563de88a6d'
     );
  get diagnostics n_items = row_count;

  if n_items <> 4 then
    raise exception 'P19 backfill tier_metal_class expected 4 lines, got %', n_items;
  end if;

  -- Tính lại hạng cho khách của 4 dòng trên (nguồn BACKFILL, gắn với sale gốc)
  for r in
    select s.customer_id, si.sale_id
      from public.pos_sale_items si
      join public.pos_sales s on s.id = si.sale_id
     where si.tier_metal_class is not null
       and si.id in (
         '48338bb8-7cd2-4c11-b143-73a981835037',
         '3062eca1-02b2-441f-b824-1cab703e258c',
         '10b5aea4-4832-45e5-94f0-e405f377b8b5',
         'ac581714-f910-41f1-9037-d31c777cad6a'
       )
  loop
    perform pos_private.recompute_customer_tier(r.customer_id, r.sale_id, 'BACKFILL');
  end loop;
end $$;
