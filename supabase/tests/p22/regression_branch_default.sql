-- P22 lô 3a — hồi quy mặc định branch_id theo cơ sở người thao tác. ECO0692_ANHNT - P22 - 25/12/2026
-- Chạy trong transaction rollback (dry-run) hoặc sau khi áp lô 3a. Không gọi RPC dùng sequence chứng từ / mã quỹ.
-- Cơ sở phụ chỉ giả lập trong transaction (gán working_branch_id trực tiếp, bỏ qua cổng multi_branch_ready).
-- Kết thúc bằng raise exception 'P22_LOT3A_OK …' → mọi thay đổi bị rollback.
do $$
declare
  v_main constant uuid := pos_private.main_branch_id();
  v_cs2 uuid;
  v_admin constant text := 'tuananh18101@gmail.com';
  v_staff text;
  v_branch uuid;
  v_def text;
  v_report text := '';
begin
  select id into v_cs2 from public.pos_branches where code = 'CS2';

  -- T1: ADMIN ở Cơ sở chính → dòng mới = MAIN.
  perform set_config('request.jwt.claims', json_build_object('email', v_admin, 'role', 'authenticated')::text, true);
  insert into public.pos_audit_log (actor_email, action, entity_type, reason)
  values (v_admin, 'P22_TEST', 'p22_test', 'lot3a T1')
  returning branch_id into v_branch;
  if v_branch <> v_main then raise exception 'T1 FAIL: admin ghi %', v_branch; end if;
  v_report := v_report || 'T1 ok; ';

  -- T2: STAFF đang hoạt động → MAIN.
  select email into v_staff from public.pos_staff where role = 'STAFF' and is_active limit 1;
  perform set_config('request.jwt.claims', json_build_object('email', v_staff, 'role', 'authenticated')::text, true);
  insert into public.pos_audit_log (actor_email, action, entity_type, reason)
  values (v_staff, 'P22_TEST', 'p22_test', 'lot3a T2')
  returning branch_id into v_branch;
  if v_branch <> v_main then raise exception 'T2 FAIL: staff ghi %', v_branch; end if;
  v_report := v_report || 'T2 ok; ';

  -- T3: không xác định được cơ sở → chặn 42501, không rơi về MAIN.
  perform set_config('request.jwt.claims', json_build_object('email', 'p22-unknown@example.invalid', 'role', 'authenticated')::text, true);
  begin
    insert into public.pos_audit_log (actor_email, action, entity_type, reason)
    values ('p22-unknown@example.invalid', 'P22_TEST', 'p22_test', 'lot3a T3');
    raise exception 'T3 FAIL: email lạ vẫn ghi được';
  exception when insufficient_privilege then
    v_report := v_report || 'T3 ok; ';
  end;

  -- T4: ADMIN làm việc ở CS2 → dòng mới = CS2.
  update public.pos_staff set working_branch_id = v_cs2 where lower(email) = v_admin;
  perform set_config('request.jwt.claims', json_build_object('email', v_admin, 'role', 'authenticated')::text, true);
  insert into public.pos_audit_log (actor_email, action, entity_type, reason)
  values (v_admin, 'P22_TEST', 'p22_test', 'lot3a T4')
  returning branch_id into v_branch;
  if v_branch is distinct from v_cs2 then raise exception 'T4 FAIL: admin@CS2 ghi %', v_branch; end if;
  update public.pos_staff set working_branch_id = null where lower(email) = v_admin;
  v_report := v_report || 'T4 ok; ';

  -- T5: role authenticated (INSERT trực tiếp qua Data API, vd. voucher) gọi được mặc định.
  set local role authenticated;
  v_branch := public.pos_branch_default();
  reset role;
  if v_branch <> v_main then raise exception 'T5 FAIL: authenticated nhận %', v_branch; end if;
  v_report := v_report || 'T5 ok; ';

  -- T6: tài khoản quỹ NV ghi cơ sở của nhân viên.
  v_def := pg_get_functiondef('public.pos_employee_cash_create_staff_account(uuid,text)'::regprocedure)
        || pg_get_functiondef('public.pos_employee_gold_create_staff_account(uuid,text,boolean)'::regprocedure);
  if (length(v_def) - length(replace(v_def, 'v_staff.branch_id', ''))) / length('v_staff.branch_id') <> 2 then
    raise exception 'T6 FAIL: hàm tạo quỹ NV chưa ghi cơ sở nhân viên';
  end if;
  v_report := v_report || 'T6 ok; ';

  -- T7: trigger Website (lưu sản phẩm) vẫn chạy khi không có người dùng POS.
  perform set_config('request.jwt.claims', '', true);
  update public.products set name = name
  where id::text = (select catalog_product_id::text from public.pos_skus where catalog_product_id is not null limit 1);
  v_report := v_report || 'T7 ok';

  raise exception 'P22_LOT3A_OK %', v_report;
end $$;
