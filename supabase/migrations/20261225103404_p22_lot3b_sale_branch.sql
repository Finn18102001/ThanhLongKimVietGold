-- P22 Giai đoạn 2 — Lô 3b: chứng từ bán hàng theo cơ sở. ECO0692_ANHNT - P22 - 25/12/2026
-- Sổ: docs/pos-big-update/P22-00-MULTI-BRANCH.md §9 lô 3, §9.0; Q16 / MB-16, MB-18, MB-21.
-- Nhóm 1 (bán / hóa đơn / trả hàng / đơn giữ / đặt cọc):
--   * thao tác trên chứng từ đã có (hủy, hoàn tất / sửa / mở đơn giữ, đặt cọc, giao hàng, thu nợ,
--     xác nhận vàng, trả hàng, hủy hóa đơn, hủy bán đổi) → pos_private.assert_doc_branch(branch_id chứng từ):
--     chỉ xử lý tại cơ sở tạo chứng từ; ADMIN phải đổi cơ sở đang làm việc; cơ sở đã đóng → Cơ sở chính xử lý;
--   * danh sách đơn giữ, tìm hóa đơn trả hàng, danh sách chờ xác nhận vàng → lọc cơ sở hiện tại;
--   * voucher chỉ dùng tại cơ sở tạo voucher (MB-18).
-- Không đổi: báo cáo / dashboard / danh sách chứng từ (nhóm 6), khách hàng (MB-10/MB-17),
--   yêu cầu quỹ (nhóm 3), trigger + hàm nội bộ chạy sau khi đã kiểm tra.
-- Không đổi hành vi hiện tại: mọi tài khoản đang hoạt động thuộc Cơ sở chính, multi_branch_ready() = false.
-- Backup: tlkv_backup_20261110._p22f_function_defs (22 hàm, chụp trước khi áp).
-- Rollback: execute lại def từ _p22f_function_defs; drop 2 hàm assert_doc_*.
-- Không tạo / đổi bảng → không cần GRANT Data API (§32.1).

-- 0) Bất biến: chưa có dữ liệu ngoài Cơ sở chính (trừ pos_staff: tài khoản cơ sở phụ phải đang tắt).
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
      raise exception 'P22 lô 3b: % có % dòng ngoài Cơ sở chính — dừng', r.table_name, v_cnt;
    end if;
  end loop;

  select count(*) into v_cnt
  from public.pos_staff
  where branch_id <> pos_private.main_branch_id() and is_active;
  if v_cnt <> 0 then
    raise exception 'P22 lô 3b: % nhân viên cơ sở phụ đang hoạt động — dừng', v_cnt;
  end if;

  if pos_private.multi_branch_ready() then
    raise exception 'P22 lô 3b: multi_branch_ready() đã bật — dừng';
  end if;
end $$;

-- 1) Hàm dùng chung.
-- Ghi trên chứng từ đã có: chỉ tại cơ sở của chứng từ; cơ sở đã đóng → Cơ sở chính xử lý (MB-21).
-- branch_id null (không tìm thấy chứng từ) → bỏ qua để hàm gọi báo lỗi «không tìm thấy» như cũ.
create or replace function pos_private.assert_doc_branch(p_branch_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_current uuid;
  v_doc public.pos_branches%rowtype;
begin
  if p_branch_id is null then
    return;
  end if;
  v_current := pos_private.require_current_branch_id();
  if p_branch_id = v_current then
    return;
  end if;
  select * into v_doc from public.pos_branches b where b.id = p_branch_id;
  if found and not v_doc.is_active and v_current = pos_private.main_branch_id() then
    return;
  end if;
  raise exception 'Chứng từ thuộc %, xử lý tại cơ sở đó.', coalesce(v_doc.name, 'cơ sở khác')
    using errcode = 'P0001';
end;
$$;

-- Xem theo id: cùng cơ sở, hoặc vai trò xem mọi cơ sở (ADMIN / ADMIN_VIEWER, MB-4).
create or replace function pos_private.assert_doc_readable(p_branch_id uuid)
returns void
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_current uuid;
  v_name text;
begin
  if p_branch_id is null then
    return;
  end if;
  v_current := pos_private.require_current_branch_id();
  if p_branch_id = v_current
     or pos_private.is_cross_branch_role(coalesce(public.tlkv_staff_role(), 'ADMIN')) then
    return;
  end if;
  select b.name into v_name from public.pos_branches b where b.id = p_branch_id;
  raise exception 'Chứng từ thuộc %, xem tại cơ sở đó.', coalesce(v_name, 'cơ sở khác')
    using errcode = '42501';
end;
$$;

revoke all on function pos_private.assert_doc_branch(uuid) from public, anon, authenticated;
revoke all on function pos_private.assert_doc_readable(uuid) from public, anon, authenticated;

-- 2) Thêm kiểm tra cơ sở vào từng hàm (so khớp đoạn nguyên văn, kiểm tra số lần khớp).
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
      ($r$public.pos_cancel_held_order(uuid)$r$, $r$select * into v_hold
  from public.pos_held_orders h
  where h.id = p_id
  for update;$r$, $r$select * into v_hold
  from public.pos_held_orders h
  where h.id = p_id
  for update;
  perform pos_private.assert_doc_branch(v_hold.branch_id);$r$, 1),
      ($r$public.pos_cancel_preorder(uuid,text,text)$r$, $r$select * into v_sale from public.pos_sales where id = p_sale_id for update;$r$, $r$select * into v_sale from public.pos_sales where id = p_sale_id for update;
    perform pos_private.assert_doc_branch(v_sale.branch_id);$r$, 1),
      ($r$public.pos_complete_held_sale(uuid,text,text,text,text,jsonb,uuid,text,bigint,date)$r$, $r$select * into v_hold
  from public.pos_held_orders h
  where h.id = p_held_order_id
  for update;$r$, $r$select * into v_hold
  from public.pos_held_orders h
  where h.id = p_held_order_id
  for update;
  perform pos_private.assert_doc_branch(v_hold.branch_id);$r$, 1),
      ($r$public.pos_complete_held_sale(uuid,text,text,text,text,jsonb,uuid,text,bigint,date,jsonb,uuid,timestamp with time zone,jsonb)$r$, $r$select * into v_hold from public.pos_held_orders h where h.id = p_held_order_id for update;$r$, $r$select * into v_hold from public.pos_held_orders h where h.id = p_held_order_id for update;
  perform pos_private.assert_doc_branch(v_hold.branch_id);$r$, 1),
      ($r$public.pos_confirm_deposit_agreement(uuid,text,text)$r$, $r$select * into v_sale from public.pos_sales where id = p_sale_id for update;$r$, $r$select * into v_sale from public.pos_sales where id = p_sale_id for update;
    perform pos_private.assert_doc_branch(v_sale.branch_id);$r$, 1),
      ($r$public.pos_deliver_sale_items(uuid,text,jsonb,uuid,boolean)$r$, $r$select * into v_sale from public.pos_sales where id = p_sale_id for update;$r$, $r$select * into v_sale from public.pos_sales where id = p_sale_id for update;
    perform pos_private.assert_doc_branch(v_sale.branch_id);$r$, 1),
      ($r$public.pos_employee_cash_request_create_from_sale(uuid,bigint,text)$r$, $r$select * into v_sale from public.pos_sales where id = p_sale_id;$r$, $r$select * into v_sale from public.pos_sales where id = p_sale_id;
  perform pos_private.assert_doc_branch(v_sale.branch_id);$r$, 1),
      ($r$public.pos_fulfill_deposit(uuid,text,uuid)$r$, $r$select * into v_sale from public.pos_sales where id = p_sale_id;$r$, $r$select * into v_sale from public.pos_sales where id = p_sale_id;
  perform pos_private.assert_doc_branch(v_sale.branch_id);$r$, 1),
      ($r$public.pos_get_held_order(uuid)$r$, $r$select * into v_hold from public.pos_held_orders h where h.id = p_id;$r$, $r$select * into v_hold from public.pos_held_orders h where h.id = p_id;
  perform pos_private.assert_doc_branch(v_hold.branch_id);$r$, 1),
      ($r$public.pos_issue_deposit_slip(uuid,text)$r$, $r$select * into v_sale from public.pos_sales where id = p_sale_id for update;$r$, $r$select * into v_sale from public.pos_sales where id = p_sale_id for update;
    perform pos_private.assert_doc_branch(v_sale.branch_id);$r$, 1),
      ($r$public.pos_prepare_deposit_delivery(uuid,text)$r$, $r$select * into v_sale from public.pos_sales where id = p_sale_id for update;$r$, $r$select * into v_sale from public.pos_sales where id = p_sale_id for update;
    perform pos_private.assert_doc_branch(v_sale.branch_id);$r$, 1),
      ($r$pos_private.collect_sale_payment(uuid,bigint,text,text,text,date,uuid,text,text)$r$, $r$select * into v_sale from public.pos_sales where id = p_sale_id for update;$r$, $r$select * into v_sale from public.pos_sales where id = p_sale_id for update;
    perform pos_private.assert_doc_branch(v_sale.branch_id);$r$, 1),
      ($r$pos_private.complete_return(text,text,text,text,text,text,jsonb)$r$, $r$select * into v_invoice
    from public.pos_invoices i
    where i.invoice_no = trim(p_invoice_no);$r$, $r$select * into v_invoice
    from public.pos_invoices i
    where i.invoice_no = trim(p_invoice_no);
    perform pos_private.assert_doc_branch(v_invoice.branch_id);$r$, 1),
      ($r$pos_private.employee_sale_confirm_gold(uuid)$r$, $r$select * into v_sale from public.pos_sales where id = p_sale_id for update;$r$, $r$select * into v_sale from public.pos_sales where id = p_sale_id for update;
  perform pos_private.assert_doc_branch(v_sale.branch_id);$r$, 1),
      ($r$pos_private.void_exchange(uuid,text,text)$r$, $r$select * into v_group
  from public.pos_exchange_groups
  where id = p_exchange_group_id
  for update;$r$, $r$select * into v_group
  from public.pos_exchange_groups
  where id = p_exchange_group_id
  for update;
  perform pos_private.assert_doc_branch(v_group.branch_id);$r$, 1),
      ($r$pos_private.void_sale_invoice(uuid,text,text)$r$, $r$select * into v_invoice
    from public.pos_invoices
    where id = p_invoice_id
    for update;$r$, $r$select * into v_invoice
    from public.pos_invoices
    where id = p_invoice_id
    for update;
    perform pos_private.assert_doc_branch(v_invoice.branch_id);$r$, 1),
      ($r$public.pos_save_deposit_doc_payload(uuid,jsonb)$r$, $r$select * into v_sale from public.pos_sales where id = p_sale_id for update;$r$, $r$select * into v_sale from public.pos_sales where id = p_sale_id for update;
  perform pos_private.assert_doc_branch(v_sale.branch_id);$r$, 1),
      ($r$public.pos_save_held_order(jsonb,uuid,text,text,uuid)$r$, $r$select * into v_hold
    from public.pos_held_orders h
    where h.id = p_held_order_id
    for update;$r$, $r$select * into v_hold
    from public.pos_held_orders h
    where h.id = p_held_order_id
    for update;
    perform pos_private.assert_doc_branch(v_hold.branch_id);$r$, 1),
      ($r$public.pos_list_held_orders()$r$, $r$where h.status = 'HELD';$r$, $r$where h.status = 'HELD'
    and h.branch_id = (select pos_private.require_current_branch_id());$r$, 1),
      ($r$public.pos_get_return_invoice(text)$r$, $r$where i.invoice_no ilike trim(p_query)
     or c.phone ilike '%' || trim(p_query) || '%'$r$, $r$where i.branch_id = (select pos_private.require_current_branch_id())
    and (i.invoice_no ilike trim(p_query)
     or c.phone ilike '%' || trim(p_query) || '%')$r$, 1),
      ($r$public.pos_employee_sale_list_awaiting_gold(integer,integer)$r$, $r$where s.status = 'COMPLETED'$r$, $r$where s.branch_id = (select pos_private.require_current_branch_id())
    and s.status = 'COMPLETED'$r$, 2),
      ($r$pos_private.validate_and_record_sale_vouchers(uuid,bigint,jsonb)$r$, $r$if not v_voucher.is_active then$r$, $r$if v_voucher.branch_id is distinct from (select pos_private.require_current_branch_id()) then
      raise exception 'Voucher % chỉ dùng tại cơ sở tạo voucher.', v_voucher.code using errcode = 'P0001';
    end if;
    if not v_voucher.is_active then$r$, 1)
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

    -- Một số def lưu CRLF: so khớp bỏ qua khác biệt khoảng trắng / xuống dòng.
    v_pat := regexp_replace(regexp_replace(r.old_text, '([.^$*+?()\[\]{}|\\])', '\\\1', 'g'), '\s+', '\\s+', 'g');
    v_cnt := regexp_count(v_new, v_pat);
    if v_cnt <> r.expected then
      raise exception 'P22 lô 3b: % — đoạn cần sửa khớp % lần (cần %): %', r.fn, v_cnt, r.expected, left(r.old_text, 80);
    end if;
    v_new := regexp_replace(v_new, v_pat, replace(r.new_text, '\', '\\'), 'g');
  end loop;

  if v_fn <> '' then
    execute v_new;
  end if;
end $do$;

-- 3) Hậu kiểm: 22 hàm đều đã có kiểm tra cơ sở.
do $$
declare
  v_left text;
  v_cnt int;
begin
  select count(*), string_agg(fn, ', ') filter (
           where pg_get_functiondef(fn::regprocedure) !~ '(assert_doc_branch|branch_id = \(select pos_private\.require_current_branch_id\(\)\)|branch_id is distinct from \(select pos_private\.require_current_branch_id\(\)\))')
  into v_cnt, v_left
  from (values
      ($r$pos_private.collect_sale_payment(uuid,bigint,text,text,text,date,uuid,text,text)$r$),
      ($r$pos_private.complete_return(text,text,text,text,text,text,jsonb)$r$),
      ($r$pos_private.employee_sale_confirm_gold(uuid)$r$),
      ($r$pos_private.validate_and_record_sale_vouchers(uuid,bigint,jsonb)$r$),
      ($r$pos_private.void_exchange(uuid,text,text)$r$),
      ($r$pos_private.void_sale_invoice(uuid,text,text)$r$),
      ($r$public.pos_cancel_held_order(uuid)$r$),
      ($r$public.pos_cancel_preorder(uuid,text,text)$r$),
      ($r$public.pos_complete_held_sale(uuid,text,text,text,text,jsonb,uuid,text,bigint,date)$r$),
      ($r$public.pos_complete_held_sale(uuid,text,text,text,text,jsonb,uuid,text,bigint,date,jsonb,uuid,timestamp with time zone,jsonb)$r$),
      ($r$public.pos_confirm_deposit_agreement(uuid,text,text)$r$),
      ($r$public.pos_deliver_sale_items(uuid,text,jsonb,uuid,boolean)$r$),
      ($r$public.pos_employee_cash_request_create_from_sale(uuid,bigint,text)$r$),
      ($r$public.pos_employee_sale_list_awaiting_gold(integer,integer)$r$),
      ($r$public.pos_fulfill_deposit(uuid,text,uuid)$r$),
      ($r$public.pos_get_held_order(uuid)$r$),
      ($r$public.pos_get_return_invoice(text)$r$),
      ($r$public.pos_issue_deposit_slip(uuid,text)$r$),
      ($r$public.pos_list_held_orders()$r$),
      ($r$public.pos_prepare_deposit_delivery(uuid,text)$r$),
      ($r$public.pos_save_deposit_doc_payload(uuid,jsonb)$r$),
      ($r$public.pos_save_held_order(jsonb,uuid,text,text,uuid)$r$)
  ) as t(fn);
  if v_cnt <> 22 or v_left is not null then
    raise exception 'P22 lô 3b: hậu kiểm thiếu kiểm tra cơ sở (% hàm): %', v_cnt, v_left;
  end if;
end $$;
