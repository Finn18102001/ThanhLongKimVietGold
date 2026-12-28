-- P22 Giai đoạn 2 — Lô 3c: mua vào / nhập NCC / nhà cung cấp theo cơ sở.
-- Sổ: docs/pos-big-update/P22-00-MULTI-BRANCH.md §9 lô 3 nhóm 2; Q4, MB-3, MB-16.
-- Không đổi chữ ký RPC public. Không bật multi_branch_ready().
-- Không tạo bảng mới → không cần GRANT Data API (§32.1). Đổi unique tên NCC sang (cơ sở, tên).
-- Backup: tlkv_backup_20261110._p22g_function_defs.
-- Rollback: execute lại def từ _p22g_function_defs; trả unique tên NCC về toàn hệ thống.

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
      raise exception 'P22 lô 3c: % có % dòng ngoài Cơ sở chính — dừng', r.table_name, v_cnt;
    end if;
  end loop;

  select count(*) into v_cnt
  from public.pos_staff
  where branch_id <> pos_private.main_branch_id() and is_active;
  if v_cnt <> 0 then
    raise exception 'P22 lô 3c: % nhân viên cơ sở phụ đang hoạt động — dừng', v_cnt;
  end if;

  if pos_private.multi_branch_ready() then
    raise exception 'P22 lô 3c: multi_branch_ready() đã bật — dừng';
  end if;
end $$;

create table if not exists tlkv_backup_20261110._p22g_function_defs (
  fn text primary key,
  def text not null,
  captured_at timestamptz not null default now()
);
alter table tlkv_backup_20261110._p22g_function_defs enable row level security;
revoke all on table tlkv_backup_20261110._p22g_function_defs from public, anon, authenticated;

insert into tlkv_backup_20261110._p22g_function_defs (fn, def)
select x.fn, pg_get_functiondef(x.fn::regprocedure)
from (values
  ('pos_private.cancel_buy_awaiting_payment(uuid,text,text)'),
  ('pos_private.collect_buy_payment(uuid,bigint,text,text,text,date,text,text)'),
  ('pos_private.ensure_supplier(text)'),
  ('pos_private.supplier_debt_balance(uuid,text)'),
  ('pos_private.void_purchase_receipt(uuid,text,text)'),
  ('public.pos_attach_buy_file(uuid,text,text,text,bigint,text,text)'),
  ('public.pos_buy_skip_melt(uuid,text)'),
  ('public.pos_collect_purchase_payment(uuid,bigint,text,text,text)'),
  ('public.pos_complete_buy_melt(uuid,text)'),
  ('public.pos_confirm_buy_invoice(uuid,text)'),
  ('public.pos_confirm_buy_melt(uuid,boolean,text,text,bigint,date)'),
  ('public.pos_get_buy(uuid)'),
  ('public.pos_get_purchase_receipt(uuid)'),
  ('public.pos_issue_melt_commitment(uuid,text)'),
  ('public.pos_list_buys(integer,integer,text,text)'),
  ('public.pos_list_buys_awaiting_fund(integer,integer)'),
  ('public.pos_list_suppliers()'),
  ('public.pos_receive_ordered_purchase(uuid,text)'),
  ('public.pos_set_buy_melt_weights(uuid,jsonb,text)'),
  ('public.pos_set_buy_stone(uuid,jsonb,text)'),
  ('public.pos_set_market_gold_class(uuid,jsonb)'),
  ('public.pos_start_buy_melting(uuid,text)')
) as x(fn)
on conflict (fn) do nothing;

-- Tên NCC chỉ cần duy nhất trong một cơ sở (Q4: cơ sở phụ bắt đầu với NCC = 0).
drop index if exists public.pos_suppliers_name_uidx;
create unique index pos_suppliers_name_uidx
  on public.pos_suppliers (branch_id, lower(trim(both from name)));

create or replace function pos_private.ensure_supplier(p_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_name text := trim(p_name);
  v_branch uuid;
begin
  if length(v_name) = 0 then
    raise exception 'Tên nguồn hàng không được trống' using errcode = '22023';
  end if;
  v_branch := pos_private.require_current_branch_id();
  select id into v_id
  from public.pos_suppliers
  where branch_id = v_branch
    and lower(trim(name)) = lower(v_name)
  limit 1;
  if v_id is not null then
    return v_id;
  end if;
  insert into public.pos_suppliers (name)
  values (v_name)
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function pos_private.supplier_debt_balance(p_supplier_id uuid, p_supplier_name text)
returns bigint
language plpgsql
security definer
set search_path = public
as $$
declare
  v_bal bigint;
begin
  if p_supplier_id is not null then
    select coalesce(sum(amount_change_dong), 0) into v_bal
    from public.pos_supplier_debt_ledger
    where supplier_id = p_supplier_id;
  else
    select coalesce(sum(amount_change_dong), 0) into v_bal
    from public.pos_supplier_debt_ledger
    where supplier_id is null
      and branch_id = pos_private.require_current_branch_id()
      and lower(trim(supplier_name)) = lower(trim(p_supplier_name));
  end if;
  return coalesce(v_bal, 0);
end;
$$;

do $do$
declare
  r record;
  v_def text;
  v_new text;
  v_fn text := '';
  v_cnt int;
  v_pat text;
begin
  for r in
    select * from (values
      ($r$pos_private.cancel_buy_awaiting_payment(uuid,text,text)$r$,
       $r$select * into v_buy
  from public.pos_buys
  where id = p_buy_id
  for update;$r$,
       $r$select * into v_buy
  from public.pos_buys
  where id = p_buy_id
  for update;
  perform pos_private.assert_doc_branch(v_buy.branch_id);$r$, 1),
      ($r$pos_private.collect_buy_payment(uuid,bigint,text,text,text,date,text,text)$r$,
       $r$select * into v_buy from public.pos_buys where id = p_buy_id for update;$r$,
       $r$select * into v_buy from public.pos_buys where id = p_buy_id for update;
  perform pos_private.assert_doc_branch(v_buy.branch_id);$r$, 1),
      ($r$pos_private.void_purchase_receipt(uuid,text,text)$r$,
       $r$select * into v_r
    from public.pos_purchase_receipts
    where id = p_receipt_id
    for update;$r$,
       $r$select * into v_r
    from public.pos_purchase_receipts
    where id = p_receipt_id
    for update;
    perform pos_private.assert_doc_branch(v_r.branch_id);$r$, 1),
      ($r$public.pos_attach_buy_file(uuid,text,text,text,bigint,text,text)$r$,
       $r$select * into v_buy from public.pos_buys where id = p_buy_id for update;$r$,
       $r$select * into v_buy from public.pos_buys where id = p_buy_id for update;
  perform pos_private.assert_doc_branch(v_buy.branch_id);$r$, 1),
      ($r$public.pos_buy_skip_melt(uuid,text)$r$,
       $r$select * into v_buy from public.pos_buys where id = p_buy_id for update;$r$,
       $r$select * into v_buy from public.pos_buys where id = p_buy_id for update;
  perform pos_private.assert_doc_branch(v_buy.branch_id);$r$, 1),
      ($r$public.pos_complete_buy_melt(uuid,text)$r$,
       $r$select * into v_buy from public.pos_buys where id = p_buy_id for update;$r$,
       $r$select * into v_buy from public.pos_buys where id = p_buy_id for update;
  perform pos_private.assert_doc_branch(v_buy.branch_id);$r$, 1),
      ($r$public.pos_confirm_buy_invoice(uuid,text)$r$,
       $r$select * into v_buy from public.pos_buys where id = p_buy_id for update;$r$,
       $r$select * into v_buy from public.pos_buys where id = p_buy_id for update;
  perform pos_private.assert_doc_branch(v_buy.branch_id);$r$, 1),
      ($r$public.pos_confirm_buy_melt(uuid,boolean,text,text,bigint,date)$r$,
       $r$select * into v_buy from public.pos_buys where id = p_buy_id for update;$r$,
       $r$select * into v_buy from public.pos_buys where id = p_buy_id for update;
  perform pos_private.assert_doc_branch(v_buy.branch_id);$r$, 1),
      ($r$public.pos_issue_melt_commitment(uuid,text)$r$,
       $r$select * into v_buy from public.pos_buys where id = p_buy_id for update;$r$,
       $r$select * into v_buy from public.pos_buys where id = p_buy_id for update;
  perform pos_private.assert_doc_branch(v_buy.branch_id);$r$, 1),
      ($r$public.pos_set_buy_melt_weights(uuid,jsonb,text)$r$,
       $r$select * into v_buy from public.pos_buys where id = p_buy_id for update;$r$,
       $r$select * into v_buy from public.pos_buys where id = p_buy_id for update;
  perform pos_private.assert_doc_branch(v_buy.branch_id);$r$, 1),
      ($r$public.pos_set_buy_stone(uuid,jsonb,text)$r$,
       $r$select * into v_buy from public.pos_buys where id = p_buy_id for update;$r$,
       $r$select * into v_buy from public.pos_buys where id = p_buy_id for update;
  perform pos_private.assert_doc_branch(v_buy.branch_id);$r$, 1),
      ($r$public.pos_start_buy_melting(uuid,text)$r$,
       $r$select * into v_buy from public.pos_buys where id = p_buy_id for update;$r$,
       $r$select * into v_buy from public.pos_buys where id = p_buy_id for update;
  perform pos_private.assert_doc_branch(v_buy.branch_id);$r$, 1),
      ($r$public.pos_collect_purchase_payment(uuid,bigint,text,text,text)$r$,
       $r$select * into v_r from public.pos_purchase_receipts where id = p_receipt_id for update;$r$,
       $r$select * into v_r from public.pos_purchase_receipts where id = p_receipt_id for update;
    perform pos_private.assert_doc_branch(v_r.branch_id);$r$, 1),
      ($r$public.pos_receive_ordered_purchase(uuid,text)$r$,
       $r$select * into v_r from public.pos_purchase_receipts where id = p_receipt_id for update;$r$,
       $r$select * into v_r from public.pos_purchase_receipts where id = p_receipt_id for update;
    perform pos_private.assert_doc_branch(v_r.branch_id);$r$, 1),
      ($r$public.pos_get_buy(uuid)$r$,
       $r$where b.id = p_buy_id;$r$,
       $r$where b.id = p_buy_id;
  perform pos_private.assert_doc_readable((select bx.branch_id from public.pos_buys bx where bx.id = p_buy_id));$r$, 1),
      ($r$public.pos_get_purchase_receipt(uuid)$r$,
       $r$where r.id = p_receipt_id;$r$,
       $r$where r.id = p_receipt_id;
  perform pos_private.assert_doc_readable((select rx.branch_id from public.pos_purchase_receipts rx where rx.id = p_receipt_id));$r$, 1),
      ($r$public.pos_set_market_gold_class(uuid,jsonb)$r$,
       $r$perform pos_private.require_pos_user();$r$,
       $r$perform pos_private.require_pos_user();
  perform pos_private.assert_doc_branch((select b.branch_id from public.pos_buys b where b.id = p_buy_id));$r$, 1),
      ($r$public.pos_list_buys(integer,integer,text,text)$r$,
       $r$where b.status in ('PROCESSING', 'COMPLETED')$r$,
       $r$where b.branch_id = (select pos_private.require_current_branch_id())
      and b.status in ('PROCESSING', 'COMPLETED')$r$, 1),
      ($r$public.pos_list_buys_awaiting_fund(integer,integer)$r$,
       $r$where b.status = 'PROCESSING'$r$,
       $r$where b.branch_id = (select pos_private.require_current_branch_id())
    and b.status = 'PROCESSING'$r$, 2),
      ($r$public.pos_list_suppliers()$r$,
       $r$where s.is_active$r$,
       $r$where s.is_active
      and s.branch_id = (select pos_private.require_current_branch_id())$r$, 1)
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
      raise exception 'P22 lô 3c: % — đoạn cần sửa khớp % lần (cần %): %', r.fn, v_cnt, r.expected, left(r.old_text, 80);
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
  from tlkv_backup_20261110._p22g_function_defs
  where fn not in (
      'pos_private.ensure_supplier(text)',
      'pos_private.supplier_debt_balance(uuid,text)'
    )
    and pg_get_functiondef(fn::regprocedure) !~ '(assert_doc_branch|assert_doc_readable|branch_id = \(select pos_private\.require_current_branch_id\(\)\))';
  if v_left is not null then
    raise exception 'P22 lô 3c: hậu kiểm thiếu kiểm tra cơ sở: %', v_left;
  end if;
  if pg_get_functiondef('pos_private.ensure_supplier(text)'::regprocedure) !~ 'require_current_branch_id' then
    raise exception 'P22 lô 3c: ensure_supplier chưa lọc cơ sở';
  end if;
end $$;
