-- P22 Giai đoạn 3 (UI nền) — kiểm tra hồi quy, tự rollback (kết thúc bằng P22_BRANCH_UI_OK).
-- Chạy sau migration 20261225090919_p22_branch_ui_foundation.
do $$
declare
  c_main constant uuid := '00000000-0000-0000-0000-000000000001';
  v_admin text;
  v_cs2 uuid;
  v_cs3 uuid;
  v_ctx jsonb;
  v_ok boolean;
  v_json jsonb;
begin
  select id into v_cs2 from public.pos_branches where code = 'CS2';
  select id into v_cs3 from public.pos_branches where code = 'CS3';
  select s.email into v_admin from public.pos_staff s where s.role = 'ADMIN' and s.is_active order by s.created_at limit 1;

  -- T1: ADMIN mặc định Cơ sở chính
  if pos_private.staff_branch_id(v_admin) <> c_main then raise exception 'T1 admin không về MAIN'; end if;

  -- T2: ADMIN có cơ sở đang làm việc → trả cơ sở đó
  update public.pos_staff set working_branch_id = v_cs2 where email = v_admin;
  if pos_private.staff_branch_id(v_admin) <> v_cs2 then raise exception 'T2 admin không nhận working branch'; end if;

  -- T3: cơ sở đang làm việc bị ngừng → quay về MAIN
  update public.pos_branches set is_active = false where id = v_cs2;
  if pos_private.staff_branch_id(v_admin) <> c_main then raise exception 'T3 branch ngừng không về MAIN'; end if;
  update public.pos_branches set is_active = true where id = v_cs2;
  update public.pos_staff set working_branch_id = null where email = v_admin;

  -- T4: STAFF vẫn theo branch_id
  if exists (select 1 from public.pos_staff s where s.role = 'STAFF' and s.is_active
             and pos_private.staff_branch_id(s.email) is distinct from s.branch_id) then
    raise exception 'T4 STAFF sai cơ sở';
  end if;

  -- T5: khóa vận hành cơ sở phụ
  begin perform pos_private.assert_staff_branch_state('STAFF', v_cs2, true); v_ok := true;
  exception when others then v_ok := false; end;
  if v_ok then raise exception 'T5a STAFF CS2 active phải bị chặn'; end if;
  perform pos_private.assert_staff_branch_state('STAFF', v_cs2, false);
  begin perform pos_private.assert_staff_branch_state('BRANCH_MANAGER', c_main, true); v_ok := true;
  exception when others then v_ok := false; end;
  if v_ok then raise exception 'T5b BRANCH_MANAGER active phải bị chặn'; end if;
  begin perform pos_private.assert_staff_branch_state('ADMIN', v_cs3, false); v_ok := true;
  exception when others then v_ok := false; end;
  if v_ok then raise exception 'T5c ADMIN ở CS3 phải bị chặn'; end if;
  perform pos_private.assert_staff_branch_state('STAFF', c_main, true);
  perform pos_private.assert_staff_branch_state('ADMIN', c_main, true);

  -- T6: ngữ cảnh cơ sở cho ADMIN
  perform set_config('request.jwt.claims', jsonb_build_object('email', v_admin)::text, true);
  v_ctx := pos_private.get_branch_context();
  if (v_ctx->>'current_branch_id')::uuid <> c_main then raise exception 'T6a context không MAIN'; end if;
  if (v_ctx->>'can_switch')::boolean is not true then raise exception 'T6b admin phải can_switch'; end if;
  if (v_ctx->>'ready')::boolean is not false then raise exception 'T6c ready phải false'; end if;
  if jsonb_array_length(v_ctx->'branches') < 3 then raise exception 'T6d thiếu cơ sở'; end if;

  -- T7: staff_json có cơ sở
  select pos_private.staff_json(s.id) into v_json from public.pos_staff s where s.email = 'quanlycoso2@gmail.com';
  if v_json->>'branch_name' is null then raise exception 'T7 staff_json thiếu branch_name'; end if;

  raise exception 'P22_BRANCH_UI_OK';
end $$;
