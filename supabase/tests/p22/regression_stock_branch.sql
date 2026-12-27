-- P22 — hồi quy khóa tồn (cơ sở, SKU). Chạy trong transaction rollback (dry-run) hoặc sau khi áp lô 1.
-- Không gọi RPC dùng sequence chứng từ (bán / mua / bán đổi) để không đốt số chứng từ thật.
-- Kết thúc bằng raise exception 'P22_REGRESSION_OK …' → mọi thay đổi bị rollback.
do $$
declare
  v_main constant uuid := pos_private.main_branch_id();
  v_admin constant text := 'tuananh18101@gmail.com';
  v_staff text;
  v_sku uuid;
  v_new_sku uuid;
  v_product_id text;
  v_rows int;
  v_branch uuid;
  v_err text;
  v_stock_before bigint;
  v_stock_after bigint;
  v_report text := '';
begin
  select count(*) into v_stock_before from public.pos_inventory_stock;

  -- T1: arbiter (branch_id, sku_id) hợp lệ, trùng → không chèn.
  select sku_id into v_sku from public.pos_inventory_stock limit 1;
  insert into public.pos_inventory_stock (branch_id, sku_id, quantity, updated_at)
  values (v_main, v_sku, 0, now())
  on conflict (branch_id, sku_id) do nothing;
  get diagnostics v_rows = row_count;
  if v_rows <> 0 then raise exception 'T1 FAIL: chèn trùng (branch, sku)'; end if;
  v_report := v_report || 'T1 ok; ';

  -- T2: admin → Cơ sở chính.
  perform set_config('request.jwt.claims', json_build_object('email', v_admin, 'role', 'authenticated')::text, true);
  v_branch := pos_private.require_current_branch_id();
  if v_branch <> v_main then raise exception 'T2 FAIL: admin branch %', v_branch; end if;
  v_report := v_report || 'T2 ok; ';

  -- T3: STAFF đang hoạt động → Cơ sở chính.
  select email into v_staff from public.pos_staff where role = 'STAFF' and is_active limit 1;
  perform set_config('request.jwt.claims', json_build_object('email', v_staff, 'role', 'authenticated')::text, true);
  v_branch := pos_private.require_current_branch_id();
  if v_branch <> v_main then raise exception 'T3 FAIL: staff branch %', v_branch; end if;
  v_report := v_report || 'T3 ok; ';

  -- T4: email lạ → chặn 42501, không rơi về Cơ sở chính.
  perform set_config('request.jwt.claims', json_build_object('email', 'p22-unknown@example.invalid', 'role', 'authenticated')::text, true);
  begin
    v_branch := pos_private.require_current_branch_id();
    raise exception 'T4 FAIL: email lạ vẫn có cơ sở %', v_branch;
  exception when insufficient_privilege then
    v_report := v_report || 'T4 ok; ';
  end;

  -- T5: ensure_market_gold_sku (đường mua vàng thị trường) tạo dòng tồn đúng Cơ sở chính.
  perform set_config('request.jwt.claims', json_build_object('email', v_admin, 'role', 'authenticated')::text, true);
  v_new_sku := pos_private.ensure_market_gold_sku('P22 regression', 'N/A', '', 1, null);
  select branch_id into v_branch from public.pos_inventory_stock where sku_id = v_new_sku;
  if v_branch is distinct from v_main then raise exception 'T5 FAIL: dòng tồn mới ở %', v_branch; end if;
  v_report := v_report || 'T5 ok; ';

  -- T6: trigger Website (lưu sản phẩm) chạy được với arbiter mới.
  select s.catalog_product_id::text into v_product_id
  from public.pos_skus s
  where s.catalog_product_id is not null
  limit 1;
  perform set_config('request.jwt.claims', '', true);
  begin
    update public.products set name = name where id::text = v_product_id;
    get diagnostics v_rows = row_count;
    if v_rows <> 1 then raise exception 'T6 FAIL: không tìm thấy sản phẩm %', v_product_id; end if;
  exception when others then
    get stacked diagnostics v_err = message_text;
    raise exception 'T6 FAIL: trigger Website lỗi: %', v_err;
  end;
  v_report := v_report || 'T6 ok; ';

  -- T7: không đổi số dòng tồn ngoài dòng của SKU T5.
  select count(*) into v_stock_after from public.pos_inventory_stock;
  if v_stock_after <> v_stock_before + 1 then
    raise exception 'T7 FAIL: số dòng tồn % → %', v_stock_before, v_stock_after;
  end if;
  v_report := v_report || 'T7 ok';

  raise exception 'P22_REGRESSION_OK %', v_report;
end $$;
