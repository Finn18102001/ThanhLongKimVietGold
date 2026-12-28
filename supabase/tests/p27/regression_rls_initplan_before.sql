-- START - ECO0692_ANHNT - P27 - 28/12/2026
-- Hàm đếm số dòng mỗi tài khoản nhìn thấy (RLS) trên mọi bảng pos_* có policy dùng tlkv_* / auth.*.
-- Chạy thử từng tài khoản (mỗi lần ~20s vì RLS cũ chậm), trong MỘT transaction:
--   file này + after.sql (xem cách ghép ở đầu after.sql). after.sql raise → rollback, không ghi gì vào DB.

-- Cơ sở 2 hiện không có NV active: bật tạm trong transaction để thử quyền theo cơ sở.
update public.pos_staff set is_active = true
where email in ('nhanviencoso2@gmail.com', 'quanlycoso2@gmail.com');

create function pg_temp.p27_counts(p_users jsonb) returns jsonb
language plpgsql as $$
declare
  v_me text := current_user;
  u jsonb;
  t text;
  n text;
  t0 timestamptz;
  v_counts jsonb := '{}';
  v_ms jsonb := '{}';
  v_tables text[];
begin
  select array_agg(distinct tablename order by tablename) into v_tables
  from pg_policies
  where schemaname = 'public' and tablename like 'pos\_%'
    and coalesce(qual, '') || ' ' || coalesce(with_check, '') ~ '(tlkv_[a-z_]+\(|auth\.(uid|jwt)\()';

  for u in select * from jsonb_array_elements(p_users) loop
    perform set_config('request.jwt.claims',
      json_build_object('sub', u ->> 1, 'email', u ->> 0, 'role', 'authenticated')::text, true);
    perform set_config('role', 'authenticated', true);
    t0 := clock_timestamp();
    foreach t in array v_tables loop
      begin
        execute format('select count(*)::text from public.%I', t) into n;
      exception when others then
        n := 'ERR:' || sqlstate;
      end;
      v_counts := v_counts || jsonb_build_object((u ->> 0) || '|' || t, n);
    end loop;
    v_ms := v_ms || jsonb_build_object(u ->> 0, round(extract(epoch from clock_timestamp() - t0) * 1000));
    perform set_config('role', v_me, true);
  end loop;
  return jsonb_build_object('users', p_users, 'counts', v_counts, 'ms', v_ms);
end $$;
-- END - ECO0692_ANHNT - P27 - 28/12/2026
