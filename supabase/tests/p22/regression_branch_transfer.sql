-- P22 Giai đoạn 3 — hồi quy luân chuyển. Kết thúc raise 'P22_XFER_OK …' để rollback.
-- Không gọi next_doc_no Cơ sở chính. Không bật multi_branch_ready().
do $$
declare
  v_main constant uuid := pos_private.main_branch_id();
  v_cs2 uuid;
  v_sku uuid;
  v_main_qty integer;
  v_bm constant text := 'quanlycoso2@gmail.com';
  v_staff constant text := 'nhanviencoso2@gmail.com';
  v_doc jsonb;
  v_id uuid;
  v_qty integer;
  v_report text := '';
begin
  if pos_private.multi_branch_ready() then
    raise exception 'P22_XFER_FAIL cờ vận hành đã bật';
  end if;

  select id into v_cs2 from public.pos_branches where code = 'CS2';

  select s.sku_id, s.quantity into v_sku, v_main_qty
  from public.pos_inventory_stock s
  where s.branch_id = v_main
    and s.quantity >= 2
    and not exists (
      select 1 from public.pos_inventory_units u
      where u.sku_id = s.sku_id and u.status = 'IN_STOCK'
    )
  order by s.sku_id
  limit 1;

  if v_sku is null then
    raise exception 'P22_XFER_FAIL không có mã tồn không MSP để thử';
  end if;

  insert into public.pos_inventory_stock (sku_id, branch_id, quantity)
  values (v_sku, v_cs2, 3);

  update public.pos_staff set is_active = true where email in (v_bm, v_staff);

  perform set_config('request.jwt.claims',
    json_build_object('email', v_bm, 'role', 'authenticated')::text, true);
  set local role authenticated;

  if not public.tlkv_has_pos_access() then
    raise exception 'P22_XFER_FAIL T1 BRANCH_MANAGER chưa có quyền POS';
  end if;
  v_report := v_report || 'T1 ';

  v_doc := public.pos_create_branch_transfer(
    v_main,
    jsonb_build_array(jsonb_build_object('sku_id', v_sku, 'quantity', 1)),
    'P22 regression'
  );
  v_id := (v_doc->>'id')::uuid;
  if v_doc->>'doc_no' not like 'CS2-LC%' or v_doc->>'status' <> 'IN_TRANSIT' then
    raise exception 'P22_XFER_FAIL T2 số phiếu hoặc trạng thái sai %', v_doc;
  end if;

  reset role;
  select quantity into v_qty from public.pos_inventory_stock where sku_id = v_sku and branch_id = v_cs2;
  if v_qty <> 2 then
    raise exception 'P22_XFER_FAIL T2 tồn CS2 sau xuất = %', v_qty;
  end if;
  if (select quantity from public.pos_inventory_stock where sku_id = v_sku and branch_id = v_main) <> v_main_qty then
    raise exception 'P22_XFER_FAIL T2 tồn Cơ sở chính đổi khi hàng đang vận chuyển';
  end if;
  v_report := v_report || 'T2 ';

  perform set_config('request.jwt.claims',
    json_build_object('email', v_bm, 'role', 'authenticated')::text, true);
  set local role authenticated;
  v_doc := public.pos_cancel_branch_transfer(v_id);
  if v_doc->>'status' <> 'CANCELLED' then
    raise exception 'P22_XFER_FAIL T3 hủy không thành công';
  end if;
  reset role;
  select quantity into v_qty from public.pos_inventory_stock where sku_id = v_sku and branch_id = v_cs2;
  if v_qty <> 3 then
    raise exception 'P22_XFER_FAIL T3 hủy không hoàn tồn CS2';
  end if;
  v_report := v_report || 'T3 ';

  perform set_config('request.jwt.claims',
    json_build_object('email', v_staff, 'role', 'authenticated')::text, true);
  set local role authenticated;
  begin
    perform public.pos_create_branch_transfer(
      v_main,
      jsonb_build_array(jsonb_build_object('sku_id', v_sku, 'quantity', 1)),
      'STAFF'
    );
    raise exception 'P22_XFER_FAIL T4 STAFF tạo được phiếu luân chuyển';
  exception
    when others then
      if sqlerrm like 'P22_XFER_FAIL%' then raise; end if;
  end;
  v_report := v_report || 'T4 ';

  raise exception 'P22_XFER_OK %', v_report;
end $$;
