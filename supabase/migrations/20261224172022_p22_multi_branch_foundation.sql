-- P22 Giai đoạn 1 — Đa cơ sở: nền tảng (expand only, không đổi hành vi).
-- Sổ: docs/pos-big-update/P22-00-MULTI-BRANCH.md §4
-- Backup: tlkv_backup_20261110.<bảng>__p22 (38 bảng) + pos_staff_constraints__p22

-- 1) Bảng cơ sở
create table if not exists public.pos_branches (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  doc_prefix text null,
  is_main boolean not null default false,
  is_active boolean not null default true,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pos_branches_code_chk check (code = upper(btrim(code)) and code <> ''),
  constraint pos_branches_main_prefix_chk check (not is_main or doc_prefix is null),
  constraint pos_branches_sub_prefix_chk check (is_main or (doc_prefix is not null and btrim(doc_prefix) <> ''))
);

create unique index if not exists pos_branches_one_main_idx
  on public.pos_branches (is_main) where is_main;

create unique index if not exists pos_branches_doc_prefix_idx
  on public.pos_branches (doc_prefix) where doc_prefix is not null;

insert into public.pos_branches (id, code, name, doc_prefix, is_main, is_active, sort_order)
values ('00000000-0000-0000-0000-000000000001', 'MAIN', 'Cơ sở chính', null, true, true, 0)
on conflict (id) do nothing;

-- §32.1: GRANT tường minh. Ghi chỉ qua RPC SECURITY DEFINER (giai đoạn 3) → authenticated chỉ SELECT.
revoke all on public.pos_branches from anon;
grant select on public.pos_branches to authenticated;
grant select, insert, update, delete on public.pos_branches to service_role;
alter table public.pos_branches enable row level security;

drop policy if exists pos_branches_select_authenticated on public.pos_branches;
create policy pos_branches_select_authenticated
  on public.pos_branches for select to authenticated using (true);

-- 2) Role Quản lý cơ sở
alter table public.pos_staff drop constraint if exists pos_staff_role_check;
alter table public.pos_staff
  add constraint pos_staff_role_check
  check (role = any (array['ADMIN'::text, 'STAFF'::text, 'ADMIN_VIEWER'::text, 'BRANCH_MANAGER'::text]));

-- 3) branch_id trên bảng gốc nghiệp vụ. Default hằng số = Cơ sở chính (fast default, không rewrite).
do $$
declare
  t text;
  tbls text[] := array[
    'pos_staff','pos_sales','pos_invoices','pos_buys','pos_purchase_receipts','pos_held_orders',
    'pos_exchange_groups','pos_returns','pos_inventory_stock','pos_inventory_transactions',
    'pos_inventory_units','pos_label_pieces','pos_label_drafts','pos_label_print_log',
    'pos_label_draft_print_log','pos_stock_counts','pos_stock_count_label_audits',
    'pos_stock_adjustments','pos_processing_orders','pos_cash_accounts','pos_cash_ledger',
    'pos_employee_cash_accounts','pos_employee_cash_ledger','pos_employee_cash_requests',
    'pos_employee_cash_transfers','pos_employee_fund_adj_requests','pos_employee_gold_accounts',
    'pos_employee_gold_ledger','pos_employee_gold_stock','pos_employee_gold_transfers',
    'pos_employee_gold_counts','pos_payables','pos_receivables','pos_suppliers',
    'pos_supplier_debt_ledger','pos_vouchers','pos_work_shifts','pos_audit_log'
  ];
begin
  foreach t in array tbls loop
    execute format(
      'alter table public.%I add column if not exists branch_id uuid not null '
      'default ''00000000-0000-0000-0000-000000000001''::uuid',
      t
    );
    execute format(
      'alter table public.%I drop constraint if exists %I',
      t, t || '_branch_id_fkey'
    );
    execute format(
      'alter table public.%I add constraint %I foreign key (branch_id) '
      'references public.pos_branches(id) on delete restrict',
      t, t || '_branch_id_fkey'
    );
    execute format(
      'create index if not exists %I on public.%I (branch_id)',
      t || '_branch_id_idx', t
    );
  end loop;
end $$;

-- 4) Hàm xác định cơ sở (chỉ dùng trong RPC SECURITY DEFINER; schema pos_private không expose).
create or replace function pos_private.main_branch_id()
returns uuid
language sql
immutable
as $$
  select '00000000-0000-0000-0000-000000000001'::uuid
$$;

create or replace function pos_private.staff_branch_id(p_auth_user_id uuid)
returns uuid
language sql
stable
security definer
set search_path to 'public'
as $$
  select s.branch_id
  from public.pos_staff s
  where s.auth_user_id = p_auth_user_id
    and s.is_active
  limit 1
$$;

-- Null khi tài khoản không có hồ sơ nhân viên đang hoạt động: caller phải chặn, không tự rơi về Cơ sở chính.
create or replace function pos_private.current_branch_id()
returns uuid
language sql
stable
security definer
set search_path to 'public'
as $$
  select pos_private.staff_branch_id(auth.uid())
$$;

create or replace function pos_private.is_cross_branch_role(p_role text)
returns boolean
language sql
immutable
as $$
  select coalesce(p_role in ('ADMIN', 'ADMIN_VIEWER'), false)
$$;

revoke all on function pos_private.main_branch_id() from public;
revoke all on function pos_private.staff_branch_id(uuid) from public;
revoke all on function pos_private.current_branch_id() from public;
revoke all on function pos_private.is_cross_branch_role(text) from public;
