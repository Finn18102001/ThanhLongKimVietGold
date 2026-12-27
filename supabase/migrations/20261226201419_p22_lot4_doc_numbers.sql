-- P22 Giai đoạn 2 — Lô 4: số chứng từ + mã quỹ cơ sở phụ.
-- Sổ: docs/pos-big-update/P22-00-MULTI-BRANCH.md §9 lô 4; Q5, Q9, MB-9.
-- Cơ sở chính gọi đúng sequence cũ, đúng định dạng cũ.
-- Cơ sở phụ: tiền tố doc_prefix + bộ đếm riêng. Phiếu 02 dùng chung dãy BK toàn hệ thống.
-- Khách hàng và MSP tem dùng chung — không đổi sequence.
-- Không bật multi_branch_ready(). Không tạo giao dịch Cơ sở 2.
-- Bảng mới chỉ RPC, không expose Data API (§32.1): REVOKE anon/authenticated; GRANT service_role.
-- Backup def: tlkv_backup_20261110._p22l_function_defs.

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
      raise exception 'P22 lô 4: % có % dòng ngoài Cơ sở chính — dừng', r.table_name, v_cnt;
    end if;
  end loop;

  if pos_private.multi_branch_ready() then
    raise exception 'P22 lô 4: multi_branch_ready() đã bật — dừng';
  end if;
end $$;

create table if not exists tlkv_backup_20261110._p22l_function_defs (
  fn text primary key,
  def text not null,
  captured_at timestamptz not null default now()
);
alter table tlkv_backup_20261110._p22l_function_defs enable row level security;
revoke all on table tlkv_backup_20261110._p22l_function_defs from public, anon, authenticated;

create table if not exists public.pos_branch_doc_counters (
  branch_id uuid not null references public.pos_branches(id),
  kind text not null,
  last_value bigint not null default 0,
  primary key (branch_id, kind)
);
comment on table public.pos_branch_doc_counters is
  'P22 lô 4: bộ đếm chứng từ cơ sở phụ. Chỉ RPC SECURITY DEFINER. Không expose Data API.';
alter table public.pos_branch_doc_counters enable row level security;
revoke all on table public.pos_branch_doc_counters from public, anon, authenticated;
grant select, insert, update, delete on table public.pos_branch_doc_counters to service_role;

create or replace function pos_private.next_doc_no(p_kind text, p_branch_id uuid default null)
returns text
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_branch uuid := coalesce(p_branch_id, pos_private.require_current_branch_id());
  v_main boolean;
  v_prefix text;
  v_n bigint;
  v_seq text;
  v_head text;
  v_pad int;
  v_day text;
begin
  select b.is_main, b.doc_prefix
    into v_main, v_prefix
  from public.pos_branches b
  where b.id = v_branch;
  if not found then
    raise exception 'Không tìm thấy cơ sở' using errcode = 'P0001';
  end if;

  case upper(btrim(coalesce(p_kind, '')))
    when 'BUY' then v_seq := 'public.pos_buy_seq'; v_head := 'BUY-'; v_pad := 6;
    when 'SALE' then v_seq := 'public.pos_sale_seq'; v_head := 'SALE-'; v_pad := 6;
    when 'INVOICE' then v_seq := 'public.pos_invoice_seq'; v_head := 'HD'; v_pad := 6;
    when 'DEPOSIT_INVOICE' then v_seq := 'public.pos_invoice_seq'; v_head := 'DH'; v_pad := 6;
    when 'PREORDER' then v_seq := 'public.pos_preorder_seq'; v_head := 'PRE-'; v_pad := 6;
    when 'EXCHANGE' then v_seq := 'public.pos_exchange_seq'; v_head := 'DOI-'; v_pad := 6;
    when 'RETURN' then v_seq := 'public.pos_return_seq'; v_head := 'TH'; v_pad := 6;
    when 'PURCHASE' then v_seq := 'public.pos_purchase_seq'; v_head := 'PN'; v_pad := 6;
    when 'STOCK_COUNT' then v_seq := 'public.pos_stock_count_seq'; v_head := 'KK'; v_pad := 6;
    when 'PROCESSING' then v_seq := 'public.pos_processing_order_seq'; v_head := 'GC'; v_pad := 6;
    when 'HELD' then v_seq := 'public.pos_held_order_seq'; v_head := 'LD'; v_pad := 6;
    when 'YC_THU' then v_seq := 'public.pos_employee_cash_yc_thu_seq'; v_head := 'YC-THU-'; v_pad := 6;
    when 'YC_CHI' then v_seq := 'public.pos_employee_cash_yc_chi_seq'; v_head := 'YC-CHI-'; v_pad := 6;
    when 'CASH_DISC' then v_seq := 'public.pos_cash_fund_discrepancy_code_seq'; v_head := 'LT-'; v_pad := 6;
    when 'CASH_TRANSFER' then v_seq := 'public.pos_employee_cash_transfer_code_seq'; v_head := 'CTCT-'; v_pad := 6;
    when 'CASH_ACCOUNT' then v_seq := 'public.pos_employee_cash_account_code_seq'; v_head := 'QT-'; v_pad := 6;
    when 'GOLD_ACCOUNT' then v_seq := 'public.pos_employee_gold_account_code_seq'; v_head := 'QV-'; v_pad := 6;
    when 'GOLD_COUNT' then v_seq := 'public.pos_employee_gold_count_code_seq'; v_head := 'KKV-'; v_pad := 6;
    when 'GOLD_TRANSFER' then v_seq := 'public.pos_employee_gold_transfer_code_seq'; v_head := 'CTCV-'; v_pad := 6;
    when 'GOLD_DISC' then v_seq := 'public.pos_gold_fund_discrepancy_code_seq'; v_head := 'LV-'; v_pad := 6;
    when 'GOLD_FUND_TRANSFER' then v_seq := 'public.pos_gold_fund_transfer_code_seq'; v_head := 'CTQV-'; v_pad := 6;
    when 'DEPOSIT_SLIP' then v_seq := 'public.pos_deposit_slip_seq'; v_head := 'PDC-'; v_pad := 6;
    when 'MELT' then v_seq := 'public.pos_buy_doc_seq'; v_head := 'PCN'; v_pad := 3;
    when 'DEPOSIT_AGREEMENT' then v_seq := 'public.pos_deposit_agreement_seq'; v_head := 'TTĐC/'; v_pad := 4;
    when 'DELIVERY' then v_seq := 'public.pos_delivery_receipt_seq'; v_head := 'BBGN/'; v_pad := 4;
    else
      raise exception 'Loại số chứng từ không hợp lệ' using errcode = '22023';
  end case;

  if v_main then
    execute format('select nextval(%L)', v_seq) into v_n;
  else
    if v_prefix is null or btrim(v_prefix) = '' then
      raise exception 'Cơ sở phụ chưa có tiền tố chứng từ' using errcode = 'P0001';
    end if;
    insert into public.pos_branch_doc_counters (branch_id, kind, last_value)
    values (v_branch, upper(btrim(p_kind)), 1)
    on conflict (branch_id, kind)
    do update set last_value = public.pos_branch_doc_counters.last_value + 1
    returning last_value into v_n;
  end if;

  if upper(btrim(p_kind)) = 'MELT' then
    v_day := to_char((now() at time zone 'Asia/Ho_Chi_Minh'), 'YYYYMMDD');
    if v_main then
      return 'PCN' || v_day || '-' || lpad(v_n::text, 3, '0');
    end if;
    return v_prefix || 'PCN' || v_day || '-' || lpad(v_n::text, 3, '0');
  end if;

  if upper(btrim(p_kind)) in ('DEPOSIT_AGREEMENT', 'DELIVERY') then
    v_day := to_char(timezone('Asia/Ho_Chi_Minh', now()), 'YYYY');
    if v_main then
      return v_head || v_day || '-' || lpad(v_n::text, v_pad, '0');
    end if;
    return v_prefix || v_head || v_day || '-' || lpad(v_n::text, v_pad, '0');
  end if;

  if v_main then
    return v_head || lpad(v_n::text, v_pad, '0');
  end if;
  return v_prefix || v_head || lpad(v_n::text, v_pad, '0');
end;
$$;

revoke all on function pos_private.next_doc_no(text, uuid) from public, anon, authenticated;

insert into tlkv_backup_20261110._p22l_function_defs (fn, def)
select x.fn, pg_get_functiondef(x.fn::regprocedure)
from (values
  ('pos_private.complete_buy(text,uuid,text,jsonb,text,bigint,date,boolean,text)'),
  ('pos_private.complete_exchange(uuid,jsonb,jsonb,text,text,text,boolean,text,text,text,uuid)'),
  ('pos_private.complete_return(text,text,text,text,text,text,jsonb)'),
  ('pos_private.complete_sale(text,text,text,text,jsonb,uuid,text,bigint,date,jsonb,uuid,timestamptz,jsonb,jsonb)'),
  ('pos_private.create_buy_intake(text,uuid,text,jsonb,text,bigint,date,boolean,text,text,text,jsonb)'),
  ('pos_private.create_processing_out(jsonb,text)'),
  ('pos_private.create_stock_count(text,text,text,text)'),
  ('pos_private.employee_cash_request_next_code(text)'),
  ('pos_private.receive_purchase(text,text,text,jsonb,bigint,text,text,date,text,bigint,bigint)'),
  ('pos_private.employee_cash_admin_pool_id()'),
  ('pos_private.employee_gold_admin_pool_id()'),
  ('public.pos_cash_fund_open_session(bigint,bigint,bigint,bigint,uuid)'),
  ('public.pos_cash_fund_transfer_create(uuid,text,bigint,text,text)'),
  ('public.pos_confirm_deposit_agreement(uuid,text,text)'),
  ('public.pos_deliver_sale_items(uuid,text,jsonb,uuid,boolean)'),
  ('public.pos_employee_cash_create_staff_account(uuid,text)'),
  ('public.pos_employee_gold_create_staff_account(uuid,text,boolean)'),
  ('public.pos_employee_gold_submit_count(uuid,text,jsonb)'),
  ('public.pos_employee_gold_transfer(uuid,uuid,uuid,integer,text)'),
  ('public.pos_gold_fund_open_session(integer,integer,integer,uuid)'),
  ('public.pos_gold_fund_transfer_create(uuid,uuid,integer,text)'),
  ('public.pos_issue_deposit_slip(uuid,text)'),
  ('public.pos_issue_melt_commitment(uuid,text)'),
  ('public.pos_prepare_deposit_delivery(uuid,text)'),
  ('public.pos_save_held_order(jsonb,uuid,text,text,uuid)')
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
begin
  for r in
    select * from (values
      ($r$pos_private.complete_buy(text,uuid,text,jsonb,text,bigint,date,boolean,text)$r$,
       $r$v_buy_no := 'BUY-' || lpad(nextval('public.pos_buy_seq')::text, 6, '0');$r$,
       $r$v_buy_no := pos_private.next_doc_no('BUY');$r$, 1),
      ($r$pos_private.complete_exchange(uuid,jsonb,jsonb,text,text,text,boolean,text,text,text,uuid)$r$,
       $r$v_exchange_no := 'DOI-' || lpad(nextval('public.pos_exchange_seq')::text, 6, '0');$r$,
       $r$v_exchange_no := pos_private.next_doc_no('EXCHANGE');$r$, 1),
      ($r$pos_private.complete_exchange(uuid,jsonb,jsonb,text,text,text,boolean,text,text,text,uuid)$r$,
       $r$v_buy_no := 'BUY-' || lpad(nextval('public.pos_buy_seq')::text, 6, '0');$r$,
       $r$v_buy_no := pos_private.next_doc_no('BUY');$r$, 1),
      ($r$pos_private.complete_exchange(uuid,jsonb,jsonb,text,text,text,boolean,text,text,text,uuid)$r$,
       $r$v_sale_no := 'SALE-' || lpad(nextval('public.pos_sale_seq')::text, 6, '0');$r$,
       $r$v_sale_no := pos_private.next_doc_no('SALE');$r$, 1),
      ($r$pos_private.complete_exchange(uuid,jsonb,jsonb,text,text,text,boolean,text,text,text,uuid)$r$,
       $r$v_invoice_no := 'HD' || lpad(nextval('public.pos_invoice_seq')::text, 6, '0');$r$,
       $r$v_invoice_no := pos_private.next_doc_no('INVOICE');$r$, 1),
      ($r$pos_private.complete_return(text,text,text,text,text,text,jsonb)$r$,
       $r$v_return_no := 'TH' || lpad(nextval('public.pos_return_seq')::text, 6, '0');$r$,
       $r$v_return_no := pos_private.next_doc_no('RETURN');$r$, 1),
      ($r$pos_private.complete_sale(text,text,text,text,jsonb,uuid,text,bigint,date,jsonb,uuid,timestamptz,jsonb,jsonb)$r$,
       $r$v_sale_no := 'PRE-' || lpad(nextval('public.pos_preorder_seq')::text, 6, '0');$r$,
       $r$v_sale_no := pos_private.next_doc_no('PREORDER');$r$, 2),
      ($r$pos_private.complete_sale(text,text,text,text,jsonb,uuid,text,bigint,date,jsonb,uuid,timestamptz,jsonb,jsonb)$r$,
       $r$v_invoice_no := 'DH' || lpad(nextval('public.pos_invoice_seq')::text, 6, '0');$r$,
       $r$v_invoice_no := pos_private.next_doc_no('DEPOSIT_INVOICE');$r$, 2),
      ($r$pos_private.complete_sale(text,text,text,text,jsonb,uuid,text,bigint,date,jsonb,uuid,timestamptz,jsonb,jsonb)$r$,
       $r$v_sale_no := 'SALE-' || lpad(nextval('public.pos_sale_seq')::text, 6, '0');$r$,
       $r$v_sale_no := pos_private.next_doc_no('SALE');$r$, 1),
      ($r$pos_private.complete_sale(text,text,text,text,jsonb,uuid,text,bigint,date,jsonb,uuid,timestamptz,jsonb,jsonb)$r$,
       $r$v_invoice_no := 'HD' || lpad(nextval('public.pos_invoice_seq')::text, 6, '0');$r$,
       $r$v_invoice_no := pos_private.next_doc_no('INVOICE');$r$, 1),
      ($r$pos_private.create_buy_intake(text,uuid,text,jsonb,text,bigint,date,boolean,text,text,text,jsonb)$r$,
       $r$v_buy_no := 'BUY-' || lpad(nextval('public.pos_buy_seq')::text, 6, '0');$r$,
       $r$v_buy_no := pos_private.next_doc_no('BUY');$r$, 1),
      ($r$pos_private.create_processing_out(jsonb,text)$r$,
       $r$v_gc_no := 'GC' || lpad(nextval('public.pos_processing_order_seq')::text, 6, '0');$r$,
       $r$v_gc_no := pos_private.next_doc_no('PROCESSING');$r$, 1),
      ($r$pos_private.create_stock_count(text,text,text,text)$r$,
       $r$v_no := 'KK' || lpad(nextval('public.pos_stock_count_seq')::text, 6, '0');$r$,
       $r$v_no := pos_private.next_doc_no('STOCK_COUNT');$r$, 1),
      ($r$pos_private.employee_cash_request_next_code(text)$r$,
       $r$v_n := nextval('public.pos_employee_cash_yc_thu_seq');
    return 'YC-THU-' || lpad(v_n::text, 6, '0');$r$,
       $r$return pos_private.next_doc_no('YC_THU');$r$, 1),
      ($r$pos_private.employee_cash_request_next_code(text)$r$,
       $r$v_n := nextval('public.pos_employee_cash_yc_chi_seq');
    return 'YC-CHI-' || lpad(v_n::text, 6, '0');$r$,
       $r$return pos_private.next_doc_no('YC_CHI');$r$, 1),
      ($r$pos_private.receive_purchase(text,text,text,jsonb,bigint,text,text,date,text,bigint,bigint)$r$,
       $r$v_receipt_no := 'PN' || lpad(nextval('public.pos_purchase_seq')::text, 6, '0');$r$,
       $r$v_receipt_no := pos_private.next_doc_no('PURCHASE');$r$, 1),
      ($r$public.pos_cash_fund_open_session(bigint,bigint,bigint,bigint,uuid)$r$,
       $r$v_disc_code := 'LT-' || lpad(nextval('public.pos_cash_fund_discrepancy_code_seq')::text, 6, '0');$r$,
       $r$v_disc_code := pos_private.next_doc_no('CASH_DISC');$r$, 1),
      ($r$public.pos_cash_fund_transfer_create(uuid,text,bigint,text,text)$r$,
       $r$v_code := 'CTCT-' || lpad(nextval('public.pos_employee_cash_transfer_code_seq')::text, 6, '0');$r$,
       $r$v_code := pos_private.next_doc_no('CASH_TRANSFER');$r$, 1),
      ($r$public.pos_confirm_deposit_agreement(uuid,text,text)$r$,
       $r$v_no := 'TTĐC/' || to_char(timezone('Asia/Ho_Chi_Minh', now()), 'YYYY')
      || '-' || lpad(nextval('public.pos_deposit_agreement_seq')::text, 4, '0');$r$,
       $r$v_no := pos_private.next_doc_no('DEPOSIT_AGREEMENT');$r$, 1),
      ($r$public.pos_deliver_sale_items(uuid,text,jsonb,uuid,boolean)$r$,
       $r$v_no := 'BBGN/' || to_char(timezone('Asia/Ho_Chi_Minh', now()), 'YYYY')
        || '-' || lpad(nextval('public.pos_delivery_receipt_seq')::text, 4, '0');$r$,
       $r$v_no := pos_private.next_doc_no('DELIVERY');$r$, 1),
      ($r$public.pos_prepare_deposit_delivery(uuid,text)$r$,
       $r$v_no := 'BBGN/' || to_char(timezone('Asia/Ho_Chi_Minh', now()), 'YYYY')
        || '-' || lpad(nextval('public.pos_delivery_receipt_seq')::text, 4, '0');$r$,
       $r$v_no := pos_private.next_doc_no('DELIVERY');$r$, 1),
      ($r$public.pos_employee_cash_create_staff_account(uuid,text)$r$,
       $r$v_code := 'QT-' || lpad(nextval('public.pos_employee_cash_account_code_seq')::text, 6, '0');$r$,
       $r$v_code := pos_private.next_doc_no('CASH_ACCOUNT');$r$, 1),
      ($r$public.pos_employee_gold_create_staff_account(uuid,text,boolean)$r$,
       $r$v_code := 'QV-' || lpad(nextval('public.pos_employee_gold_account_code_seq')::text, 6, '0');$r$,
       $r$v_code := pos_private.next_doc_no('GOLD_ACCOUNT');$r$, 1),
      ($r$public.pos_employee_gold_submit_count(uuid,text,jsonb)$r$,
       $r$v_code := 'KKV-' || lpad(nextval('public.pos_employee_gold_count_code_seq')::text, 6, '0');$r$,
       $r$v_code := pos_private.next_doc_no('GOLD_COUNT');$r$, 1),
      ($r$public.pos_employee_gold_transfer(uuid,uuid,uuid,integer,text)$r$,
       $r$v_code := 'CTCV-' || lpad(nextval('public.pos_employee_gold_transfer_code_seq')::text, 6, '0');$r$,
       $r$v_code := pos_private.next_doc_no('GOLD_TRANSFER');$r$, 1),
      ($r$public.pos_gold_fund_open_session(integer,integer,integer,uuid)$r$,
       $r$v_disc := 'LV-' || lpad(nextval('public.pos_gold_fund_discrepancy_code_seq')::text, 6, '0');$r$,
       $r$v_disc := pos_private.next_doc_no('GOLD_DISC');$r$, 1),
      ($r$public.pos_gold_fund_transfer_create(uuid,uuid,integer,text)$r$,
       $r$v_code := 'CTQV-' || lpad(nextval('public.pos_gold_fund_transfer_code_seq')::text, 6, '0');$r$,
       $r$v_code := pos_private.next_doc_no('GOLD_FUND_TRANSFER');$r$, 1),
      ($r$public.pos_issue_deposit_slip(uuid,text)$r$,
       $r$v_no := 'PDC-' || lpad(nextval('public.pos_deposit_slip_seq')::text, 6, '0');$r$,
       $r$v_no := pos_private.next_doc_no('DEPOSIT_SLIP');$r$, 1),
      ($r$public.pos_issue_melt_commitment(uuid,text)$r$,
       $r$v_no := 'PCN' || to_char((now() at time zone 'Asia/Ho_Chi_Minh'), 'YYYYMMDD')
        || '-' || lpad(nextval('public.pos_buy_doc_seq')::text, 3, '0');$r$,
       $r$v_no := pos_private.next_doc_no('MELT');$r$, 1),
      ($r$public.pos_save_held_order(jsonb,uuid,text,text,uuid)$r$,
       $r$v_hold_no := 'LD' || lpad(nextval('public.pos_held_order_seq')::text, 6, '0');$r$,
       $r$v_hold_no := pos_private.next_doc_no('HELD');$r$, 1),
      ($r$pos_private.employee_cash_admin_pool_id()$r$,
       $r$if v_branch <> pos_private.main_branch_id() then
      raise exception 'Chưa có quỹ tiền Admin của cơ sở này' using errcode = 'P0001';
    end if;
    insert into public.pos_employee_cash_accounts (code, name, kind, staff_id, created_by, branch_id)
    values ('QT-ADMIN', 'Quỹ tiền Admin', 'ADMIN_POOL', null, 'system:seed', v_branch)$r$,
       $r$insert into public.pos_employee_cash_accounts (code, name, kind, staff_id, created_by, branch_id)
    values (
      case when v_branch = pos_private.main_branch_id() then 'QT-ADMIN'
           else (select b.doc_prefix from public.pos_branches b where b.id = v_branch) || 'QT-ADMIN' end,
      'Quỹ tiền Admin', 'ADMIN_POOL', null, 'system:seed', v_branch)$r$, 1),
      ($r$pos_private.employee_gold_admin_pool_id()$r$,
       $r$if v_branch <> pos_private.main_branch_id() then
      raise exception 'Chưa có quỹ vàng Admin của cơ sở này' using errcode = 'P0001';
    end if;
    insert into public.pos_employee_gold_accounts (code, name, kind, staff_id, created_by, branch_id)
    values ('QV-ADMIN', 'Quỹ vàng Admin', 'ADMIN_POOL', null, 'system:seed', v_branch)$r$,
       $r$insert into public.pos_employee_gold_accounts (code, name, kind, staff_id, created_by, branch_id)
    values (
      case when v_branch = pos_private.main_branch_id() then 'QV-ADMIN'
           else (select b.doc_prefix from public.pos_branches b where b.id = v_branch) || 'QV-ADMIN' end,
      'Quỹ vàng Admin', 'ADMIN_POOL', null, 'system:seed', v_branch)$r$, 1)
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
      raise exception 'P22 lô 4: % — đoạn cần sửa khớp % lần (cần %): %', r.fn, v_cnt, r.expected, left(r.old_text, 80);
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
  from tlkv_backup_20261110._p22l_function_defs
  where fn not in (
      'pos_private.employee_cash_admin_pool_id()',
      'pos_private.employee_gold_admin_pool_id()'
    )
    and pg_get_functiondef(fn::regprocedure) like '%nextval(%';
  if v_left is not null then
    raise exception 'P22 lô 4: còn nextval trực tiếp: %', v_left;
  end if;
  if pg_get_functiondef('public.pos_confirm_buy_invoice(uuid,text)'::regprocedure) not like '%pos_buy_doc_seq%' then
    raise exception 'P22 lô 4: Phiếu 02 không được đổi dãy BK';
  end if;
end $$;
