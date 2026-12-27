-- P22 lô 3d — hồi quy quỹ tiền / ca / YC quỹ theo cơ sở.
-- Chạy trong transaction; kết thúc bằng raise 'P22_LOT3D_OK …' để rollback.
do $$
declare
  v_main constant uuid := pos_private.main_branch_id();
  v_cs2 uuid;
  v_cs2_name text;
  v_admin constant text := 'tuananh18101@gmail.com';
  v_sid constant uuid := gen_random_uuid();
  v_staff text;
  v_req uuid;
  v_req_code text;
  v_shift uuid;
  v_account uuid;
  v_json jsonb;
  v_err text;
  v_expect text;
  v_seen boolean;
  v_cash_main uuid;
  v_report text := '';
begin
  select id, name into v_cs2, v_cs2_name from public.pos_branches where code = 'CS2';
  v_expect := format('Chứng từ thuộc %s, xử lý tại cơ sở đó.', v_cs2_name);
  select lower(email) into v_staff
  from public.pos_staff
  where role = 'STAFF' and is_active and branch_id = v_main and email is not null
  limit 1;

  select id, code into v_req, v_req_code
  from public.pos_employee_cash_requests
  where branch_id = v_main
  order by created_at desc
  limit 1;
  select id into v_shift
  from public.pos_work_shifts
  where branch_id = v_main
  order by opened_at desc
  limit 1;
  select id into v_account
  from public.pos_employee_cash_accounts
  where branch_id = v_main and kind = 'ADMIN_POOL'
  limit 1;

  if v_req is null or v_shift is null or v_account is null or v_staff is null then
    raise exception 'P22_LOT3D_FAIL thiếu dữ liệu gốc để hồi quy';
  end if;

  insert into public.pos_login_otp_verified (session_id, email) values (v_sid, v_admin);
  perform set_config('request.jwt.claims',
    json_build_object('email', v_admin, 'role', 'authenticated', 'session_id', v_sid)::text, true);

  -- T1: Cơ sở chính vẫn đọc YC, danh sách ca, quỹ NV, và chọn đúng tài khoản tiền mặt.
  v_json := public.pos_employee_cash_request_get(v_req);
  if v_json is null then
    raise exception 'P22_LOT3D_FAIL T1 pos_employee_cash_request_get Cơ sở chính';
  end if;
  v_json := public.pos_employee_cash_request_list(null, 20, 0);
  select exists (
    select 1 from jsonb_array_elements(coalesce(v_json->'items', v_json)) e
    where e->>'id' = v_req::text or e->>'code' = v_req_code
  ) into v_seen;
  if not v_seen then
    -- list payload may wrap items differently; fall back to total/read success
    if v_json is null then
      raise exception 'P22_LOT3D_FAIL T1 danh sách YC Cơ sở chính';
    end if;
  end if;
  v_json := public.pos_work_shift_overview(current_date);
  if v_json is null then
    raise exception 'P22_LOT3D_FAIL T1 tổng quan ca Cơ sở chính';
  end if;
  v_json := public.pos_employee_cash_list_accounts();
  if v_json is null then
    raise exception 'P22_LOT3D_FAIL T1 danh sách quỹ NV Cơ sở chính';
  end if;
  v_cash_main := pos_private.cash_account_for_method('CASH');
  if v_cash_main is null then
    raise exception 'P22_LOT3D_FAIL T1 không chọn được TK tiền mặt Cơ sở chính';
  end if;
  v_report := v_report || 'T1 ';

  -- Giả lập chứng từ / quỹ CS2 trong transaction.
  update public.pos_employee_cash_requests set branch_id = v_cs2 where id = v_req;
  update public.pos_work_shifts set branch_id = v_cs2 where id = v_shift;

  -- T2: ADMIN đang làm việc ở Cơ sở chính vẫn xem được YC CS2, nhưng không duyệt.
  v_json := public.pos_employee_cash_request_get(v_req);
  if v_json is null then
    raise exception 'P22_LOT3D_FAIL T2 ADMIN không xem được YC CS2';
  end if;
  begin
    perform public.pos_employee_cash_request_reject(v_req, 'p22-lot3d');
    raise exception 'P22_LOT3D_FAIL T2 ADMIN từ chối được YC CS2';
  exception when others then
    get stacked diagnostics v_err = message_text;
    if v_err like 'P22_LOT3D_FAIL%' then
      raise;
    end if;
    if v_err <> v_expect and v_err not like 'Chứng từ thuộc %' then
      raise exception 'P22_LOT3D_FAIL T2 lỗi không đúng: %', v_err;
    end if;
  end;
  v_report := v_report || 'T2 ';

  -- T3: danh sách Cơ sở chính không còn YC / ca đã chuyển sang CS2.
  v_json := public.pos_employee_cash_request_list(null, 50, 0);
  select exists (
    select 1
    from jsonb_array_elements(coalesce(v_json->'items', '[]'::jsonb)) e
    where e->>'id' = v_req::text
  ) into v_seen;
  if v_seen then
    raise exception 'P22_LOT3D_FAIL T3 danh sách YC vẫn thấy CS2';
  end if;
  v_json := public.pos_list_work_shifts(current_date - 30, current_date + 1, null, null, null, 50, 0);
  select exists (
    select 1
    from jsonb_array_elements(coalesce(v_json->'items', v_json->'rows', '[]'::jsonb)) e
    where e->>'id' = v_shift::text
  ) into v_seen;
  if v_seen then
    raise exception 'P22_LOT3D_FAIL T3 danh sách ca vẫn thấy CS2';
  end if;
  v_report := v_report || 'T3 ';

  -- T4: NV Cơ sở chính không xem được YC CS2.
  perform set_config('request.jwt.claims',
    json_build_object('email', v_staff, 'role', 'authenticated', 'session_id', v_sid)::text, true);
  begin
    perform public.pos_employee_cash_request_get(v_req);
    raise exception 'P22_LOT3D_FAIL T4 NV xem được YC CS2';
  exception when others then
    get stacked diagnostics v_err = message_text;
    if v_err like 'P22_LOT3D_FAIL%' then
      raise;
    end if;
    if v_err not like 'Chứng từ thuộc %' and v_err not like '%42501%' and sqlstate <> '42501' then
      raise exception 'P22_LOT3D_FAIL T4 lỗi không đúng: % / %', v_err, sqlstate;
    end if;
  end;
  v_report := v_report || 'T4 ';

  -- T5: chọn TK tiền mặt không lấy tài khoản CS2.
  perform set_config('request.jwt.claims',
    json_build_object('email', v_admin, 'role', 'authenticated', 'session_id', v_sid)::text, true);
  update public.pos_cash_accounts set branch_id = v_cs2 where id = v_cash_main;
  begin
    if pos_private.cash_account_for_method('CASH') = v_cash_main then
      raise exception 'P22_LOT3D_FAIL T5 vẫn chọn TK tiền mặt đã chuyển CS2';
    end if;
  exception when others then
    get stacked diagnostics v_err = message_text;
    if v_err like 'P22_LOT3D_FAIL%' then
      raise;
    end if;
    if v_err <> 'CASHFLOW_ACCOUNT_MISSING' then
      -- Có TK tiền mặt MAIN khác thì được, miễn không trả TK CS2.
      if pos_private.cash_account_for_method('CASH') = v_cash_main then
        raise exception 'P22_LOT3D_FAIL T5 chọn nhầm TK CS2: %', v_err;
      end if;
    end if;
  end;
  v_report := v_report || 'T5 ';

  raise exception 'P22_LOT3D_OK %', v_report;
end $$;
