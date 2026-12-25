-- P22 lô 2 — hồi quy lọc tồn kho theo cơ sở. ECO0692_ANHNT - P22 - 25/12/2026
-- Chạy trong transaction rollback (dry-run) hoặc sau khi áp lô 2. Không gọi RPC dùng sequence chứng từ.
-- Cơ sở phụ chỉ được giả lập trong transaction này (gán working_branch_id trực tiếp, bỏ qua cổng multi_branch_ready).
-- Kết thúc bằng raise exception 'P22_LOT2_OK …' → mọi thay đổi bị rollback.
do $$
declare
  v_main constant uuid := pos_private.main_branch_id();
  v_cs2 uuid;
  v_admin constant text := 'tuananh18101@gmail.com';
  v_sid constant uuid := gen_random_uuid();
  v_main_rows bigint;
  v_main_qty bigint;
  v_sku uuid;
  v_main_sku uuid;
  v_json jsonb;
  v_qty int;
  v_err text;
  v_report text := '';
begin
  select id into v_cs2 from public.pos_branches where code = 'CS2';
  select count(*), coalesce(sum(quantity), 0) into v_main_rows, v_main_qty
  from public.pos_inventory_stock where branch_id = v_main;

  insert into public.pos_login_otp_verified (session_id, email) values (v_sid, v_admin);
  perform set_config('request.jwt.claims',
    json_build_object('email', v_admin, 'role', 'authenticated', 'session_id', v_sid)::text, true);

  -- T1: Cơ sở chính — danh sách tồn và dashboard khớp tồn Cơ sở chính.
  v_json := public.pos_list_sku_stock(null);
  if jsonb_array_length(v_json->'items') <> v_main_rows then
    raise exception 'T1 FAIL: list_sku_stock % dòng, cần %', jsonb_array_length(v_json->'items'), v_main_rows;
  end if;
  v_json := public.pos_get_dashboard();
  if (v_json::text) is null then raise exception 'T1 FAIL: dashboard null'; end if;
  v_report := v_report || 'T1 ok; ';

  -- T2: các RPC đọc tồn chạy được ở Cơ sở chính.
  perform public.pos_cashflow_overview();
  perform public.pos_cashflow_capital_by_group();
  perform public.pos_list_market_gold_stock();
  perform public.pos_list_product_admin();
  perform public.pos_employee_gold_list_stock(null);
  perform public.pos_employee_gold_search_skus('', 5);
  perform pos_private.refresh_backorder_availability(null);
  v_report := v_report || 'T2 ok; ';

  -- T3: giả lập tồn ở CS2 cho SKU chưa có dòng tồn nào (PK (sku_id) còn tới lô 6).
  select s.id into v_sku
  from public.pos_skus s
  where not exists (select 1 from public.pos_inventory_stock st where st.sku_id = s.id)
  limit 1;
  if v_sku is null then raise exception 'T3 SKIP: không có SKU trống để giả lập'; end if;
  insert into public.pos_inventory_stock (branch_id, sku_id, quantity, updated_at)
  values (v_cs2, v_sku, 5, now());

  -- Cơ sở chính không thấy tồn CS2.
  v_json := public.pos_list_sku_stock(array[v_sku]);
  if jsonb_array_length(v_json->'items') <> 0 then raise exception 'T3 FAIL: Cơ sở chính thấy tồn CS2'; end if;
  begin
    perform pos_private.apply_stock_change(v_sku, -1, 'STOCK_ADJUSTMENT_OUT', 'p22 lot2 test', 'ADJUSTMENT', gen_random_uuid(), v_admin);
    raise exception 'T3 FAIL: Cơ sở chính trừ được tồn CS2';
  exception when raise_exception then
    get stacked diagnostics v_err = message_text;
    if v_err <> 'SKU chưa có sổ tồn kho' then raise exception 'T3 FAIL: %', v_err; end if;
  end;
  v_report := v_report || 'T3 ok; ';

  -- T4: admin làm việc ở CS2 → chỉ thấy / trừ tồn CS2.
  update public.pos_staff set working_branch_id = v_cs2 where lower(email) = v_admin;
  if pos_private.require_current_branch_id() <> v_cs2 then raise exception 'T4 FAIL: cơ sở hiện tại không phải CS2'; end if;
  v_json := public.pos_list_sku_stock(null);
  if jsonb_array_length(v_json->'items') <> 1 or (v_json->'items'->0->>'quantity')::int <> 5 then
    raise exception 'T4 FAIL: CS2 thấy %', v_json;
  end if;
  perform pos_private.apply_stock_change(v_sku, -2, 'STOCK_ADJUSTMENT_OUT', 'p22 lot2 test', 'ADJUSTMENT', gen_random_uuid(), v_admin);
  select quantity into v_qty from public.pos_inventory_stock where branch_id = v_cs2 and sku_id = v_sku;
  if v_qty <> 3 then raise exception 'T4 FAIL: tồn CS2 sau trừ = %', v_qty; end if;

  select sku_id into v_main_sku from public.pos_inventory_stock where branch_id = v_main and quantity > 0 limit 1;
  begin
    perform pos_private.apply_stock_change(v_main_sku, -1, 'STOCK_ADJUSTMENT_OUT', 'p22 lot2 test', 'ADJUSTMENT', gen_random_uuid(), v_admin);
    raise exception 'T4 FAIL: CS2 trừ được tồn Cơ sở chính';
  exception when raise_exception then
    get stacked diagnostics v_err = message_text;
    if v_err <> 'SKU chưa có sổ tồn kho' then raise exception 'T4 FAIL: %', v_err; end if;
  end;
  perform public.pos_get_dashboard();
  perform public.pos_list_product_admin();
  v_report := v_report || 'T4 ok; ';

  -- T5: tồn Cơ sở chính không đổi.
  update public.pos_staff set working_branch_id = null where lower(email) = v_admin;
  if (select count(*) from public.pos_inventory_stock where branch_id = v_main) <> v_main_rows
     or (select coalesce(sum(quantity), 0) from public.pos_inventory_stock where branch_id = v_main) <> v_main_qty then
    raise exception 'T5 FAIL: tồn Cơ sở chính thay đổi';
  end if;
  v_report := v_report || 'T5 ok; ';

  -- T6: email lạ → không đọc được tồn.
  perform set_config('request.jwt.claims', json_build_object('email', 'p22-unknown@example.invalid', 'role', 'authenticated')::text, true);
  begin
    perform public.pos_list_sku_stock(null);
    raise exception 'T6 FAIL: email lạ đọc được tồn';
  exception when insufficient_privilege then
    v_report := v_report || 'T6 ok; ';
  end;

  -- T7: trigger Website (lưu sản phẩm) vẫn chạy khi không có người dùng POS.
  perform set_config('request.jwt.claims', '', true);
  update public.products set name = name
  where id::text = (select catalog_product_id::text from public.pos_skus where catalog_product_id is not null limit 1);
  v_report := v_report || 'T7 ok';

  raise exception 'P22_LOT2_OK %', v_report;
end $$;
