-- P22 Giai đoạn 2 — Lô 3g: danh sách chứng từ / dashboard / báo cáo / dòng tiền theo cơ sở.
-- Sổ: docs/pos-big-update/P22-00-MULTI-BRANCH.md §9.3 bước 5; Q24, MB-3, MB-23.
-- Mặc định lọc cơ sở đang làm việc. «Tất cả cơ sở» để Giai đoạn 4.
-- Phiếu 02 dùng chung — không lọc pos_list_form02 / pos_export_form02.
-- Không đổi chữ ký RPC public. Không bật multi_branch_ready().
-- Không tạo bảng mới → không cần GRANT Data API (§32.1).
-- Backup: tlkv_backup_20261110._p22k_function_defs.
-- Đọc trực tiếp pos_invoices trên app (lọc giao vàng) → lô 5 (RLS).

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
      raise exception 'P22 lô 3g: % có % dòng ngoài Cơ sở chính — dừng', r.table_name, v_cnt;
    end if;
  end loop;

  if pos_private.multi_branch_ready() then
    raise exception 'P22 lô 3g: multi_branch_ready() đã bật — dừng';
  end if;
end $$;

create table if not exists tlkv_backup_20261110._p22k_function_defs (
  fn text primary key,
  def text not null,
  captured_at timestamptz not null default now()
);
alter table tlkv_backup_20261110._p22k_function_defs enable row level security;
revoke all on table tlkv_backup_20261110._p22k_function_defs from public, anon, authenticated;

insert into tlkv_backup_20261110._p22k_function_defs (fn, def)
select x.fn, pg_get_functiondef(x.fn::regprocedure)
from (values
  ('pos_private.get_dashboard()'),
  ('public.pos_get_reporting(date,date,text)'),
  ('public.pos_report_staff_sales(date,date)'),
  ('public.pos_list_documents(text,text,date,date,text,integer,integer,text,text)'),
  ('public.pos_export_documents(text,text,date,date,text,integer,text,text,integer,text,text,text)'),
  ('public.pos_export_transactions(date,date)'),
  ('public.pos_cashflow_list(date,date,uuid,text,text,text,integer,integer)'),
  ('public.pos_cashflow_period_summary(date,date)'),
  ('public.pos_cash_fund_report(uuid,date,date,integer,integer)')
) as x(fn)
on conflict (fn) do nothing;

do $do$
declare
  r record;
  v_def text;
  v_new text;
  v_fn text := '';
  v_cnt int;
  v_pat text;
  v_br text := '(select pos_private.require_current_branch_id())';
begin
  for r in
    select * from (values
      ($r$pos_private.get_dashboard()$r$,
       $r$and (timezone('Asia/Ho_Chi_Minh', s.completed_at))::date = v_today;$r$,
       $r$and (timezone('Asia/Ho_Chi_Minh', s.completed_at))::date = v_today
    and s.branch_id = (select pos_private.require_current_branch_id());$r$, 2),
      ($r$pos_private.get_dashboard()$r$,
       $r$and (timezone('Asia/Ho_Chi_Minh', s.completed_at))::date = v_yesterday;$r$,
       $r$and (timezone('Asia/Ho_Chi_Minh', s.completed_at))::date = v_yesterday
    and s.branch_id = (select pos_private.require_current_branch_id());$r$, 2),
      ($r$public.pos_get_reporting(date,date,text)$r$,
       $r$and (timezone('Asia/Ho_Chi_Minh', s.completed_at))::date between p_from and p_to$r$,
       $r$and (timezone('Asia/Ho_Chi_Minh', s.completed_at))::date between p_from and p_to
    and s.branch_id = (select pos_private.require_current_branch_id())$r$, 3),
      ($r$public.pos_get_reporting(date,date,text)$r$,
       $r$from public.pos_returns r
  where r.status = 'COMPLETED'$r$,
       $r$from public.pos_returns r
  where r.branch_id = (select pos_private.require_current_branch_id())
    and r.status = 'COMPLETED'$r$, 1),
      ($r$public.pos_report_staff_sales(date,date)$r$,
       $r$from public.pos_sales s
      where s.status = 'COMPLETED'$r$,
       $r$from public.pos_sales s
      where s.branch_id = (select pos_private.require_current_branch_id())
        and s.status = 'COMPLETED'$r$, 1),
      ($r$public.pos_list_documents(text,text,date,date,text,integer,integer,text,text)$r$,
       $r$from public.pos_invoices i
    join public.pos_sales s on s.id = i.sale_id
    join public.pos_customers c on c.id = i.customer_id
    where ($r$,
       $r$from public.pos_invoices i
    join public.pos_sales s on s.id = i.sale_id
    join public.pos_customers c on c.id = i.customer_id
    where i.branch_id = (select pos_private.require_current_branch_id())
      and ($r$, 1),
      ($r$public.pos_list_documents(text,text,date,date,text,integer,integer,text,text)$r$,
       $r$from public.pos_buys b
    join public.pos_customers c on c.id = b.customer_id
    where ($r$,
       $r$from public.pos_buys b
    join public.pos_customers c on c.id = b.customer_id
    where b.branch_id = (select pos_private.require_current_branch_id())
      and ($r$, 1),
      ($r$public.pos_list_documents(text,text,date,date,text,integer,integer,text,text)$r$,
       $r$from public.pos_purchase_receipts r
    where ($r$,
       $r$from public.pos_purchase_receipts r
    where r.branch_id = (select pos_private.require_current_branch_id())
      and ($r$, 1),
      ($r$public.pos_export_documents(text,text,date,date,text,integer,text,text,integer,text,text,text)$r$,
       $r$from public.pos_invoices i
    join public.pos_sales s on s.id = i.sale_id
    join public.pos_customers c on c.id = i.customer_id
    where ($r$,
       $r$from public.pos_invoices i
    join public.pos_sales s on s.id = i.sale_id
    join public.pos_customers c on c.id = i.customer_id
    where i.branch_id = (select pos_private.require_current_branch_id())
      and ($r$, 1),
      ($r$public.pos_export_documents(text,text,date,date,text,integer,text,text,integer,text,text,text)$r$,
       $r$from public.pos_buys b
    join public.pos_customers c on c.id = b.customer_id
    where ($r$,
       $r$from public.pos_buys b
    join public.pos_customers c on c.id = b.customer_id
    where b.branch_id = (select pos_private.require_current_branch_id())
      and ($r$, 1),
      ($r$public.pos_export_documents(text,text,date,date,text,integer,text,text,integer,text,text,text)$r$,
       $r$from public.pos_purchase_receipts r
    where ($r$,
       $r$from public.pos_purchase_receipts r
    where r.branch_id = (select pos_private.require_current_branch_id())
      and ($r$, 1),
      ($r$public.pos_export_transactions(date,date)$r$,
       $r$from public.pos_sales s
      where s.status in ('COMPLETED', 'VOIDED')$r$,
       $r$from public.pos_sales s
      where s.branch_id = (select pos_private.require_current_branch_id())
        and s.status in ('COMPLETED', 'VOIDED')$r$, 1),
      ($r$public.pos_export_transactions(date,date)$r$,
       $r$from public.pos_buys b
      where b.status in ('COMPLETED', 'VOIDED')$r$,
       $r$from public.pos_buys b
      where b.branch_id = (select pos_private.require_current_branch_id())
        and b.status in ('COMPLETED', 'VOIDED')$r$, 1),
      ($r$public.pos_export_transactions(date,date)$r$,
       $r$join public.pos_purchase_receipts r on r.id = pi.receipt_id
          where pi.sku_id = si.sku_id$r$,
       $r$join public.pos_purchase_receipts r on r.id = pi.receipt_id
          where r.branch_id = (select pos_private.require_current_branch_id())
            and pi.sku_id = si.sku_id$r$, 1),
      ($r$public.pos_cashflow_list(date,date,uuid,text,text,text,integer,integer)$r$,
       $r$where l.occurred_at >= v_from_ts$r$,
       $r$where l.branch_id = (select pos_private.require_current_branch_id())
    and l.occurred_at >= v_from_ts$r$, 2),
      ($r$public.pos_cashflow_period_summary(date,date)$r$,
       $r$where a.account_type in ('CASH', 'BANK')$r$,
       $r$where a.branch_id = (select pos_private.require_current_branch_id())
      and a.account_type in ('CASH', 'BANK')$r$, 1),
      ($r$public.pos_cash_fund_report(uuid,date,date,integer,integer)$r$,
       $r$where l.account_id in (v_cash.id, v_bank.id)$r$,
       $r$where l.branch_id = (select pos_private.require_current_branch_id())
    and l.account_id in (v_cash.id, v_bank.id)$r$, 3),
      ($r$public.pos_cash_fund_report(uuid,date,date,integer,integer)$r$,
       $r$on l.account_id in (v_cash.id, v_bank.id)$r$,
       $r$on l.branch_id = (select pos_private.require_current_branch_id())
     and l.account_id in (v_cash.id, v_bank.id)$r$, 1)
    ) as t(fn, old_text, new_text, expected)
    order by fn
  loop
    if r.fn <> v_fn then
      if v_fn <> '' then
        execute v_new;
      end if;
      v_fn := r.fn;
      v_def := pg_get_functiondef(r.fn::regprocedure);
      v_new := v_def;
    end if;

    v_pat := regexp_replace(regexp_replace(r.old_text, '([.^$*+?()\[\]{}|\\])', '\\\1', 'g'), '\s+', '\\s+', 'g');
    v_cnt := regexp_count(v_new, v_pat);
    if v_cnt <> r.expected then
      raise exception 'P22 lô 3g: % — đoạn cần sửa khớp % lần (cần %): %', r.fn, v_cnt, r.expected, left(r.old_text, 80);
    end if;
    v_new := regexp_replace(v_new, v_pat, replace(r.new_text, '\', '\\'), 'g');
  end loop;

  if v_fn <> '' then
    execute v_new;
  end if;
end $do$;

do $$
declare
  v_left text;
begin
  select string_agg(fn, ', ') into v_left
  from tlkv_backup_20261110._p22k_function_defs
  where pg_get_functiondef(fn::regprocedure) !~ 'require_current_branch_id';
  if v_left is not null then
    raise exception 'P22 lô 3g: hậu kiểm thiếu lọc cơ sở: %', v_left;
  end if;
end $$;
