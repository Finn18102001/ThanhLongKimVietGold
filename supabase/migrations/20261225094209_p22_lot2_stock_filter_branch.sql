-- P22 Giai đoạn 2 — Lô 2: lọc tồn kho theo cơ sở. ECO0692_ANHNT - P22 - 25/12/2026
-- Sổ: docs/pos-big-update/P22-00-MULTI-BRANCH.md §9 lô 2, §9.0
-- Mọi câu lệnh đọc / khóa / cập nhật public.pos_inventory_stock thêm điều kiện branch_id:
--   * thao tác của người dùng → (select pos_private.require_current_branch_id()) — null thì chặn 42501,
--     không tự rơi về Cơ sở chính;
--   * nhập trả / hủy phiếu gia công → v_order.branch_id (cùng cơ sở với dòng tồn đã tạo ở lô 1);
--     phiếu xuất gia công ghi branch_id = cơ sở đang thao tác để 3 bước xuất / trả / hủy khớp nhau;
--   * refresh_backorder_availability (chạy cả từ trigger) → cơ sở của đơn bán.
-- Trigger Website tlkv_sync_pos_sku_from_product giữ main_branch_id() (lô 1), không đổi.
-- Không đổi hành vi hiện tại: mọi tài khoản đang hoạt động thuộc Cơ sở chính, multi_branch_ready() = false.
-- Backup: tlkv_backup_20261110._p22d_function_defs (24 hàm, chụp trước khi áp).
-- Rollback: execute lại def từ _p22d_function_defs.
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
      raise exception 'P22 lô 2: % có % dòng ngoài Cơ sở chính — dừng', r.table_name, v_cnt;
    end if;
  end loop;

  select count(*) into v_cnt
  from public.pos_staff
  where branch_id <> pos_private.main_branch_id() and is_active;
  if v_cnt <> 0 then
    raise exception 'P22 lô 2: % nhân viên cơ sở phụ đang hoạt động — dừng', v_cnt;
  end if;

  if pos_private.multi_branch_ready() then
    raise exception 'P22 lô 2: multi_branch_ready() đã bật — dừng';
  end if;
end $$;

-- 1) Thêm điều kiện cơ sở vào từng câu lệnh tồn kho (thay chuỗi nguyên văn, kiểm tra số lần khớp).
do $do$
declare
  r record;
  v_def text;
  v_new text;
  v_fn text := '';
  v_cnt int;
begin
  for r in
    select * from (values
      ($r$public.pos_cashflow_capital_by_group()$r$, $r$join public.pos_skus sk on sk.id = s.sku_id
$r$, $r$join public.pos_skus sk on sk.id = s.sku_id and s.branch_id = (select pos_private.require_current_branch_id())
$r$, 1),
      ($r$public.pos_cashflow_overview()$r$, $r$from public.pos_inventory_stock s
  where s.quantity > 0;$r$, $r$from public.pos_inventory_stock s
  where s.quantity > 0 and s.branch_id = (select pos_private.require_current_branch_id());$r$, 1),
      ($r$public.pos_deliver_sale_items(uuid,text,jsonb,uuid,boolean)$r$, $r$join public.pos_inventory_stock s on s.sku_id = si.sku_id
$r$, $r$join public.pos_inventory_stock s on s.sku_id = si.sku_id and s.branch_id = (select pos_private.require_current_branch_id())
$r$, 1),
      ($r$public.pos_deliver_sale_items(uuid,text,jsonb,uuid,boolean)$r$, $r$select quantity into v_stock from public.pos_inventory_stock where sku_id = v_row.sku_id;$r$, $r$select quantity into v_stock from public.pos_inventory_stock where sku_id = v_row.sku_id and branch_id = (select pos_private.require_current_branch_id());$r$, 2),
      ($r$public.pos_employee_fund_adj_confirm(uuid,text)$r$, $r$from public.pos_inventory_stock
        where sku_id = v_req.sku_id;$r$, $r$from public.pos_inventory_stock
        where sku_id = v_req.sku_id and branch_id = (select pos_private.require_current_branch_id());$r$, 1),
      ($r$public.pos_employee_gold_list_stock(uuid)$r$, $r$left join public.pos_inventory_stock inv on inv.sku_id = st.sku_id
$r$, $r$left join public.pos_inventory_stock inv on inv.sku_id = st.sku_id and inv.branch_id = (select pos_private.require_current_branch_id())
$r$, 1),
      ($r$public.pos_employee_gold_search_skus(text,integer)$r$, $r$left join public.pos_inventory_stock inv on inv.sku_id = sk.id
$r$, $r$left join public.pos_inventory_stock inv on inv.sku_id = sk.id and inv.branch_id = (select pos_private.require_current_branch_id())
$r$, 1),
      ($r$public.pos_ensure_preassigned_label_piece(uuid,text,text)$r$, $r$where st.sku_id = s.id and st.quantity > 0)$r$, $r$where st.sku_id = s.id and st.branch_id = (select pos_private.require_current_branch_id()) and st.quantity > 0)$r$, 1),
      ($r$public.pos_mint_label_piece(uuid,text)$r$, $r$where st.sku_id = s.id and st.quantity > 0)$r$, $r$where st.sku_id = s.id and st.branch_id = (select pos_private.require_current_branch_id()) and st.quantity > 0)$r$, 1),
      ($r$public.pos_list_market_gold_stock()$r$, $r$join public.pos_inventory_stock st on st.sku_id = s.id and st.quantity > 0
$r$, $r$join public.pos_inventory_stock st on st.sku_id = s.id and st.branch_id = (select pos_private.require_current_branch_id()) and st.quantity > 0
$r$, 1),
      ($r$public.pos_list_product_admin(text,uuid,uuid,uuid,text,text,text,text,integer,integer,text,uuid)$r$, $r$    from public.pos_inventory_stock
  ),$r$, $r$    from public.pos_inventory_stock
    where branch_id = (select pos_private.require_current_branch_id())
  ),$r$, 1),
      ($r$public.pos_list_sku_stock(uuid[])$r$, $r$where p_sku_ids is null or s.sku_id = any(p_sku_ids);$r$, $r$where s.branch_id = (select pos_private.require_current_branch_id())
    and (p_sku_ids is null or s.sku_id = any(p_sku_ids));$r$, 1),
      ($r$pos_private.adjust_stock(text,uuid,integer,text)$r$, $r$    where s.sku_id = p_sku_id
    for update;$r$, $r$    where s.sku_id = p_sku_id and s.branch_id = (select pos_private.require_current_branch_id())
    for update;$r$, 1),
      ($r$pos_private.apply_stock_change(uuid,integer,text,text,text,uuid,text,bigint,text)$r$, $r$  where s.sku_id = p_sku_id
  for update;$r$, $r$  where s.sku_id = p_sku_id and s.branch_id = (select pos_private.require_current_branch_id())
  for update;$r$, 1),
      ($r$pos_private.apply_stock_change(uuid,integer,text,text,text,uuid,text,bigint,text)$r$, $r$  where sku_id = p_sku_id;
end;$r$, $r$  where sku_id = p_sku_id and branch_id = (select pos_private.require_current_branch_id());
end;$r$, 1),
      ($r$pos_private.complete_exchange(uuid,jsonb,jsonb,text,text,text,boolean,text,text,text,uuid)$r$, $r$from public.pos_inventory_stock s where s.sku_id = v_item.sku_id;$r$, $r$from public.pos_inventory_stock s where s.sku_id = v_item.sku_id and s.branch_id = (select pos_private.require_current_branch_id());$r$, 1),
      ($r$pos_private.complete_exchange(uuid,jsonb,jsonb,text,text,text,boolean,text,text,text,uuid)$r$, $r$  from public.pos_inventory_stock s
  where s.sku_id in (
$r$, $r$  from public.pos_inventory_stock s
  where s.branch_id = (select pos_private.require_current_branch_id()) and s.sku_id in (
$r$, 1),
      ($r$pos_private.complete_processing_return(text,jsonb)$r$, $r$    where st.sku_id = v_sku_id
    for update;$r$, $r$    where st.sku_id = v_sku_id and st.branch_id = v_order.branch_id
    for update;$r$, 1),
      ($r$pos_private.complete_processing_return(text,jsonb)$r$, $r$    where sku_id = v_sku_id;
$r$, $r$    where sku_id = v_sku_id and branch_id = v_order.branch_id;
$r$, 1),
      ($r$pos_private.complete_sale(text,text,text,text,jsonb,uuid,text,bigint,date,jsonb,uuid,timestamp with time zone,jsonb,jsonb)$r$, $r$    where s.sku_id = any(v_sku_ids)
    order by s.sku_id
    for update;$r$, $r$    where s.sku_id = any(v_sku_ids) and s.branch_id = (select pos_private.require_current_branch_id())
    order by s.sku_id
    for update;$r$, 1),
      ($r$pos_private.complete_sale(text,text,text,text,jsonb,uuid,text,bigint,date,jsonb,uuid,timestamp with time zone,jsonb,jsonb)$r$, $r$select quantity into v_stock from public.pos_inventory_stock where sku_id = v_item.sku_id;$r$, $r$select quantity into v_stock from public.pos_inventory_stock where sku_id = v_item.sku_id and branch_id = (select pos_private.require_current_branch_id());$r$, 2),
      ($r$pos_private.compute_gold_unit(public.pos_skus)$r$, $r$      where st.sku_id = p_sku.id;$r$, $r$      where st.sku_id = p_sku.id and st.branch_id = (select pos_private.require_current_branch_id());$r$, 1),
      ($r$pos_private.create_processing_out(jsonb,text)$r$, $r$insert into public.pos_processing_orders (gc_no, status, note, actor_email)
  values (v_gc_no, 'OPEN', v_note, v_actor)$r$, $r$insert into public.pos_processing_orders (branch_id, gc_no, status, note, actor_email)
  values ((select pos_private.require_current_branch_id()), v_gc_no, 'OPEN', v_note, v_actor)$r$, 1),
      ($r$pos_private.create_processing_out(jsonb,text)$r$, $r$    where st.sku_id = v_sku_id
    for update;$r$, $r$    where st.sku_id = v_sku_id and st.branch_id = (select pos_private.require_current_branch_id())
    for update;$r$, 1),
      ($r$pos_private.create_processing_out(jsonb,text)$r$, $r$    where sku_id = v_sku_id;
$r$, $r$    where sku_id = v_sku_id and branch_id = (select pos_private.require_current_branch_id());
$r$, 1),
      ($r$pos_private.create_stock_count(text,text,text,text)$r$, $r$join public.pos_inventory_stock st on st.sku_id = s.id
$r$, $r$join public.pos_inventory_stock st on st.sku_id = s.id and st.branch_id = (select pos_private.require_current_branch_id())
$r$, 1),
      ($r$pos_private.employee_sale_confirm_gold(uuid)$r$, $r$  where s.sku_id in (select si.sku_id from public.pos_sale_items si where si.sale_id = p_sale_id)
$r$, $r$  where s.branch_id = (select pos_private.require_current_branch_id())
    and s.sku_id in (select si.sku_id from public.pos_sale_items si where si.sale_id = p_sale_id)
$r$, 1),
      ($r$pos_private.get_dashboard()$r$, $r$into v_stock_qty from public.pos_inventory_stock;$r$, $r$into v_stock_qty from public.pos_inventory_stock where branch_id = (select pos_private.require_current_branch_id());$r$, 1),
      ($r$pos_private.refresh_backorder_availability(uuid)$r$, $r$si.qty_delivered, si.item_status
    from public.pos_sale_items si$r$, $r$si.qty_delivered, si.item_status, s.branch_id
    from public.pos_sale_items si$r$, 1),
      ($r$pos_private.refresh_backorder_availability(uuid)$r$, $r$    where sku_id = v_row.sku_id;
$r$, $r$    where sku_id = v_row.sku_id and branch_id = v_row.branch_id;
$r$, 1),
      ($r$pos_private.void_buy(uuid,text,text)$r$, $r$      where s.sku_id = v_item.sku_id
      for update;$r$, $r$      where s.sku_id = v_item.sku_id and s.branch_id = (select pos_private.require_current_branch_id())
      for update;$r$, 1),
      ($r$pos_private.void_processing_order(text,text)$r$, $r$    where st.sku_id = v_line.sku_id
    for update;$r$, $r$    where st.sku_id = v_line.sku_id and st.branch_id = v_order.branch_id
    for update;$r$, 1),
      ($r$pos_private.void_processing_order(text,text)$r$, $r$    where sku_id = v_line.sku_id;
$r$, $r$    where sku_id = v_line.sku_id and branch_id = v_order.branch_id;
$r$, 1)
    ) as t(fn, old_text, new_text, expected)
  loop
    if r.fn <> v_fn then
      if v_fn <> '' then
        execute v_new;
      end if;
      v_fn := r.fn;
      v_def := pg_get_functiondef(r.fn::regprocedure);
      v_new := v_def;
    end if;

    v_cnt := (length(v_new) - length(replace(v_new, r.old_text, ''))) / length(r.old_text);
    if v_cnt <> r.expected then
      raise exception 'P22 lô 2: % — đoạn cần sửa khớp % lần (cần %): %', r.fn, v_cnt, r.expected, left(r.old_text, 80);
    end if;
    v_new := replace(v_new, r.old_text, r.new_text);
  end loop;

  if v_fn <> '' then
    execute v_new;
  end if;
end $do$;

-- 2) Hậu kiểm: mọi câu lệnh chạm pos_inventory_stock trong public / pos_private đều có branch_id.
do $$
declare
  v_left text;
begin
  select string_agg(distinct p.oid::regprocedure::text, ', ')
  into v_left
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  cross join lateral regexp_split_to_table(pg_get_functiondef(p.oid), ';') as s(stmt)
  where p.prokind = 'f'
    and n.nspname in ('public', 'pos_private')
    and s.stmt ~ 'pos_inventory_stock\M'
    and s.stmt !~ 'branch_id';
  if v_left is not null then
    raise exception 'P22 lô 2: còn câu lệnh tồn kho chưa lọc cơ sở: %', v_left;
  end if;
end $$;
