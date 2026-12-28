-- START - ECO0692_ANHNT - P26 - 28/12/2026
-- P26e regression (chạy SAU migration 20261228045134 trong cùng transaction, rồi ROLLBACK bằng exception cuối).
-- Trigger DEFERRED → dùng SET CONSTRAINTS ALL IMMEDIATE để bắn ngay.
select set_config('request.jwt.claims', json_build_object(
  'sub', (select id from auth.users where email = 'tuananh18101@gmail.com'),
  'email', 'tuananh18101@gmail.com',
  'role', 'authenticated')::text, true);

create temp table _p26e (case_name text, result text) on commit drop;
create temp table _p26e_ctx on commit drop as
select
  '00000000-0000-0000-0000-000000000001'::uuid as branch,
  (select id from public.pos_employee_gold_accounts where code = 'QV-000002') as main,
  (select id from public.pos_skus where sku = 'TLKVTS001913') as sku_held,
  (select id from public.pos_skus where sku = 'tlkv-nt-3') as sku_free,
  gen_random_uuid() as sale_admin,
  gen_random_uuid() as sale_custody,
  gen_random_uuid() as adj_ref;

create temp table _p26e_before on commit drop as
select g.sku_id, g.quantity from public.pos_employee_gold_stock g, _p26e_ctx c where g.account_id = c.main;

-- 1. Điều chỉnh kho OUT 1 (mã quỹ chính đang giữ) → STORE_OUT_SYNC 1.
select pos_private.apply_stock_change_at(c.branch, c.sku_held, -1, 'STOCK_ADJUSTMENT_OUT', 'test p26e adjust',
  'ADJUSTMENT', c.adj_ref, 'tuananh18101@gmail.com') from _p26e_ctx c;
-- 2. Admin bán (SALE) 2 dòng cùng mã, không có custody → 2 dòng SALE_CUSTODY ref 'sale'.
select pos_private.apply_stock_change_at(c.branch, c.sku_held, -1, 'SALE', 'test p26e admin sale',
  'SALE', c.sale_admin, 'tuananh18101@gmail.com') from _p26e_ctx c;
select pos_private.apply_stock_change_at(c.branch, c.sku_held, -2, 'SALE', 'test p26e admin sale 2',
  'SALE', c.sale_admin, 'tuananh18101@gmail.com') from _p26e_ctx c;
-- 3. Luồng xác nhận trả vàng có custody: trừ kho trước, custody sau → trigger bỏ qua.
select pos_private.apply_stock_change_at(c.branch, c.sku_held, -1, 'SALE', 'test p26e custody sale',
  'SALE', c.sale_custody, 'tuananh18101@gmail.com') from _p26e_ctx c;
select pos_private.employee_gold_post(c.main, c.sku_held, 'SALE_CUSTODY', 'OUT', 1, 'test p26e custody',
  'tuananh18101@gmail.com', now(), null, 'sale', c.sale_custody, 'TEST', 'pos_sale_items', gen_random_uuid(), null)
from _p26e_ctx c;
-- 4. Mã quỹ chính không giữ → không ghi gì.
select pos_private.apply_stock_change_at(c.branch, c.sku_free, -1, 'STOCK_ADJUSTMENT_OUT', 'test p26e free',
  'ADJUSTMENT', c.adj_ref, 'tuananh18101@gmail.com') from _p26e_ctx c;

set constraints all immediate;

insert into _p26e
select 'ledger ' || coalesce(l.reference_type, '-') || ' ' || l.txn_type,
  format('qty=%s %s->%s src=%s ref=%s actor=%s | %s', l.quantity, l.qty_before, l.qty_after,
    coalesce(l.source_table, '-'), l.reference_code, l.actor_email, l.content)
from public.pos_employee_gold_ledger l, _p26e_ctx c
where l.account_id = c.main and l.created_at = now() and l.sku_id in (c.sku_held, c.sku_free);

insert into _p26e
select 'main delta held', ((select quantity from public.pos_employee_gold_stock g where g.account_id = c.main and g.sku_id = c.sku_held)
  - (select quantity from _p26e_before b where b.sku_id = c.sku_held))::text || ' (expect -5: adj1 + sale3 + custody1)'
from _p26e_ctx c;
insert into _p26e
select 'main free row', coalesce((select quantity::text from public.pos_employee_gold_stock g where g.account_id = c.main and g.sku_id = c.sku_free), 'none')
from _p26e_ctx c;
insert into _p26e
select 'sync failures', count(*)::text from public.pos_audit_log where action = 'EMP_GOLD_MAIN_SYNC_FAILED' and created_at = now();

-- 5. Hủy HĐ admin → employee_gold_reverse_sale_custody hoàn 3 về quỹ chính.
insert into _p26e
select 'void reversal', (pos_private.employee_gold_reverse_sale_custody(c.sale_admin, 'tuananh18101@gmail.com', 'test p26e void', 'TEST-VOID'))::text
from _p26e_ctx c;
insert into _p26e
select 'main delta held after void', ((select quantity from public.pos_employee_gold_stock g where g.account_id = c.main and g.sku_id = c.sku_held)
  - (select quantity from _p26e_before b where b.sku_id = c.sku_held))::text || ' (expect -2)'
from _p26e_ctx c;
-- END - ECO0692_ANHNT - P26 - 28/12/2026
