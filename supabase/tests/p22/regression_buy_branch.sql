-- P22 lô 3c — hồi quy mua vào / nhập / NCC theo cơ sở.
-- Chạy trong transaction; kết thúc bằng raise 'P22_LOT3C_OK …' để rollback.
do $$
declare
  v_main constant uuid := pos_private.main_branch_id();
  v_cs2 uuid;
  v_cs2_name text;
  v_admin constant text := 'tuananh18101@gmail.com';
  v_sid constant uuid := gen_random_uuid();
  v_staff text;
  v_buy uuid;
  v_buy_no text;
  v_receipt uuid;
  v_supplier uuid;
  v_supplier_name text;
  v_json jsonb;
  v_err text;
  v_expect text;
  v_seen boolean;
  v_report text := '';
begin
  select id, name into v_cs2, v_cs2_name from public.pos_branches where code = 'CS2';
  v_expect := format('Chứng từ thuộc %s, xử lý tại cơ sở đó.', v_cs2_name);
  select lower(email) into v_staff
  from public.pos_staff
  where role = 'STAFF' and is_active and branch_id = v_main and email is not null
  limit 1;

  select id, buy_no into v_buy, v_buy_no
  from public.pos_buys
  where status = 'COMPLETED' and branch_id = v_main
  order by created_at desc
  limit 1;
  select id into v_receipt
  from public.pos_purchase_receipts
  where branch_id = v_main
  order by created_at desc
  limit 1;
  select id, name into v_supplier, v_supplier_name
  from public.pos_suppliers
  where branch_id = v_main
  order by created_at desc
  limit 1;

  if v_buy is null or v_receipt is null or v_supplier is null or v_staff is null then
    raise exception 'P22_LOT3C_FAIL thiếu dữ liệu gốc để hồi quy';
  end if;

  insert into public.pos_login_otp_verified (session_id, email) values (v_sid, v_admin);
  perform set_config('request.jwt.claims',
    json_build_object('email', v_admin, 'role', 'authenticated', 'session_id', v_sid)::text, true);

  -- T1: Cơ sở chính vẫn đọc được phiếu mua và danh sách NCC của mình.
  v_json := public.pos_get_buy(v_buy);
  if v_json is null then
    raise exception 'P22_LOT3C_FAIL T1 pos_get_buy Cơ sở chính';
  end if;
  v_json := public.pos_list_suppliers();
  select exists (
    select 1 from jsonb_array_elements(v_json) e where e->>'id' = v_supplier::text
  ) into v_seen;
  if not v_seen then
    raise exception 'P22_LOT3C_FAIL T1 danh sách NCC Cơ sở chính';
  end if;
  v_report := v_report || 'T1 ';

  -- Giả lập chứng từ CS2 trong transaction.
  update public.pos_buys set branch_id = v_cs2 where id = v_buy;
  update public.pos_purchase_receipts set branch_id = v_cs2 where id = v_receipt;
  update public.pos_suppliers set branch_id = v_cs2 where id = v_supplier;

  -- T2: ADMIN đang làm việc ở Cơ sở chính vẫn xem được theo id, nhưng không xử lý.
  v_json := public.pos_get_buy(v_buy);
  if v_json is null then
    raise exception 'P22_LOT3C_FAIL T2 ADMIN không xem được phiếu CS2';
  end if;
  begin
    perform public.pos_start_buy_melting(v_buy, gen_random_uuid()::text);
    raise exception 'P22_LOT3C_FAIL T2 ADMIN xử lý được phiếu CS2';
  exception when others then
    get stacked diagnostics v_err = message_text;
    if v_err <> v_expect then
      raise exception 'P22_LOT3C_FAIL T2 lỗi không đúng: %', v_err;
    end if;
  end;
  v_report := v_report || 'T2 ';

  -- T3: danh sách Cơ sở chính không còn phiếu / NCC đã chuyển sang CS2.
  v_json := public.pos_list_buys(50, 0, null, v_buy_no);
  select exists (
    select 1 from jsonb_array_elements(v_json) e where e->>'id' = v_buy::text
  ) into v_seen;
  if v_seen then
    raise exception 'P22_LOT3C_FAIL T3 danh sách mua vẫn thấy phiếu CS2';
  end if;
  v_json := public.pos_list_suppliers();
  select exists (
    select 1 from jsonb_array_elements(v_json) e where e->>'id' = v_supplier::text
  ) into v_seen;
  if v_seen then
    raise exception 'P22_LOT3C_FAIL T3 danh sách NCC vẫn thấy NCC CS2';
  end if;
  v_report := v_report || 'T3 ';

  -- T4: NV Cơ sở chính không xem được phiếu CS2.
  perform set_config('request.jwt.claims',
    json_build_object('email', v_staff, 'role', 'authenticated', 'session_id', v_sid)::text, true);
  begin
    perform public.pos_get_buy(v_buy);
    raise exception 'P22_LOT3C_FAIL T4 NV xem được phiếu CS2';
  exception when others then
    get stacked diagnostics v_err = message_text;
    if v_err not like 'Chứng từ thuộc %' then
      raise exception 'P22_LOT3C_FAIL T4 lỗi không đúng: %', v_err;
    end if;
  end;
  v_report := v_report || 'T4 ';

  -- T5: NCC trùng tên được tạo riêng theo cơ sở (chỉ trong transaction).
  perform set_config('request.jwt.claims',
    json_build_object('email', v_admin, 'role', 'authenticated', 'session_id', v_sid)::text, true);
  if pos_private.ensure_supplier(v_supplier_name) = v_supplier then
    raise exception 'P22_LOT3C_FAIL T5 Cơ sở chính lấy nhầm NCC CS2';
  end if;
  v_report := v_report || 'T5 ';

  raise exception 'P22_LOT3C_OK %', v_report;
end $$;
