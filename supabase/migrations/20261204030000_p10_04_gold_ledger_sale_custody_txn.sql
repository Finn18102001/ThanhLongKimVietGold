-- P10-04: allow SALE_CUSTODY on pos_employee_gold_ledger (F9 trả vàng).
-- Schema originally listed SALE_OUT; complete_sale / employee_sale_confirm_gold post SALE_CUSTODY.
-- Void reverse also looks up SALE_CUSTODY. Without this, confirm gold fails after stock path.

alter table public.pos_employee_gold_ledger
  drop constraint if exists pos_employee_gold_ledger_txn_type_check;

alter table public.pos_employee_gold_ledger
  add constraint pos_employee_gold_ledger_txn_type_check
  check (txn_type = any (array[
    'ADMIN_CAPITAL_IN'::text,
    'ADMIN_CAPITAL_OUT'::text,
    'ADMIN_ALLOCATE'::text,
    'TRANSFER'::text,
    'SALE_OUT'::text,
    'SALE_CUSTODY'::text,
    'BUY_IN'::text,
    'VOID_REVERSAL'::text
  ]));

comment on constraint pos_employee_gold_ledger_txn_type_check on public.pos_employee_gold_ledger is
  'P10: SALE_CUSTODY = QV F9 trả vàng / complete_sale custody OUT; SALE_OUT kept for legacy.';
