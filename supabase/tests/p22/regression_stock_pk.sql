-- P22 lô 6 — hồi quy PK tồn (branch_id, sku_id). Kết thúc raise 'P22_LOT6_OK …' để rollback.
do $$
declare
  v_main constant uuid := pos_private.main_branch_id();
  v_cs2 uuid;
  v_sku uuid;
  v_qty bigint;
  v_staff constant text := 'buithihoa@gmail.com';
  v_seen int;
  v_report text := '';
begin
  select id into v_cs2 from public.pos_branches where code = 'CS2';
  select sku_id, quantity into v_sku, v_qty
  from public.pos_inventory_stock
  where branch_id = v_main and quantity > 0
  order by sku_id
  limit 1;

  insert into public.pos_inventory_stock (sku_id, branch_id, quantity)
  values (v_sku, v_cs2, 7);

  if (select quantity from public.pos_inventory_stock where sku_id = v_sku and branch_id = v_main) <> v_qty then
    raise exception 'P22_LOT6_FAIL T1 tồn Cơ sở chính đổi khi thêm dòng CS2';
  end if;
  v_report := v_report || 'T1 ';

  perform set_config('request.jwt.claims',
    json_build_object('email', v_staff, 'role', 'authenticated')::text, true);
  set local role authenticated;
  select count(*) into v_seen
  from public.pos_inventory_stock
  where sku_id = v_sku and branch_id = v_cs2;
  if v_seen <> 0 then
    raise exception 'P22_LOT6_FAIL T2 STAFF Cơ sở chính thấy tồn CS2';
  end if;
  select count(*) into v_seen
  from public.pos_inventory_stock
  where sku_id = v_sku and branch_id = v_main;
  if v_seen <> 1 then
    raise exception 'P22_LOT6_FAIL T2 STAFF không thấy tồn Cơ sở chính';
  end if;
  reset role;
  v_report := v_report || 'T2 ';

  if pos_private.multi_branch_ready() then
    raise exception 'P22_LOT6_FAIL T3 multi_branch_ready đã bật';
  end if;
  v_report := v_report || 'T3 ';

  raise exception 'P22_LOT6_OK %', v_report;
end $$;
