-- P22 lô 3f — hồi quy tem / kiểm kê / gia công / sổ kho theo cơ sở.
-- Chạy trong transaction; kết thúc bằng raise 'P22_LOT3F_OK …' để rollback.
do $$
declare
  v_main constant uuid := pos_private.main_branch_id();
  v_cs2 uuid;
  v_admin constant text := 'tuananh18101@gmail.com';
  v_sid constant uuid := gen_random_uuid();
  v_count uuid;
  v_json jsonb;
  v_seen boolean;
  v_ledger_main bigint;
  v_ledger_seen bigint;
  v_report text := '';
begin
  select id into v_cs2 from public.pos_branches where code = 'CS2';
  select id into v_count
  from public.pos_stock_counts
  where branch_id = v_main
  order by created_at desc
  limit 1;

  insert into public.pos_login_otp_verified (session_id, email) values (v_sid, v_admin);
  perform set_config('request.jwt.claims',
    json_build_object('email', v_admin, 'role', 'authenticated', 'session_id', v_sid)::text, true);

  v_json := public.pos_list_stock_counts(20, 0);
  if v_json is null then
    raise exception 'P22_LOT3F_FAIL T1 danh sách kiểm kê Cơ sở chính';
  end if;
  v_json := public.pos_list_ledger(null, null, null, null, null, 10, 0);
  if v_json is null then
    raise exception 'P22_LOT3F_FAIL T1 sổ kho Cơ sở chính';
  end if;
  v_json := public.pos_list_pending_label_drafts(null, 10);
  if v_json is null then
    raise exception 'P22_LOT3F_FAIL T1 draft tem Cơ sở chính';
  end if;
  v_report := v_report || 'T1 ';

  if v_count is not null then
    update public.pos_stock_counts set branch_id = v_cs2 where id = v_count;
    v_json := public.pos_list_stock_counts(50, 0);
    select exists (
      select 1 from jsonb_array_elements(coalesce(v_json->'items', v_json, '[]'::jsonb)) e
      where e->>'id' = v_count::text
    ) into v_seen;
    if v_seen then
      raise exception 'P22_LOT3F_FAIL T2 danh sách kiểm kê vẫn thấy CS2';
    end if;
  end if;
  v_report := v_report || 'T2 ';

  select count(*) into v_ledger_main from public.pos_inventory_transactions where branch_id = v_main;
  update public.pos_inventory_transactions
  set branch_id = v_cs2
  where id = (select id from public.pos_inventory_transactions where branch_id = v_main order by created_at desc limit 1);
  v_json := public.pos_list_ledger(null, null, null, null, null, 5, 0);
  select coalesce((v_json->>'total')::bigint, jsonb_array_length(coalesce(v_json->'items', '[]'::jsonb)))
    into v_ledger_seen;
  if v_ledger_seen >= v_ledger_main then
    raise exception 'P22_LOT3F_FAIL T3 sổ kho vẫn đếm dòng CS2';
  end if;
  v_report := v_report || 'T3 ';

  raise exception 'P22_LOT3F_OK %', v_report;
end $$;
