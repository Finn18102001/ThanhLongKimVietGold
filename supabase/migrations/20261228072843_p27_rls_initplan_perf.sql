-- START - ECO0692_ANHNT - P27 - 28/12/2026
-- DB chậm từ 26/12 (P22 lô 5 RLS theo cơ sở): policy gọi tlkv_branch_visible(branch_id) và các hàm
-- tlkv_* / auth.* theo TỪNG DÒNG (plpgsql SECURITY DEFINER, không inline) → mỗi dòng chạy lại
-- tra JWT + pos_staff nhiều lần; đọc pos_sale_items/pos_sales/pos_label_pieces mất 0,5–3s, vượt
-- statement_timeout 8s của authenticated khi tải cao.
-- Sửa: chỉ đổi cách tính, không đổi quyền —
--   * tlkv_xxx() / auth.uid() / auth.jwt() → (select …)  (initPlan, tính 1 lần mỗi câu truy vấn)
--   * tlkv_branch_visible(col) → khai triển đúng thân hàm:
--       col is not null and has_pos_access and (is_cross_branch_role(staff_role) or col = current_branch_id)
--     với từng hàm con bọc (select …).
-- Phạm vi: 78 policy trên bảng public.pos_* (PO chốt 28/12: không chạm bảng Website).
-- Backup: tlkv_backup_20261110._policies__p27_20261228 (định nghĩa policy trước khi sửa).
-- §32.1: không tạo/đổi bảng, không đổi GRANT bảng; hàm mới có GRANT EXECUTE tường minh.
-- Rollback: alter policy lại từ qual/with_check trong bảng backup trên.

set local lock_timeout = '5s';

create or replace function public.tlkv_is_cross_branch()
returns boolean
language sql
stable
security definer
set search_path = ''
set row_security = off
as $$
  select pos_private.is_cross_branch_role(coalesce(public.tlkv_staff_role(), ''));
$$;

revoke all on function public.tlkv_is_cross_branch() from public, anon;
grant execute on function public.tlkv_is_cross_branch() to authenticated, service_role;

alter policy pos_app_settings_admin_write on public.pos_app_settings
  using ((select public.tlkv_is_admin()))
  with check ((select public.tlkv_is_admin()));

alter policy pos_app_settings_select_pos on public.pos_app_settings
  using ((select public.tlkv_has_pos_access()));

alter policy pos_audit_admin_select on public.pos_audit_log
  using (((select public.tlkv_is_admin()) AND (branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_branch_transfer_disc_select on public.pos_branch_transfer_discrepancies
  using (((select public.tlkv_can_admin_read()) AND (select public.tlkv_has_pos_access())));

alter policy pos_branch_transfer_items_select on public.pos_branch_transfer_items
  using ((EXISTS ( SELECT 1
   FROM pos_branch_transfers t
  WHERE ((t.id = pos_branch_transfer_items.transfer_id) AND ((t.from_branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or t.from_branch_id = (select public.tlkv_current_branch_id()))) OR (t.to_branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or t.to_branch_id = (select public.tlkv_current_branch_id()))))))));

alter policy pos_branch_transfers_select on public.pos_branch_transfers
  using (((from_branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or from_branch_id = (select public.tlkv_current_branch_id()))) OR (to_branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or to_branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_buy_attachments_admin_select on public.pos_buy_attachments
  using (((select public.tlkv_has_pos_access()) AND (EXISTS ( SELECT 1
   FROM pos_buys p
  WHERE ((p.id = pos_buy_attachments.buy_id) AND (p.branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or p.branch_id = (select public.tlkv_current_branch_id()))))))));

alter policy pos_buy_charges_select on public.pos_buy_charges
  using ((true AND (EXISTS ( SELECT 1
   FROM pos_buys p
  WHERE ((p.id = pos_buy_charges.buy_id) AND (p.branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or p.branch_id = (select public.tlkv_current_branch_id()))))))));

alter policy pos_buy_items_pos_select on public.pos_buy_items
  using ((true AND (EXISTS ( SELECT 1
   FROM pos_buys p
  WHERE ((p.id = pos_buy_items.buy_id) AND (p.branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or p.branch_id = (select public.tlkv_current_branch_id()))))))));

alter policy pos_buy_payments_pos_select on public.pos_buy_payments
  using ((true AND (EXISTS ( SELECT 1
   FROM pos_buys p
  WHERE ((p.id = pos_buy_payments.buy_id) AND (p.branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or p.branch_id = (select public.tlkv_current_branch_id()))))))));

alter policy pos_buys_pos_select on public.pos_buys
  using ((true AND (branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_cash_accounts_admin_select on public.pos_cash_accounts
  using (((select public.tlkv_can_admin_read()) AND (branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_cash_ledger_admin_select on public.pos_cash_ledger
  using (((select public.tlkv_can_admin_read()) AND (branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_categories_admin_select on public.pos_categories
  using ((select public.tlkv_is_admin()));

alter policy pos_category_skus_admin_select on public.pos_category_skus
  using ((select public.tlkv_is_admin()));

alter policy pos_customer_documents_pos_select on public.pos_customer_documents
  using ((select public.tlkv_has_pos_access()));

alter policy pos_customer_tier_history_select on public.pos_customer_tier_history
  using (((select auth.uid()) IS NOT NULL));

alter policy pos_customer_tiers_select on public.pos_customer_tiers
  using (((select auth.uid()) IS NOT NULL));

alter policy pos_customers_pos_select on public.pos_customers
  using ((select public.tlkv_has_pos_access()));

alter policy pos_employee_cash_accounts_select on public.pos_employee_cash_accounts
  using ((((select public.tlkv_is_admin()) OR ((kind = 'STAFF'::text) AND (staff_id IS NOT NULL) AND (staff_id = ( SELECT s.id
   FROM pos_staff s
  WHERE ((lower(s.email) = lower(COALESCE(((select auth.jwt()) ->> 'email'::text), ''::text))) AND s.is_active)
 LIMIT 1)))) AND (branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_employee_cash_ledger_select on public.pos_employee_cash_ledger
  using ((((select public.tlkv_is_admin()) OR (EXISTS ( SELECT 1
   FROM (pos_employee_cash_accounts a
     JOIN pos_staff s ON ((s.id = a.staff_id)))
  WHERE ((a.id = pos_employee_cash_ledger.account_id) AND (a.kind = 'STAFF'::text) AND (lower(s.email) = lower(COALESCE(((select auth.jwt()) ->> 'email'::text), ''::text))) AND s.is_active)))) AND (branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_employee_cash_requests_select on public.pos_employee_cash_requests
  using ((((select public.tlkv_is_admin()) OR (EXISTS ( SELECT 1
   FROM (pos_staff s
     JOIN pos_employee_cash_accounts a ON (((a.staff_id = s.id) AND (a.kind = 'STAFF'::text) AND a.is_active)))
  WHERE ((lower(s.email) = lower((select public.tlkv_current_email()))) AND s.is_active)))) AND (branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_employee_cash_transfers_select on public.pos_employee_cash_transfers
  using ((((select public.tlkv_is_admin()) OR (EXISTS ( SELECT 1
   FROM (pos_employee_cash_accounts a
     JOIN pos_staff s ON ((s.id = a.staff_id)))
  WHERE ((a.kind = 'STAFF'::text) AND (a.id = ANY (ARRAY[pos_employee_cash_transfers.from_account_id, pos_employee_cash_transfers.to_account_id])) AND (lower(s.email) = lower(COALESCE(((select auth.jwt()) ->> 'email'::text), ''::text))) AND s.is_active)))) AND (branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_employee_gold_accounts_select on public.pos_employee_gold_accounts
  using ((((select public.tlkv_is_admin()) OR ((kind = 'STAFF'::text) AND (staff_id = ( SELECT s.id
   FROM pos_staff s
  WHERE ((lower(s.email) = lower(COALESCE(((select auth.jwt()) ->> 'email'::text), ''::text))) AND s.is_active)
 LIMIT 1)))) AND (branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_employee_gold_count_lines_select on public.pos_employee_gold_count_lines
  using ((((select public.tlkv_is_admin()) OR (EXISTS ( SELECT 1
   FROM ((pos_employee_gold_counts c
     JOIN pos_employee_gold_accounts a ON ((a.id = c.account_id)))
     JOIN pos_staff s ON ((s.id = a.staff_id)))
  WHERE ((c.id = pos_employee_gold_count_lines.count_id) AND (a.kind = 'STAFF'::text) AND (lower(s.email) = lower(COALESCE(((select auth.jwt()) ->> 'email'::text), ''::text))) AND s.is_active)))) AND (EXISTS ( SELECT 1
   FROM pos_employee_gold_counts p
  WHERE ((p.id = pos_employee_gold_count_lines.count_id) AND (p.branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or p.branch_id = (select public.tlkv_current_branch_id()))))))));

alter policy pos_employee_gold_counts_select on public.pos_employee_gold_counts
  using ((((select public.tlkv_is_admin()) OR (EXISTS ( SELECT 1
   FROM (pos_employee_gold_accounts a
     JOIN pos_staff s ON ((s.id = a.staff_id)))
  WHERE ((a.id = pos_employee_gold_counts.account_id) AND (a.kind = 'STAFF'::text) AND (lower(s.email) = lower(COALESCE(((select auth.jwt()) ->> 'email'::text), ''::text))) AND s.is_active)))) AND (branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_employee_gold_ledger_select on public.pos_employee_gold_ledger
  using ((((select public.tlkv_is_admin()) OR (EXISTS ( SELECT 1
   FROM (pos_employee_gold_accounts a
     JOIN pos_staff s ON ((s.id = a.staff_id)))
  WHERE ((a.id = pos_employee_gold_ledger.account_id) AND (a.kind = 'STAFF'::text) AND (lower(s.email) = lower(COALESCE(((select auth.jwt()) ->> 'email'::text), ''::text))) AND s.is_active)))) AND (branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_employee_gold_stock_select on public.pos_employee_gold_stock
  using ((((select public.tlkv_is_admin()) OR (EXISTS ( SELECT 1
   FROM (pos_employee_gold_accounts a
     JOIN pos_staff s ON ((s.id = a.staff_id)))
  WHERE ((a.id = pos_employee_gold_stock.account_id) AND (a.kind = 'STAFF'::text) AND (lower(s.email) = lower(COALESCE(((select auth.jwt()) ->> 'email'::text), ''::text))) AND s.is_active)))) AND (branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_employee_gold_transfers_select on public.pos_employee_gold_transfers
  using ((((select public.tlkv_is_admin()) OR (EXISTS ( SELECT 1
   FROM (pos_employee_gold_accounts a
     JOIN pos_staff s ON ((s.id = a.staff_id)))
  WHERE ((a.kind = 'STAFF'::text) AND (a.id = ANY (ARRAY[pos_employee_gold_transfers.from_account_id, pos_employee_gold_transfers.to_account_id])) AND (lower(s.email) = lower(COALESCE(((select auth.jwt()) ->> 'email'::text), ''::text))) AND s.is_active)))) AND (branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_exchange_groups_select_authenticated on public.pos_exchange_groups
  using ((true AND (branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_stock_pos_select on public.pos_inventory_stock
  using (((select public.tlkv_has_pos_access()) AND (branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_tx_pos_select on public.pos_inventory_transactions
  using (((select public.tlkv_has_pos_access()) AND (branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_inventory_units_staff_all_delete on public.pos_inventory_units
  using ((((select auth.uid()) IS NOT NULL) AND (branch_id = (select public.tlkv_current_branch_id()))));

alter policy pos_inventory_units_staff_all_insert on public.pos_inventory_units
  with check ((((select auth.uid()) IS NOT NULL) AND (branch_id = (select public.tlkv_current_branch_id()))));

alter policy pos_inventory_units_staff_all_select on public.pos_inventory_units
  using ((((select auth.uid()) IS NOT NULL) AND (branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_inventory_units_staff_all_update on public.pos_inventory_units
  using ((((select auth.uid()) IS NOT NULL) AND (branch_id = (select public.tlkv_current_branch_id()))))
  with check ((((select auth.uid()) IS NOT NULL) AND (branch_id = (select public.tlkv_current_branch_id()))));

alter policy pos_invoices_pos_select on public.pos_invoices
  using (((select public.tlkv_has_pos_access()) AND (branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_label_draft_print_log_staff_delete on public.pos_label_draft_print_log
  using ((((select auth.uid()) IS NOT NULL) AND (branch_id = (select public.tlkv_current_branch_id()))));

alter policy pos_label_draft_print_log_staff_insert on public.pos_label_draft_print_log
  with check ((((select auth.uid()) IS NOT NULL) AND (branch_id = (select public.tlkv_current_branch_id()))));

alter policy pos_label_draft_print_log_staff_select on public.pos_label_draft_print_log
  using ((((select auth.uid()) IS NOT NULL) AND (branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_label_draft_print_log_staff_update on public.pos_label_draft_print_log
  using ((((select auth.uid()) IS NOT NULL) AND (branch_id = (select public.tlkv_current_branch_id()))))
  with check ((((select auth.uid()) IS NOT NULL) AND (branch_id = (select public.tlkv_current_branch_id()))));

alter policy pos_label_drafts_staff_all_delete on public.pos_label_drafts
  using ((((select auth.uid()) IS NOT NULL) AND (branch_id = (select public.tlkv_current_branch_id()))));

alter policy pos_label_drafts_staff_all_insert on public.pos_label_drafts
  with check ((((select auth.uid()) IS NOT NULL) AND (branch_id = (select public.tlkv_current_branch_id()))));

alter policy pos_label_drafts_staff_all_select on public.pos_label_drafts
  using ((((select auth.uid()) IS NOT NULL) AND (branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_label_drafts_staff_all_update on public.pos_label_drafts
  using ((((select auth.uid()) IS NOT NULL) AND (branch_id = (select public.tlkv_current_branch_id()))))
  with check ((((select auth.uid()) IS NOT NULL) AND (branch_id = (select public.tlkv_current_branch_id()))));

alter policy pos_label_pieces_auth_all_delete on public.pos_label_pieces
  using ((true AND (branch_id = (select public.tlkv_current_branch_id()))));

alter policy pos_label_pieces_auth_all_insert on public.pos_label_pieces
  with check ((true AND (branch_id = (select public.tlkv_current_branch_id()))));

alter policy pos_label_pieces_auth_all_select on public.pos_label_pieces
  using ((true AND (branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_label_pieces_auth_all_update on public.pos_label_pieces
  using ((true AND (branch_id = (select public.tlkv_current_branch_id()))))
  with check ((true AND (branch_id = (select public.tlkv_current_branch_id()))));

alter policy pos_label_print_log_auth_all_delete on public.pos_label_print_log
  using ((true AND (branch_id = (select public.tlkv_current_branch_id()))));

alter policy pos_label_print_log_auth_all_insert on public.pos_label_print_log
  with check ((true AND (branch_id = (select public.tlkv_current_branch_id()))));

alter policy pos_label_print_log_auth_all_select on public.pos_label_print_log
  using ((true AND (branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_label_print_log_auth_all_update on public.pos_label_print_log
  using ((true AND (branch_id = (select public.tlkv_current_branch_id()))))
  with check ((true AND (branch_id = (select public.tlkv_current_branch_id()))));

alter policy pos_payables_pos_select on public.pos_payables
  using ((true AND (branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_price_exceptions_pos_select on public.pos_price_exceptions
  using ((true AND (((transaction_type = 'SALE'::text) AND (EXISTS ( SELECT 1
   FROM pos_sales s
  WHERE ((s.id = pos_price_exceptions.transaction_id) AND (s.branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or s.branch_id = (select public.tlkv_current_branch_id()))))))) OR ((transaction_type = 'BUY'::text) AND (EXISTS ( SELECT 1
   FROM pos_buys b
  WHERE ((b.id = pos_price_exceptions.transaction_id) AND (b.branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or b.branch_id = (select public.tlkv_current_branch_id()))))))))));

alter policy pos_purchase_items_pos_select on public.pos_purchase_items
  using (((select public.tlkv_has_pos_access()) AND (EXISTS ( SELECT 1
   FROM pos_purchase_receipts p
  WHERE ((p.id = pos_purchase_items.receipt_id) AND (p.branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or p.branch_id = (select public.tlkv_current_branch_id()))))))));

alter policy pos_purchase_payments_admin_select on public.pos_purchase_payments
  using (((select public.tlkv_has_pos_access()) AND (EXISTS ( SELECT 1
   FROM pos_purchase_receipts p
  WHERE ((p.id = pos_purchase_payments.receipt_id) AND (p.branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or p.branch_id = (select public.tlkv_current_branch_id()))))))));

alter policy pos_purchase_pos_select on public.pos_purchase_receipts
  using (((select public.tlkv_has_pos_access()) AND (branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_receivables_pos_select on public.pos_receivables
  using ((true AND (branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_return_items_admin_select on public.pos_return_items
  using (((select public.tlkv_is_admin()) AND (EXISTS ( SELECT 1
   FROM pos_returns p
  WHERE ((p.id = pos_return_items.return_id) AND (p.branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or p.branch_id = (select public.tlkv_current_branch_id()))))))));

alter policy pos_returns_admin_select on public.pos_returns
  using (((select public.tlkv_is_admin()) AND (branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_sale_charges_select on public.pos_sale_charges
  using ((true AND (EXISTS ( SELECT 1
   FROM pos_sales p
  WHERE ((p.id = pos_sale_charges.sale_id) AND (p.branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or p.branch_id = (select public.tlkv_current_branch_id()))))))));

alter policy pos_sale_items_pos_select on public.pos_sale_items
  using (((select public.tlkv_has_pos_access()) AND (EXISTS ( SELECT 1
   FROM pos_sales p
  WHERE ((p.id = pos_sale_items.sale_id) AND (p.branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or p.branch_id = (select public.tlkv_current_branch_id()))))))));

alter policy pos_sale_payments_select_authenticated on public.pos_sale_payments
  using ((true AND (EXISTS ( SELECT 1
   FROM pos_sales p
  WHERE ((p.id = pos_sale_payments.sale_id) AND (p.branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or p.branch_id = (select public.tlkv_current_branch_id()))))))));

alter policy pos_sale_voucher_snapshots_read_authenticated on public.pos_sale_voucher_snapshots
  using ((true AND (EXISTS ( SELECT 1
   FROM pos_sales p
  WHERE ((p.id = pos_sale_voucher_snapshots.sale_id) AND (p.branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or p.branch_id = (select public.tlkv_current_branch_id()))))))));

alter policy pos_sales_pos_select on public.pos_sales
  using (((select public.tlkv_has_pos_access()) AND (branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_skus_pos_select on public.pos_skus
  using ((select public.tlkv_has_pos_access()));

alter policy pos_staff_admin_select on public.pos_staff
  using (((select public.tlkv_can_admin_read()) AND (branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_adjust_admin_select on public.pos_stock_adjustments
  using (((select public.tlkv_is_admin()) AND (branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_stock_count_items_admin_select on public.pos_stock_count_items
  using (((select public.tlkv_is_admin()) AND (EXISTS ( SELECT 1
   FROM pos_stock_counts p
  WHERE ((p.id = pos_stock_count_items.count_id) AND (p.branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or p.branch_id = (select public.tlkv_current_branch_id()))))))));

alter policy pos_stock_counts_admin_select on public.pos_stock_counts
  using (((select public.tlkv_is_admin()) AND (branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_supplier_debt_admin_select on public.pos_supplier_debt_ledger
  using (((select public.tlkv_has_pos_access()) AND (branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_suppliers_admin_select on public.pos_suppliers
  using (((select public.tlkv_has_pos_access()) AND (branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_vouchers_read_authenticated on public.pos_vouchers
  using ((true AND (branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_vouchers_write_admin_delete on public.pos_vouchers
  using (((select public.tlkv_is_admin()) AND (branch_id = (select public.tlkv_current_branch_id()))));

alter policy pos_vouchers_write_admin_insert on public.pos_vouchers
  with check (((select public.tlkv_is_admin()) AND (branch_id = (select public.tlkv_current_branch_id()))));

alter policy pos_vouchers_write_admin_select on public.pos_vouchers
  using (((select public.tlkv_is_admin()) AND (branch_id is not null and (select public.tlkv_has_pos_access()) and ((select public.tlkv_is_cross_branch()) or branch_id = (select public.tlkv_current_branch_id())))));

alter policy pos_vouchers_write_admin_update on public.pos_vouchers
  using (((select public.tlkv_is_admin()) AND (branch_id = (select public.tlkv_current_branch_id()))))
  with check (((select public.tlkv_is_admin()) AND (branch_id = (select public.tlkv_current_branch_id()))));

-- END - ECO0692_ANHNT - P27 - 28/12/2026
