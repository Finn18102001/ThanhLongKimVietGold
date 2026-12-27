-- P22 lô 3e — hồi quy quỹ vàng NV theo cơ sở.
-- Chạy trong transaction; kết thúc bằng raise 'P22_LOT3E_OK …' để rollback.
do $$
declare
  v_main constant uuid := pos_private.main_branch_id();
  v_cs2 uuid;
  v_admin constant text := 'tuananh18101@gmail.com';
  v_sid constant uuid := gen_random_uuid();
  v_staff text;
  v_account uuid;
  v_json jsonb;
  v_err text;
  v_seen boolean;
  v_report text := '';
begin
  select id into v_cs2 from public.pos_branches where code = 'CS2';
  select lower(email) into v_staff
  from public.pos_staff
  where role = 'STAFF' and is_active and branch_id = v_main and email is not null
  limit 1;
  select id into v_account
  from public.pos_employee_gold_accounts
  where branch_id = v_main and kind = 'STAFF' and is_active
  order by created_at desc
  limit 1;

  if v_account is null or v_staff is null then
    raise exception 'P22_LOT3E_FAIL thiếu dữ liệu gốc để hồi quy';
  end if;

  insert into public.pos_login_otp_verified (session_id, email) values (v_sid, v_admin);
  perform set_config('request.jwt.claims',
    json_build_object('email', v_admin, 'role', 'authenticated', 'session_id', v_sid)::text, true);

  -- T1: Cơ sở chính vẫn liệt kê quỹ vàng và đọc sổ.
  v_json := public.pos_employee_gold_list_accounts();
  select exists (
    select 1 from jsonb_array_elements(coalesce(v_json->'items', '[]'::jsonb)) e
    where e->>'id' = v_account::text
  ) into v_seen;
  if not v_seen then
    raise exception 'P22_LOT3E_FAIL T1 danh sách quỹ vàng Cơ sở chính';
  end if;
  v_json := public.pos_employee_gold_list_ledger(v_account, 10, 0);
  if v_json is null then
    raise exception 'P22_LOT3E_FAIL T1 sổ quỹ vàng Cơ sở chính';
  end if;
  v_report := v_report || 'T1 ';

  update public.pos_employee_gold_accounts set branch_id = v_cs2 where id = v_account;

  -- T2: danh sách Cơ sở chính không còn quỹ đã chuyển CS2.
  v_json := public.pos_employee_gold_list_accounts();
  select exists (
    select 1 from jsonb_array_elements(coalesce(v_json->'items', '[]'::jsonb)) e
    where e->>'id' = v_account::text
  ) into v_seen;
  if v_seen then
    raise exception 'P22_LOT3E_FAIL T2 danh sách vẫn thấy quỹ CS2';
  end if;
  v_report := v_report || 'T2 ';

  -- T3: ADMIN Cơ sở chính không kiểm kê quỹ CS2.
  begin
    perform public.pos_employee_gold_submit_count(v_account, 'p22-lot3e', '[{"skuId":"00000000-0000-0000-0000-000000000001","quantity":1}]'::jsonb);
    raise exception 'P22_LOT3E_FAIL T3 ADMIN kiểm kê được quỹ CS2';
  exception when others then
    get stacked diagnostics v_err = message_text;
    if v_err like 'P22_LOT3E_FAIL%' then
      raise;
    end if;
    if v_err not like 'Chứng từ thuộc %' and v_err <> 'Forbidden' then
      raise exception 'P22_LOT3E_FAIL T3 lỗi không đúng: %', v_err;
    end if;
  end;
  v_report := v_report || 'T3 ';

  -- T4: NV Cơ sở chính không sở hữu quỹ CS2.
  perform set_config('request.jwt.claims',
    json_build_object('email', v_staff, 'role', 'authenticated', 'session_id', v_sid)::text, true);
  if pos_private.employee_gold_owns_account(v_account) then
    raise exception 'P22_LOT3E_FAIL T4 NV vẫn sở hữu quỹ CS2';
  end if;
  v_report := v_report || 'T4 ';

  raise exception 'P22_LOT3E_OK %', v_report;
end $$;
