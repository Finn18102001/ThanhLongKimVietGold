-- P22 Giai đoạn 2 — Lô 5: RLS đọc theo cơ sở.
-- Sổ: docs/pos-big-update/P22-00-MULTI-BRANCH.md §9 lô 5; MB-3, MB-4, MB-17.
-- STAFF chỉ thấy dòng cơ sở mình. ADMIN / ADMIN_VIEWER đọc mọi cơ sở.
-- Lịch sử khách dùng chung: RPC SECURITY DEFINER, không lọc cơ sở.
-- Không bật multi_branch_ready(). Không tạo giao dịch Cơ sở 2.
-- Không CREATE TABLE public → không cần GRANT Data API mới (§32.1 đã đọc).
-- Backup policy: tlkv_backup_20261110._p22m_policies.

do $$
declare
  r record;
  v_cnt bigint;
begin
  for r in
    select c.table_name
    from information_schema.columns c
    join information_schema.tables t
      on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.column_name = 'branch_id' and c.table_name <> 'pos_staff'
  loop
    execute format('select count(*) from public.%I where branch_id <> pos_private.main_branch_id()', r.table_name)
      into v_cnt;
    if v_cnt <> 0 then
      raise exception 'P22 lô 5: % có % dòng ngoài Cơ sở chính — dừng', r.table_name, v_cnt;
    end if;
  end loop;

  if pos_private.multi_branch_ready() then
    raise exception 'P22 lô 5: multi_branch_ready() đã bật — dừng';
  end if;
end $$;

create table if not exists tlkv_backup_20261110._p22m_policies as
select schemaname, tablename, policyname, permissive, roles, cmd, qual, with_check
from pg_policies
where schemaname = 'public';
alter table tlkv_backup_20261110._p22m_policies enable row level security;
revoke all on table tlkv_backup_20261110._p22m_policies from public, anon, authenticated;

create or replace function public.tlkv_current_branch_id()
returns uuid
language sql
stable
security definer
set search_path = ''
set row_security = off
as $$
  select pos_private.current_branch_id();
$$;

create or replace function public.tlkv_branch_visible(p_branch_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
set row_security = off
as $$
  select p_branch_id is not null
    and public.tlkv_has_pos_access()
    and (
      pos_private.is_cross_branch_role(coalesce(public.tlkv_staff_role(), ''))
      or p_branch_id = pos_private.current_branch_id()
    );
$$;

revoke all on function public.tlkv_current_branch_id() from public, anon;
revoke all on function public.tlkv_branch_visible(uuid) from public, anon;
grant execute on function public.tlkv_current_branch_id() to authenticated, service_role;
grant execute on function public.tlkv_branch_visible(uuid) to authenticated, service_role;

do $$
declare
  r record;
  v_parents text[] := array[
    'pos_audit_log','pos_buys','pos_cash_accounts','pos_cash_ledger',
    'pos_employee_cash_accounts','pos_employee_cash_ledger','pos_employee_cash_requests','pos_employee_cash_transfers',
    'pos_employee_gold_accounts','pos_employee_gold_counts','pos_employee_gold_ledger','pos_employee_gold_stock','pos_employee_gold_transfers',
    'pos_exchange_groups','pos_inventory_stock','pos_inventory_transactions','pos_inventory_units',
    'pos_invoices','pos_label_draft_print_log','pos_label_drafts','pos_label_pieces','pos_label_print_log',
    'pos_payables','pos_purchase_receipts','pos_receivables','pos_returns','pos_sales','pos_staff',
    'pos_stock_adjustments','pos_stock_counts','pos_supplier_debt_ledger','pos_suppliers','pos_vouchers'
  ];
begin
  for r in
    select policyname, tablename, cmd, qual, with_check
    from pg_policies
    where schemaname = 'public' and tablename = any(v_parents)
  loop
    if r.qual like '%tlkv_branch_visible%' or coalesce(r.with_check, '') like '%tlkv_current_branch_id%' then
      raise exception 'P22 lô 5: policy % trên % đã lọc cơ sở — dừng', r.policyname, r.tablename;
    end if;

    if r.cmd = 'SELECT' then
      execute format(
        'alter policy %I on public.%I using ((%s) and public.tlkv_branch_visible(branch_id))',
        r.policyname, r.tablename, r.qual
      );
    elsif r.cmd = 'ALL' then
      execute format('drop policy %I on public.%I', r.policyname, r.tablename);
      execute format(
        'create policy %I on public.%I for select to authenticated using ((%s) and public.tlkv_branch_visible(branch_id))',
        r.policyname || '_select', r.tablename, r.qual
      );
      execute format(
        'create policy %I on public.%I for insert to authenticated with check ((%s) and branch_id = public.tlkv_current_branch_id())',
        r.policyname || '_insert', r.tablename, coalesce(r.with_check, 'true')
      );
      execute format(
        'create policy %I on public.%I for update to authenticated using ((%s) and branch_id = public.tlkv_current_branch_id()) with check ((%s) and branch_id = public.tlkv_current_branch_id())',
        r.policyname || '_update', r.tablename, r.qual, coalesce(r.with_check, r.qual)
      );
      execute format(
        'create policy %I on public.%I for delete to authenticated using ((%s) and branch_id = public.tlkv_current_branch_id())',
        r.policyname || '_delete', r.tablename, r.qual
      );
    end if;
  end loop;
end $$;

do $$
declare
  r record;
begin
  for r in
    select * from (values
      ('pos_sale_items', 'pos_sale_items_pos_select', 'sale_id', 'pos_sales'),
      ('pos_sale_payments', 'pos_sale_payments_select_authenticated', 'sale_id', 'pos_sales'),
      ('pos_sale_charges', 'pos_sale_charges_select', 'sale_id', 'pos_sales'),
      ('pos_sale_voucher_snapshots', 'pos_sale_voucher_snapshots_read_authenticated', 'sale_id', 'pos_sales'),
      ('pos_buy_items', 'pos_buy_items_pos_select', 'buy_id', 'pos_buys'),
      ('pos_buy_payments', 'pos_buy_payments_pos_select', 'buy_id', 'pos_buys'),
      ('pos_buy_charges', 'pos_buy_charges_select', 'buy_id', 'pos_buys'),
      ('pos_buy_attachments', 'pos_buy_attachments_admin_select', 'buy_id', 'pos_buys'),
      ('pos_purchase_items', 'pos_purchase_items_pos_select', 'receipt_id', 'pos_purchase_receipts'),
      ('pos_purchase_payments', 'pos_purchase_payments_admin_select', 'receipt_id', 'pos_purchase_receipts'),
      ('pos_return_items', 'pos_return_items_admin_select', 'return_id', 'pos_returns'),
      ('pos_stock_count_items', 'pos_stock_count_items_admin_select', 'count_id', 'pos_stock_counts'),
      ('pos_employee_gold_count_lines', 'pos_employee_gold_count_lines_select', 'count_id', 'pos_employee_gold_counts')
    ) as t(child, policy, fk, parent)
  loop
    execute format(
      'alter policy %I on public.%I using ((%s) and exists (select 1 from public.%I p where p.id = %I.%I and public.tlkv_branch_visible(p.branch_id)))',
      r.policy,
      r.child,
      (select qual from pg_policies where schemaname = 'public' and tablename = r.child and policyname = r.policy),
      r.parent,
      r.child,
      r.fk
    );
  end loop;
end $$;

alter policy pos_price_exceptions_pos_select on public.pos_price_exceptions
using (
  true
  and (
    (transaction_type = 'SALE' and exists (
      select 1 from public.pos_sales s
      where s.id = pos_price_exceptions.transaction_id
        and public.tlkv_branch_visible(s.branch_id)
    ))
    or (transaction_type = 'BUY' and exists (
      select 1 from public.pos_buys b
      where b.id = pos_price_exceptions.transaction_id
        and public.tlkv_branch_visible(b.branch_id)
    ))
  )
);

create or replace function public.pos_list_customer_activity(p_customer_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
set row_security = off
as $$
declare
  v_sales jsonb;
  v_buys jsonb;
begin
  if not public.tlkv_has_pos_access() then
    raise exception 'Không có quyền POS' using errcode = '42501';
  end if;
  if p_customer_id is null then
    raise exception 'Thiếu mã khách hàng' using errcode = 'P0001';
  end if;

  select coalesce(jsonb_agg(row_json order by issued_at desc), '[]'::jsonb)
    into v_sales
  from (
    select i.issued_at,
      jsonb_build_object(
        'id', i.id,
        'invoice_no', i.invoice_no,
        'issued_at', i.issued_at,
        'total_dong', i.total_dong,
        'branch_id', i.branch_id,
        'branch_name', br.name,
        'pos_sales', jsonb_build_object(
          'id', s.id,
          'sale_no', s.sale_no,
          'paid_dong', s.paid_dong,
          'remaining_dong', s.remaining_dong,
          'payment_status', s.payment_status,
          'status', s.status,
          'payment_method', s.payment_method,
          'transaction_type', s.transaction_type,
          'fulfillment_status', s.fulfillment_status,
          'customer_id', s.customer_id,
          'pos_sale_items', coalesce((
            select jsonb_agg(jsonb_build_object(
              'product_name_snapshot', si.product_name_snapshot,
              'unit_price_dong', si.unit_price_dong,
              'total_price_dong', si.total_price_dong,
              'quantity', si.quantity,
              'sku_id', si.sku_id,
              'price_row_id', si.price_row_id,
              'pos_skus', case when sk.id is null then null else jsonb_build_object(
                'name', sk.name,
                'brands', case when b.id is null then null else jsonb_build_object('name', b.name) end
              ) end
            ))
            from public.pos_sale_items si
            left join public.pos_skus sk on sk.id = si.sku_id
            left join public.brands b on b.id = sk.brand_id
            where si.sale_id = s.id
          ), '[]'::jsonb)
        )
      ) as row_json
    from public.pos_invoices i
    join public.pos_sales s on s.id = i.sale_id
    left join public.pos_branches br on br.id = i.branch_id
    where i.customer_id = p_customer_id
      and s.status = 'COMPLETED'
    order by i.issued_at desc
    limit 5000
  ) q;

  select coalesce(jsonb_agg(row_json order by completed_at desc), '[]'::jsonb)
    into v_buys
  from (
    select coalesce(bu.completed_at, bu.created_at) as completed_at,
      jsonb_build_object(
        'id', bu.id,
        'buy_no', bu.buy_no,
        'completed_at', bu.completed_at,
        'created_at', bu.created_at,
        'total_dong', bu.total_dong,
        'paid_dong', bu.paid_dong,
        'remaining_dong', bu.remaining_dong,
        'payment_status', bu.payment_status,
        'status', bu.status,
        'payment_method', bu.payment_method,
        'branch_id', bu.branch_id,
        'branch_name', br.name,
        'pos_buy_items', coalesce((
          select jsonb_agg(jsonb_build_object(
            'product_name_snapshot', bi.product_name_snapshot,
            'brand_name', bi.brand_name,
            'unit_price_dong', bi.unit_price_dong,
            'total_price_dong', bi.total_price_dong,
            'quantity', bi.quantity,
            'sku_id', bi.sku_id,
            'price_row_id', bi.price_row_id,
            'gold_age', bi.gold_age,
            'pos_skus', case when sk.id is null then null else jsonb_build_object(
              'name', sk.name,
              'brands', case when bd.id is null then null else jsonb_build_object('name', bd.name) end
            ) end
          ))
          from public.pos_buy_items bi
          left join public.pos_skus sk on sk.id = bi.sku_id
          left join public.brands bd on bd.id = sk.brand_id
          where bi.buy_id = bu.id
        ), '[]'::jsonb)
      ) as row_json
    from public.pos_buys bu
    left join public.pos_branches br on br.id = bu.branch_id
    where bu.customer_id = p_customer_id
      and bu.status = 'COMPLETED'
    order by coalesce(bu.completed_at, bu.created_at) desc
    limit 5000
  ) q;

  return jsonb_build_object('sales', v_sales, 'buys', v_buys);
end;
$$;

revoke all on function public.pos_list_customer_activity(uuid) from public, anon;
grant execute on function public.pos_list_customer_activity(uuid) to authenticated, service_role;

do $$
declare
  v_missing text;
begin
  select string_agg(tablename || '.' || policyname, ', ')
    into v_missing
  from pg_policies
  where schemaname = 'public'
    and tablename in (
      'pos_invoices','pos_sales','pos_buys','pos_inventory_stock','pos_vouchers','pos_label_pieces'
    )
    and cmd = 'SELECT'
    and qual not like '%tlkv_branch_visible%';
  if v_missing is not null then
    raise exception 'P22 lô 5: policy SELECT chưa lọc cơ sở: %', v_missing;
  end if;
end $$;
