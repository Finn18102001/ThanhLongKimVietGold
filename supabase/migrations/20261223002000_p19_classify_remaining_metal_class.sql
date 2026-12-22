-- Cursor - p19-customer-tier - 22/12/2026
-- Phân loại 57 sản phẩm còn metal_class NULL theo PO (t211u).
-- Không đụng: 000137, 000338, 000506, "Vàng Thị Trường 9", 2 sản phẩm không hoạt động (TLKVTS000020, TLKVTS000086).
-- Không backfill tier_metal_class lịch sử và không recompute tier ở migration này (chờ PO duyệt riêng).

-- 1) Snapshot theo 00-BACKUP-ROLLBACK.md §3
create table if not exists tlkv_backup_20261110.products__p19 as table public.products;
alter table tlkv_backup_20261110.products__p19 enable row level security;
revoke all on tlkv_backup_20261110.products__p19 from anon, authenticated;

-- 2) Phân loại, có kiểm tra số dòng; sai số thì rollback cả migration
do $$
declare
  n_tranh int;
  n_bac int;
  n_v10k int;
begin
  -- Tranh (39) -> GOLD_INVESTMENT
  update public.products
     set metal_class = 'GOLD_INVESTMENT'
   where metal_class is null and category = 'Tranh';
  get diagnostics n_tranh = row_count;

  -- Bạc Tích Trữ (10) -> SILVER_INVESTMENT
  update public.products
     set metal_class = 'SILVER_INVESTMENT'
   where metal_class is null and category = 'Bạc Tích Trữ';
  get diagnostics n_bac = row_count;

  -- VÀNG 10K mục 4-11 (8) -> GOLD_JEWELRY
  update public.products
     set metal_class = 'GOLD_JEWELRY'
   where metal_class is null
     and id in (
       'c58af743-6a60-4265-b197-3289463b0616', -- LACTAYV10K000491
       '2faa41af-6dff-49e7-8b9f-e852432f46cf', -- NHAN10K000522
       '0e689439-d03c-4146-9e72-a7936ae639f9', -- V10KCHARM
       '73214d14-4f59-4937-9252-7ccee706eacc', -- V10KDAYCHUYEN
       '37bc46d0-1b48-436e-b560-80c5828ba697', -- V10KKLT000340
       '424c126a-ccef-4573-bc14-78c919e2a6e0', -- V10KLT0000001
       'b7188002-343d-4c0e-809e-7329967cff50', -- V10KMAT000001
       'a5b744ea-06b9-4850-8a9d-70563de88a6d'  -- V10KNHAN000213
     );
  get diagnostics n_v10k = row_count;

  if n_tranh <> 39 or n_bac <> 10 or n_v10k <> 8 then
    raise exception 'P19 classify mismatch: tranh=% bac=% v10k=%', n_tranh, n_bac, n_v10k;
  end if;
end $$;
