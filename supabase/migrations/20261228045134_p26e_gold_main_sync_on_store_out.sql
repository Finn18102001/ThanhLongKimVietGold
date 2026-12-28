-- START - ECO0692_ANHNT - P26 - 28/12/2026
-- PO 2026-12-28: kho = tổng các quỹ vàng NV. Khi kho giảm mà không có quỹ NV nào trừ custody
-- (admin không có quỹ vàng xác nhận trả vàng, bán, điều chỉnh/kiểm kê, chuyển cơ sở, hủy phiếu nhập, gia công...)
-- → tự trừ ở Quỹ vàng chính (fund_role = MAIN) của cơ sở, tối đa bằng số quỹ đang giữ (không bao giờ chặn luồng kho).
--   * Giảm kho loại SALE  → SALE_CUSTODY (reference_type = 'sale') để hủy HĐ tự hoàn về quỹ chính
--     qua employee_gold_reverse_sale_custody như hiện có.
--   * Loại khác           → STORE_OUT_SYNC.
-- Trigger DEFERRED tới commit: employee_sale_confirm_gold / complete_exchange trừ kho TRƯỚC rồi mới ghi
-- SALE_CUSTODY; tới commit mới biết đơn đã có quỹ NV trừ hay chưa → bỏ qua nếu đã có.
-- Backup: tlkv_backup_20261110._routines__p26_20261228 (pos_employee_gold_ledger_txn_type_check__before_p26e)
-- §32.1: không tạo bảng; chỉ đổi CHECK trên bảng có sẵn, không đổi GRANT.

alter table public.pos_employee_gold_ledger
  drop constraint if exists pos_employee_gold_ledger_txn_type_check;
alter table public.pos_employee_gold_ledger
  add constraint pos_employee_gold_ledger_txn_type_check
  check (txn_type = any (array[
    'ADMIN_CAPITAL_IN', 'ADMIN_CAPITAL_OUT', 'ADMIN_ALLOCATE', 'TRANSFER',
    'SALE_OUT', 'SALE_CUSTODY', 'BUY_IN', 'VOID_REVERSAL', 'STORE_OUT_SYNC'
  ]::text[]));

create or replace function pos_private.employee_gold_sync_main_on_store_out()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_need integer := -NEW.quantity;
  v_main uuid;
  v_have integer;
  v_n integer;
  v_is_sale boolean := upper(coalesce(NEW.reference_type, '')) = 'SALE' and NEW.reference_id is not null;
  v_ref_code text;
begin
  if v_need <= 0 or NEW.branch_id is null then
    return null;
  end if;

  begin
    if exists (
      select 1 from public.pos_employee_gold_ledger l
      where l.source_table = 'pos_inventory_transactions' and l.source_row_id = NEW.id
    ) then
      return null;
    end if;

    if v_is_sale and exists (
      select 1 from public.pos_employee_gold_ledger l
      where l.reference_id = NEW.reference_id
        and l.sku_id = NEW.sku_id
        and l.txn_type = 'SALE_CUSTODY' and l.direction = 'OUT'
        and l.source_table is distinct from 'pos_inventory_transactions'
        and l.created_at = NEW.created_at
    ) then
      return null;
    end if;

    select a.id into v_main
    from public.pos_employee_gold_accounts a
    where a.fund_role = 'MAIN' and a.kind = 'STAFF' and a.is_active and a.branch_id = NEW.branch_id
    order by a.created_at
    limit 1;
    if v_main is null then
      return null;
    end if;

    select g.quantity into v_have
    from public.pos_employee_gold_stock g
    where g.account_id = v_main and g.sku_id = NEW.sku_id
    for update;
    if coalesce(v_have, 0) <= 0 then
      return null;
    end if;
    v_n := least(v_need, v_have);

    if v_is_sale then
      select coalesce(
        (select i.invoice_no from public.pos_invoices i where i.sale_id = NEW.reference_id order by i.issued_at desc limit 1),
        (select s.sale_no from public.pos_sales s where s.id = NEW.reference_id)
      ) into v_ref_code;
    end if;

    insert into public.pos_employee_gold_ledger (
      account_id, sku_id, txn_type, direction, quantity, qty_before, qty_after,
      content, reason, reference_type, reference_id, reference_code,
      source_table, source_row_id, actor_email, occurred_at, branch_id
    ) values (
      v_main, NEW.sku_id,
      case when v_is_sale then 'SALE_CUSTODY' else 'STORE_OUT_SYNC' end,
      'OUT', v_n, v_have, v_have - v_n,
      'Trừ theo xuất kho: ' || coalesce(nullif(trim(NEW.reason), ''), NEW.type),
      NEW.type,
      case when v_is_sale then 'sale' else NEW.reference_type end,
      NEW.reference_id,
      coalesce(v_ref_code, NEW.type),
      'pos_inventory_transactions', NEW.id,
      coalesce(nullif(trim(NEW.actor_email), ''), 'system'), now(), NEW.branch_id
    );

    update public.pos_employee_gold_stock
    set quantity = v_have - v_n, updated_at = now()
    where account_id = v_main and sku_id = NEW.sku_id;
  exception when others then
    insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
    values (coalesce(NEW.actor_email, 'system'), 'EMP_GOLD_MAIN_SYNC_FAILED', 'inventory_transaction', NEW.id,
      left(sqlerrm, 500),
      jsonb_build_object('skuId', NEW.sku_id, 'type', NEW.type, 'quantity', NEW.quantity, 'branchId', NEW.branch_id));
  end;
  return null;
end;
$function$;

revoke all on function pos_private.employee_gold_sync_main_on_store_out() from public, anon, authenticated;

drop trigger if exists trg_p26_gold_main_sync_store_out on public.pos_inventory_transactions;
create constraint trigger trg_p26_gold_main_sync_store_out
  after insert on public.pos_inventory_transactions
  deferrable initially deferred
  for each row
  when (NEW.quantity < 0)
  execute function pos_private.employee_gold_sync_main_on_store_out();
-- END - ECO0692_ANHNT - P26 - 28/12/2026
