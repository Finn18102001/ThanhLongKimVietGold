-- P22 Giai đoạn 2 — Lô 3a: chứng từ / bút toán mới ghi branch_id = cơ sở người thao tác. ECO0692_ANHNT - P22 - 25/12/2026
-- Sổ: docs/pos-big-update/P22-00-MULTI-BRANCH.md §9 lô 3, §9.0
-- Thay mặc định branch_id = Cơ sở chính (cố định) bằng public.pos_branch_default() trên 39 bảng theo cơ sở
-- (trừ pos_staff: cơ sở nhân viên luôn truyền tường minh). Không xác định được cơ sở → lỗi 42501, không rơi về MAIN.
-- Ngoại lệ: tài khoản quỹ tiền / quỹ vàng của nhân viên thuộc cơ sở của nhân viên (không phải cơ sở ADMIN đang làm việc).
-- Không đổi hành vi hiện tại: mọi tài khoản đang hoạt động thuộc Cơ sở chính, multi_branch_ready() = false.
-- Backup: tlkv_backup_20261110._p22e_column_defaults (39 bảng) + _p22e_function_defs (2 hàm), chụp trước khi áp.
-- Rollback: alter column branch_id set default '00000000-0000-0000-0000-000000000001'::uuid trên 39 bảng;
--           khôi phục 2 hàm từ _p22e_function_defs; drop function public.pos_branch_default().
-- Không tạo / đổi bảng → không cần GRANT Data API (§32.1). Hàm mới: revoke public/anon, grant authenticated + service_role.

-- 0) Bất biến.
do $$
declare
  r record;
  v_cnt bigint;
begin
  for r in
    select c.table_name
    from information_schema.columns c
    join information_schema.tables t
      on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.column_name = 'branch_id' and c.table_name <> 'pos_staff'
  loop
    execute format('select count(*) from public.%I where branch_id <> pos_private.main_branch_id()', r.table_name)
      into v_cnt;
    if v_cnt <> 0 then
      raise exception 'P22 lô 3a: % có % dòng ngoài Cơ sở chính — dừng', r.table_name, v_cnt;
    end if;
  end loop;

  select count(*) into v_cnt
  from public.pos_staff
  where branch_id <> pos_private.main_branch_id() and is_active;
  if v_cnt <> 0 then
    raise exception 'P22 lô 3a: % nhân viên cơ sở phụ đang hoạt động — dừng', v_cnt;
  end if;

  if pos_private.multi_branch_ready() then
    raise exception 'P22 lô 3a: multi_branch_ready() đã bật — dừng';
  end if;
end $$;

-- 1) Mặc định cơ sở cho dòng mới. Ở schema public vì mặc định cột chạy bằng quyền của role đang INSERT
--    (authenticated không có USAGE trên pos_private; voucher được app INSERT trực tiếp).
create or replace function public.pos_branch_default()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select pos_private.require_current_branch_id()
$$;

revoke all on function public.pos_branch_default() from public, anon;
grant execute on function public.pos_branch_default() to authenticated, service_role;

do $$
declare
  r record;
  v_cnt int := 0;
begin
  for r in
    select c.table_name
    from information_schema.columns c
    join information_schema.tables t
      on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.column_name = 'branch_id' and c.table_name <> 'pos_staff'
  loop
    execute format('alter table public.%I alter column branch_id set default public.pos_branch_default()', r.table_name);
    v_cnt := v_cnt + 1;
  end loop;
  if v_cnt <> 39 then
    raise exception 'P22 lô 3a: đổi mặc định % bảng (cần 39)', v_cnt;
  end if;
end $$;

-- 2) Tài khoản quỹ nhân viên ghi cơ sở của nhân viên.
--    Thân hàm trên DB dùng CRLF → so khớp bằng regex chịu mọi khoảng trắng.
do $do$
declare
  r record;
  v_def text;
  v_new text;
  v_cnt int;
begin
  for r in
    select * from (values
      ('public.pos_employee_cash_create_staff_account(uuid,text)',
       $p$(insert into public\.pos_employee_cash_accounts \(\s*)(code, name, kind, staff_id, created_by\s*\)\s*values \(\s*)(v_code, v_name, 'STAFF', p_staff_id, v_actor)$p$),
      ('public.pos_employee_gold_create_staff_account(uuid,text,boolean)',
       $p$(insert into public\.pos_employee_gold_accounts \(\s*)(code, name, kind, staff_id, created_by, use_store_inventory\s*\)\s*values \()(v_code, v_name, 'STAFF', p_staff_id, v_actor, v_use_store\))$p$)
    ) as t(fn, pattern)
  loop
    v_def := pg_get_functiondef(r.fn::regprocedure);
    select count(*) into v_cnt from regexp_matches(v_def, r.pattern, 'g');
    if v_cnt <> 1 then
      raise exception 'P22 lô 3a: % — đoạn cần sửa khớp % lần (cần 1)', r.fn, v_cnt;
    end if;
    v_new := regexp_replace(v_def, r.pattern, '\1branch_id, \2v_staff.branch_id, \3');
    if position('v_staff.branch_id, v_code' in v_new) = 0 then
      raise exception 'P22 lô 3a: % sửa không đúng', r.fn;
    end if;
    execute v_new;
  end loop;
end $do$;

-- 3) Hậu kiểm: không còn bảng theo cơ sở (trừ pos_staff) mặc định cố định.
do $$
declare
  v_left text;
begin
  select string_agg(c.table_name, ', ')
  into v_left
  from information_schema.columns c
  join information_schema.tables t
    on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
  where c.table_schema = 'public' and c.column_name = 'branch_id' and c.table_name <> 'pos_staff'
    and coalesce(c.column_default, '') !~ '^(public\.)?pos_branch_default\(\)$';
  if v_left is not null then
    raise exception 'P22 lô 3a: còn bảng chưa đổi mặc định: %', v_left;
  end if;
end $$;
