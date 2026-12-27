-- P22 Giai đoạn 4 — hồi quy «Tất cả cơ sở». Kết thúc raise 'P22_STAGE4_OK …' để rollback.
do $$
declare
  v_main constant uuid := pos_private.main_branch_id();
  v_cs2 uuid;
  v_admin constant text := 'tuananh18101@gmail.com';
  v_staff constant text := 'buithihoa@gmail.com';
  v_sid constant uuid := gen_random_uuid();
  v_inv uuid;
  v_sale uuid;
  v_json jsonb;
  v_total_before bigint;
  v_total_after bigint;
  v_seen boolean;
  v_report text := '';
begin
  select id into v_cs2 from public.pos_branches where code = 'CS2';
  select i.id, i.sale_id into v_inv, v_sale
  from public.pos_invoices i
  where i.branch_id = v_main
  order by i.issued_at desc
  limit 1;

  if v_inv is null or v_cs2 is null then
    raise exception 'P22_STAGE4_FAIL thiếu hóa đơn MAIN hoặc cơ sở CS2';
  end if;

  insert into public.pos_login_otp_verified (session_id, email) values (v_sid, v_admin);
  perform set_config('request.jwt.claims',
    json_build_object('email', v_admin, 'role', 'authenticated', 'session_id', v_sid)::text, true);

  v_json := public.pos_list_documents('SALE_TO_CUSTOMER', null, null, null, null, 5, 0, null, null, false);
  if v_json is null or coalesce((v_json->>'total')::bigint, 0) <= 0 then
    raise exception 'P22_STAGE4_FAIL T1 danh sách mặc định Cơ sở chính';
  end if;
  v_total_before := (v_json->>'total')::bigint;
  v_json := public.pos_get_dashboard(false);
  if v_json is null then
    raise exception 'P22_STAGE4_FAIL T1 dashboard mặc định';
  end if;
  v_json := public.pos_get_reporting(current_date - 7, current_date, null, false);
  if v_json is null then
    raise exception 'P22_STAGE4_FAIL T1 báo cáo mặc định';
  end if;
  v_json := public.pos_cashflow_list(current_date - 7, current_date, null, null, null, null, 5, 0, false);
  if v_json is null then
    raise exception 'P22_STAGE4_FAIL T1 dòng tiền mặc định';
  end if;
  v_report := v_report || 'T1 ';

  update public.pos_invoices set branch_id = v_cs2 where id = v_inv;
  update public.pos_sales set branch_id = v_cs2 where id = v_sale;

  v_json := public.pos_list_documents('SALE_TO_CUSTOMER', null, null, null, null, 20, 0, null, null, false);
  v_total_after := coalesce((v_json->>'total')::bigint, 0);
  select exists (
    select 1 from jsonb_array_elements(coalesce(v_json->'items', '[]'::jsonb)) e
    where e->>'id' = v_inv::text
  ) into v_seen;
  if v_seen or v_total_after >= v_total_before then
    raise exception 'P22_STAGE4_FAIL T2 mặc định vẫn thấy hóa đơn CS2';
  end if;

  v_json := public.pos_list_documents('SALE_TO_CUSTOMER', null, null, null, null, 50, 0, null, null, true);
  select exists (
    select 1 from jsonb_array_elements(coalesce(v_json->'items', '[]'::jsonb)) e
    where e->>'id' = v_inv::text
  ) into v_seen;
  if not v_seen then
    -- Hóa đơn có thể nằm ngoài 50 dòng đầu; so sánh tổng.
    if coalesce((v_json->>'total')::bigint, 0) < v_total_before then
      raise exception 'P22_STAGE4_FAIL T2 Tất cả cơ sở không gồm hóa đơn CS2';
    end if;
  end if;
  v_report := v_report || 'T2 ';

  perform set_config('request.jwt.claims',
    json_build_object('email', v_staff, 'role', 'authenticated')::text, true);
  v_json := public.pos_list_documents('SALE_TO_CUSTOMER', null, null, null, null, 20, 0, null, null, true);
  select exists (
    select 1 from jsonb_array_elements(coalesce(v_json->'items', '[]'::jsonb)) e
    where e->>'id' = v_inv::text
  ) into v_seen;
  if v_seen then
    raise exception 'P22_STAGE4_FAIL T3 STAFF p_all_branches vẫn thấy CS2';
  end if;
  v_report := v_report || 'T3 ';

  raise exception 'P22_STAGE4_OK %', v_report;
end $$;
