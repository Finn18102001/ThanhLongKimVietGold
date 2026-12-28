-- P22 bước 10: bật vận hành cơ sở phụ sau hard-test Giai đoạn 2+3+4 trên Cơ sở chính.
-- Seed quỹ tiền cửa hàng cơ sở phụ (Q4 = 0, Q9 tiền tố). Không CREATE TABLE public.
-- §32.1: không tạo/sửa bảng public. Backup function def.

create table if not exists tlkv_backup_20261110._p22t_function_defs (
  fn text primary key,
  def text not null,
  captured_at timestamptz not null default now()
);
alter table tlkv_backup_20261110._p22t_function_defs enable row level security;
revoke all on table tlkv_backup_20261110._p22t_function_defs from public, anon, authenticated;

insert into tlkv_backup_20261110._p22t_function_defs (fn, def)
values ('pos_private.multi_branch_ready()', pg_get_functiondef('pos_private.multi_branch_ready()'::regprocedure))
on conflict (fn) do nothing;

insert into public.pos_cash_accounts (code, name, account_type, balance_dong, is_active, sort_order, branch_id)
select b.doc_prefix || 'CASH-001', 'Tiền mặt', 'CASH', 0, true, 1, b.id
from public.pos_branches b
where b.is_main = false
  and b.is_active
  and not exists (
    select 1 from public.pos_cash_accounts a
    where a.branch_id = b.id and a.account_type = 'CASH'
  );

insert into public.pos_cash_accounts (code, name, account_type, balance_dong, is_active, sort_order, branch_id)
select b.doc_prefix || 'BANK-001', 'Ngân hàng công ty', 'BANK', 0, true, 2, b.id
from public.pos_branches b
where b.is_main = false
  and b.is_active
  and not exists (
    select 1 from public.pos_cash_accounts a
    where a.branch_id = b.id and a.account_type = 'BANK'
  );

create or replace function pos_private.multi_branch_ready()
returns boolean
language sql
immutable
set search_path = ''
as $$ select true $$;

revoke all on function pos_private.multi_branch_ready() from public, anon, authenticated;
