-- P22 Giai đoạn 3 (phần nền cho UI): cơ sở đang làm việc của ADMIN, gán / chuyển cơ sở nhân viên,
-- vai trò Quản lý cơ sở, màn Quản lý cơ sở.
-- Sổ: docs/pos-big-update/P22-00-MULTI-BRANCH.md (Q10–Q14, MB-11 → MB-15, MB-20, MB-22) + §9.2.
-- Backup: tlkv_backup_20261110.pos_staff__p22c, pos_branches__p22c, _p22c_function_defs (8 hàm).
-- Rollback: khôi phục 8 hàm từ _p22c_function_defs; drop các hàm mới; drop cột
--           pos_staff.working_branch_id, pos_branches.address, pos_branches.hotline.
-- Không tạo bảng mới. Cột thêm vào bảng cũ kế thừa GRANT hiện có của bảng (§32.1).
-- Hàm RPC mới: grant execute authenticated + service_role, revoke public/anon.

-- 0) Bất biến: ngoài pos_staff, chưa có dữ liệu nghiệp vụ ngoài Cơ sở chính;
--    nhân viên thuộc cơ sở phụ đều đang tắt.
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
      raise exception 'P22 UI: % có % dòng ngoài Cơ sở chính — dừng', r.table_name, v_cnt;
    end if;
  end loop;
  select count(*) into v_cnt from public.pos_staff
  where branch_id <> pos_private.main_branch_id() and is_active;
  if v_cnt <> 0 then
    raise exception 'P22 UI: % nhân viên cơ sở phụ đang hoạt động — dừng', v_cnt;
  end if;
end $$;

-- 1) Cột mới
alter table public.pos_staff
  add column if not exists working_branch_id uuid references public.pos_branches(id) on delete set null;
alter table public.pos_branches add column if not exists address text;
alter table public.pos_branches add column if not exists hotline text;

-- 2) Khóa vận hành cơ sở phụ cho tới khi Giai đoạn 2 (lô 2–3) + hard-test đạt (MB-15, §8.3).
--    Đổi thành true bằng migration riêng khi đủ điều kiện.
create or replace function pos_private.multi_branch_ready()
returns boolean
language sql
immutable
set search_path = ''
as $$ select false $$;

revoke all on function pos_private.multi_branch_ready() from public, anon, authenticated;

-- 3) Cơ sở của người thao tác: ADMIN = cơ sở đang làm việc (mặc định Cơ sở chính) — MB-14.
create or replace function pos_private.staff_branch_id(p_email text)
returns uuid
language plpgsql
stable
security definer
set search_path = 'public'
set row_security = 'off'
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_branch uuid;
  v_role text;
  v_working uuid;
begin
  if v_email = '' then
    return null;
  end if;
  select s.branch_id, s.role, s.working_branch_id
    into v_branch, v_role, v_working
  from public.pos_staff s
  where lower(trim(s.email)) = v_email and s.is_active
  limit 1;
  if v_branch is not null then
    if v_role = 'ADMIN' then
      return coalesce(
        (select b.id from public.pos_branches b where b.id = v_working and b.is_active),
        pos_private.main_branch_id()
      );
    end if;
    return v_branch;
  end if;
  if exists (
    select 1 from unnest(public.tlkv_admin_emails()) as e(email)
    where lower(trim(e.email)) = v_email
  ) then
    return pos_private.main_branch_id();
  end if;
  return null;
end;
$$;

-- 4) JSON nhân viên: thêm cơ sở.
create or replace function pos_private.staff_json(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = 'public'
as $$
declare
  v_row public.pos_staff%rowtype;
  v_branch_name text;
begin
  select * into v_row from public.pos_staff where id = p_id;
  if not found then return null; end if;
  select b.name into v_branch_name from public.pos_branches b where b.id = v_row.branch_id;
  return jsonb_build_object('id', v_row.id, 'auth_user_id', v_row.auth_user_id, 'staff_no', v_row.staff_no, 'full_name', v_row.full_name,
    'email', v_row.email, 'phone', v_row.phone, 'role', v_row.role, 'is_active', v_row.is_active, 'is_shared', coalesce(v_row.is_shared, false),
    'note', v_row.note, 'created_at', v_row.created_at, 'updated_at', v_row.updated_at,
    'branch_id', v_row.branch_id, 'branch_name', v_branch_name);
end;
$$;

-- 5) Kiểm tra vai trò + cơ sở + trạng thái dùng chung cho tạo / sửa / bật nhân viên.
create or replace function pos_private.assert_staff_branch_state(p_role text, p_branch_id uuid, p_is_active boolean)
returns void
language plpgsql
stable
security definer
set search_path = 'public'
as $$
declare
  v_branch public.pos_branches%rowtype;
begin
  select * into v_branch from public.pos_branches where id = p_branch_id;
  if not found then
    raise exception 'Không tìm thấy cơ sở' using errcode = 'P0002';
  end if;
  if p_role in ('ADMIN', 'ADMIN_VIEWER') and not v_branch.is_main then
    raise exception 'Tài khoản Quản trị thuộc Cơ sở chính. Chuyển nhân viên về Cơ sở chính trước khi đổi vai trò' using errcode = 'P0001';
  end if;
  if coalesce(p_is_active, false) then
    if not v_branch.is_active then
      raise exception '%', format('%s đã ngừng hoạt động', v_branch.name) using errcode = 'P0001';
    end if;
    if not pos_private.multi_branch_ready() and (not v_branch.is_main or p_role = 'BRANCH_MANAGER') then
      raise exception '%', format('%s chưa mở vận hành: tài khoản %s chỉ tạo / lưu ở trạng thái tắt',
        v_branch.name, case when p_role = 'BRANCH_MANAGER' then 'Quản lý cơ sở' else 'nhân viên cơ sở phụ' end)
        using errcode = 'P0001';
    end if;
  end if;
end;
$$;

revoke all on function pos_private.assert_staff_branch_state(text, uuid, boolean) from public, anon, authenticated;

-- 6) Tạo nhân viên: thêm cơ sở (null = Cơ sở chính, giữ tương thích app cũ) + vai trò Quản lý cơ sở.
drop function if exists public.pos_create_staff(text, text, text, text, text, uuid, boolean);
drop function if exists pos_private.create_staff(text, text, text, text, text, uuid, boolean);

create function pos_private.create_staff(
  p_full_name text, p_email text, p_phone text default null, p_role text default 'STAFF',
  p_note text default null, p_auth_user_id uuid default null, p_is_active boolean default true,
  p_branch_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $$
declare
  v_actor text; v_email text := lower(trim(coalesce(p_email, '')));
  v_name text := trim(coalesce(p_full_name, '')); v_role text := upper(trim(coalesce(p_role, 'STAFF'))); v_id uuid;
  v_branch uuid := coalesce(p_branch_id, pos_private.main_branch_id());
  v_active boolean := coalesce(p_is_active, true);
begin
  v_actor := pos_private.require_admin();
  if v_name = '' then raise exception 'Họ tên bắt buộc' using errcode = 'P0001'; end if;
  if v_email = '' or position('@' in v_email) = 0 then raise exception 'Email không hợp lệ' using errcode = 'P0001'; end if;
  if v_role not in ('ADMIN', 'STAFF', 'ADMIN_VIEWER', 'BRANCH_MANAGER') then raise exception 'Vai trò không hợp lệ' using errcode = 'P0001'; end if;
  if exists (select 1 from public.pos_staff where email = v_email) then raise exception 'Email nhân viên đã tồn tại' using errcode = '23505'; end if;
  perform pos_private.assert_staff_branch_state(v_role, v_branch, v_active);
  insert into public.pos_staff (auth_user_id, staff_no, full_name, email, phone, role, is_active, note, branch_id)
  values (p_auth_user_id, pos_private.next_staff_no(), v_name, v_email, nullif(trim(coalesce(p_phone, '')), ''), v_role, v_active, nullif(trim(coalesce(p_note, '')), ''), v_branch)
  returning id into v_id;
  insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
  values (v_actor, 'STAFF_CREATE', 'staff', v_id, 'Tạo nhân viên',
    jsonb_build_object('email', v_email, 'role', v_role, 'branch_id', v_branch, 'is_active', v_active));
  return jsonb_build_object('ok', true, 'staff', pos_private.staff_json(v_id));
end;
$$;

create function public.pos_create_staff(
  p_full_name text, p_email text, p_phone text default null, p_role text default 'STAFF',
  p_note text default null, p_auth_user_id uuid default null, p_is_active boolean default true,
  p_branch_id uuid default null
)
returns jsonb
language sql
security definer
set search_path = 'public'
as $$
  select pos_private.create_staff(p_full_name, p_email, p_phone, p_role, p_note, p_auth_user_id, p_is_active, p_branch_id);
$$;

revoke all on function pos_private.create_staff(text, text, text, text, text, uuid, boolean, uuid) from public, anon, authenticated;
revoke all on function public.pos_create_staff(text, text, text, text, text, uuid, boolean, uuid) from public, anon;
grant execute on function public.pos_create_staff(text, text, text, text, text, uuid, boolean, uuid) to authenticated, service_role;

-- 7) Sửa nhân viên: cho vai trò Quản lý cơ sở + kiểm tra cơ sở. Giữ nguyên chữ ký.
create or replace function pos_private.update_staff(p_id uuid, p_full_name text, p_phone text default null, p_role text default null, p_note text default null, p_is_active boolean default null)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $$
declare
  v_actor text; v_name text := trim(coalesce(p_full_name, '')); v_role text;
  v_cur public.pos_staff%rowtype;
begin
  v_actor := pos_private.require_admin();
  select * into v_cur from public.pos_staff where id = p_id;
  if not found then raise exception 'Không tìm thấy nhân viên' using errcode = 'P0002'; end if;
  if v_name = '' then raise exception 'Họ tên bắt buộc' using errcode = 'P0001'; end if;
  if p_role is not null then
    v_role := upper(trim(p_role));
    if v_role not in ('ADMIN', 'STAFF', 'ADMIN_VIEWER', 'BRANCH_MANAGER') then raise exception 'Vai trò không hợp lệ' using errcode = 'P0001'; end if;
  end if;
  perform pos_private.assert_staff_branch_state(
    coalesce(v_role, v_cur.role), v_cur.branch_id, coalesce(p_is_active, v_cur.is_active));
  update public.pos_staff set full_name = v_name, phone = nullif(trim(coalesce(p_phone, '')), ''),
    role = coalesce(v_role, role), note = nullif(trim(coalesce(p_note, '')), ''),
    is_active = coalesce(p_is_active, is_active),
    working_branch_id = case when coalesce(v_role, role) = 'ADMIN' then working_branch_id else null end,
    updated_at = now() where id = p_id;
  insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
  values (v_actor, 'STAFF_UPDATE', 'staff', p_id, 'Cập nhật nhân viên',
    jsonb_build_object('role_before', v_cur.role, 'role_after', coalesce(v_role, v_cur.role)));
  return jsonb_build_object('ok', true, 'staff', pos_private.staff_json(p_id));
end;
$$;

-- 8) Bật / tắt: bật tài khoản cơ sở phụ / Quản lý cơ sở bị khóa tới khi sẵn sàng.
create or replace function pos_private.set_staff_active(p_id uuid, p_is_active boolean)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $$
declare
  v_actor text;
  v_cur public.pos_staff%rowtype;
begin
  v_actor := pos_private.require_admin();
  select * into v_cur from public.pos_staff where id = p_id;
  if not found then raise exception 'Không tìm thấy nhân viên' using errcode = 'P0002'; end if;
  if p_is_active then
    perform pos_private.assert_staff_branch_state(v_cur.role, v_cur.branch_id, true);
  end if;
  update public.pos_staff set is_active = p_is_active, updated_at = now() where id = p_id;
  insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
  values (v_actor, case when p_is_active then 'STAFF_ENABLE' else 'STAFF_DISABLE' end, 'staff', p_id,
    case when p_is_active then 'Bật nhân viên' else 'Tắt nhân viên' end, jsonb_build_object('is_active', p_is_active));
  return jsonb_build_object('ok', true, 'staff', pos_private.staff_json(p_id));
end;
$$;

-- 9) Danh sách nhân viên: lọc theo cơ sở (null = tất cả).
drop function if exists public.pos_list_staff(text, text, boolean, integer, integer);
drop function if exists pos_private.list_staff(text, text, boolean, integer, integer);

create function pos_private.list_staff(
  p_query text default '', p_role text default null, p_active boolean default null,
  p_limit integer default 50, p_offset integer default 0, p_branch_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $$
declare
  v_q text := lower(trim(coalesce(p_query, '')));
  v_limit integer := greatest(1, least(coalesce(p_limit, 50), 200));
  v_offset integer := greatest(0, coalesce(p_offset, 0));
  v_total integer; v_items jsonb;
begin
  perform pos_private.require_admin_reader();
  select count(*)::integer into v_total from public.pos_staff s
  where (v_q = '' or s.full_name ilike '%' || v_q || '%' or s.email ilike '%' || v_q || '%' or coalesce(s.phone, '') ilike '%' || v_q || '%' or s.staff_no ilike '%' || v_q || '%')
    and (p_role is null or s.role = p_role) and (p_active is null or s.is_active = p_active)
    and (p_branch_id is null or s.branch_id = p_branch_id);
  select coalesce(jsonb_agg(pos_private.staff_json(x.id) order by x.created_at desc), '[]'::jsonb) into v_items
  from (select s.id, s.created_at from public.pos_staff s
    where (v_q = '' or s.full_name ilike '%' || v_q || '%' or s.email ilike '%' || v_q || '%' or coalesce(s.phone, '') ilike '%' || v_q || '%' or s.staff_no ilike '%' || v_q || '%')
      and (p_role is null or s.role = p_role) and (p_active is null or s.is_active = p_active)
      and (p_branch_id is null or s.branch_id = p_branch_id)
    order by s.created_at desc limit v_limit offset v_offset) x;
  return jsonb_build_object('items', v_items, 'total', v_total, 'limit', v_limit, 'offset', v_offset);
end;
$$;

create function public.pos_list_staff(
  p_query text default '', p_role text default null, p_active boolean default null,
  p_limit integer default 50, p_offset integer default 0, p_branch_id uuid default null
)
returns jsonb
language sql
security definer
set search_path = 'public'
as $$
  select pos_private.list_staff(p_query, p_role, p_active, p_limit, p_offset, p_branch_id);
$$;

revoke all on function pos_private.list_staff(text, text, boolean, integer, integer, uuid) from public, anon, authenticated;
revoke all on function public.pos_list_staff(text, text, boolean, integer, integer, uuid) from public, anon;
grant execute on function public.pos_list_staff(text, text, boolean, integer, integer, uuid) to authenticated, service_role;

-- 10) Chuyển cơ sở nhân viên (MB-13, MB-20).
create or replace function pos_private.move_staff_branch(p_id uuid, p_branch_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $$
declare
  v_actor text;
  v_cur public.pos_staff%rowtype;
  v_target public.pos_branches%rowtype;
  v_blockers text[] := '{}';
begin
  v_actor := pos_private.require_admin();
  select * into v_cur from public.pos_staff where id = p_id for update;
  if not found then raise exception 'Không tìm thấy nhân viên' using errcode = 'P0002'; end if;
  select * into v_target from public.pos_branches where id = p_branch_id;
  if not found then raise exception 'Không tìm thấy cơ sở' using errcode = 'P0002'; end if;
  if v_cur.branch_id = p_branch_id then
    raise exception '%', format('Nhân viên đã thuộc %s', v_target.name) using errcode = 'P0001';
  end if;
  if v_cur.role in ('ADMIN', 'ADMIN_VIEWER') then
    raise exception 'Tài khoản Quản trị dùng cho mọi cơ sở, không chuyển cơ sở' using errcode = 'P0001';
  end if;
  if not v_target.is_active then
    raise exception '%', format('%s đã ngừng hoạt động', v_target.name) using errcode = 'P0001';
  end if;
  perform pos_private.assert_staff_branch_state(v_cur.role, p_branch_id, v_cur.is_active);

  if exists (select 1 from public.pos_work_shifts w where w.staff_id = p_id and w.status = 'active') then
    v_blockers := v_blockers || 'ca làm việc đang mở';
  end if;
  if exists (select 1 from public.pos_employee_cash_accounts a where a.staff_id = p_id
             and (coalesce(a.cash_balance_dong, 0) <> 0 or coalesce(a.bank_balance_dong, 0) <> 0 or coalesce(a.balance_dong, 0) <> 0)) then
    v_blockers := v_blockers || 'quỹ tiền NV còn số dư';
  end if;
  if exists (select 1 from public.pos_employee_gold_stock g
             join public.pos_employee_gold_accounts a on a.id = g.account_id
             where a.staff_id = p_id and g.quantity <> 0) then
    v_blockers := v_blockers || 'quỹ vàng NV còn hàng';
  end if;
  if exists (select 1 from public.pos_employee_cash_requests r where r.status = 'PENDING'
             and (lower(r.requested_by_email) = v_cur.email or r.related_staff_id = p_id)) then
    v_blockers := v_blockers || 'yêu cầu thu/chi chờ duyệt';
  end if;
  if exists (select 1 from public.pos_employee_fund_adj_requests r where r.status = 'PENDING'
             and (lower(r.created_by_email) = v_cur.email
                  or r.staff_account_id in (select a.id from public.pos_employee_cash_accounts a where a.staff_id = p_id
                                            union select a.id from public.pos_employee_gold_accounts a where a.staff_id = p_id))) then
    v_blockers := v_blockers || 'yêu cầu điều chỉnh quỹ chờ duyệt';
  end if;
  if exists (select 1 from public.pos_employee_cash_transfers t where t.status = 'PENDING'
             and (t.from_account_id in (select a.id from public.pos_employee_cash_accounts a where a.staff_id = p_id)
                  or t.to_account_id in (select a.id from public.pos_employee_cash_accounts a where a.staff_id = p_id))) then
    v_blockers := v_blockers || 'phiếu chuyển quỹ tiền chờ xác nhận';
  end if;
  if exists (select 1 from public.pos_held_orders h where h.status = 'HELD' and lower(h.saved_by_email) = v_cur.email) then
    v_blockers := v_blockers || 'đơn giữ trước';
  end if;
  if exists (select 1 from public.pos_cash_fund_sessions f where f.status = 'ACTIVE'
             and (f.owner_staff_id = p_id or lower(f.login_email) = v_cur.email)) then
    v_blockers := v_blockers || 'phiên quỹ tiền đang mở';
  end if;
  if array_length(v_blockers, 1) > 0 then
    raise exception '%', 'Chưa chuyển được cơ sở, còn: ' || array_to_string(v_blockers, ', ') using errcode = 'P0001';
  end if;

  update public.pos_staff set branch_id = p_branch_id, updated_at = now() where id = p_id;
  insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
  values (v_actor, 'STAFF_MOVE_BRANCH', 'staff', p_id, 'Chuyển cơ sở nhân viên',
    jsonb_build_object('from_branch_id', v_cur.branch_id, 'to_branch_id', p_branch_id));
  return jsonb_build_object('ok', true, 'staff', pos_private.staff_json(p_id));
end;
$$;

create or replace function public.pos_move_staff_branch(p_id uuid, p_branch_id uuid)
returns jsonb
language sql
security definer
set search_path = 'public'
as $$ select pos_private.move_staff_branch(p_id, p_branch_id); $$;

revoke all on function pos_private.move_staff_branch(uuid, uuid) from public, anon, authenticated;
revoke all on function public.pos_move_staff_branch(uuid, uuid) from public, anon;
grant execute on function public.pos_move_staff_branch(uuid, uuid) to authenticated, service_role;

-- 11) Ngữ cảnh cơ sở cho khung admin (đọc).
create or replace function pos_private.branch_json(p_branch public.pos_branches)
returns jsonb
language sql
stable
set search_path = ''
as $$
  select jsonb_build_object('id', p_branch.id, 'code', p_branch.code, 'name', p_branch.name,
    'doc_prefix', p_branch.doc_prefix, 'is_main', p_branch.is_main, 'is_active', p_branch.is_active,
    'sort_order', p_branch.sort_order, 'address', p_branch.address, 'hotline', p_branch.hotline,
    'updated_at', p_branch.updated_at)
$$;

revoke all on function pos_private.branch_json(public.pos_branches) from public, anon, authenticated;

create or replace function pos_private.get_branch_context()
returns jsonb
language plpgsql
stable
security definer
set search_path = 'public'
set row_security = 'off'
as $$
declare
  v_role text;
  v_current uuid;
begin
  if public.tlkv_current_email() = '' or not public.tlkv_has_pos_access() then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  v_role := coalesce(public.tlkv_staff_role(), 'ADMIN');
  v_current := pos_private.current_branch_id();
  return jsonb_build_object(
    'current_branch_id', v_current,
    'can_switch', v_role = 'ADMIN',
    'ready', pos_private.multi_branch_ready(),
    'branches', coalesce((
      select jsonb_agg(pos_private.branch_json(b) order by b.sort_order, b.name)
      from public.pos_branches b
      where b.is_active or b.id = v_current
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.pos_get_branch_context()
returns jsonb
language sql
stable
security definer
set search_path = 'public'
as $$ select pos_private.get_branch_context(); $$;

revoke all on function pos_private.get_branch_context() from public, anon, authenticated;
revoke all on function public.pos_get_branch_context() from public, anon;
grant execute on function public.pos_get_branch_context() to authenticated, service_role;

-- 12) ADMIN đổi cơ sở đang làm việc (MB-14).
create or replace function pos_private.set_working_branch(p_branch_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $$
declare
  v_actor text;
  v_target public.pos_branches%rowtype;
  v_staff_id uuid;
  v_before uuid;
begin
  v_actor := pos_private.require_admin();
  if public.tlkv_staff_role() is distinct from 'ADMIN' then
    raise exception 'Không đủ quyền thực hiện.' using errcode = '42501';
  end if;
  select * into v_target from public.pos_branches where id = p_branch_id;
  if not found then raise exception 'Không tìm thấy cơ sở' using errcode = 'P0002'; end if;
  if not v_target.is_active then
    raise exception '%', format('%s đã ngừng hoạt động', v_target.name) using errcode = 'P0001';
  end if;
  if not v_target.is_main and not pos_private.multi_branch_ready() then
    raise exception '%', format('%s chưa mở vận hành', v_target.name) using errcode = 'P0001';
  end if;
  select s.id, s.working_branch_id into v_staff_id, v_before
  from public.pos_staff s where s.email = v_actor and s.is_active
  for update;
  if v_staff_id is null then
    raise exception 'Tài khoản quản trị chưa có hồ sơ nhân viên, không lưu được cơ sở đang làm việc' using errcode = 'P0001';
  end if;
  update public.pos_staff
  set working_branch_id = case when v_target.is_main then null else v_target.id end,
      updated_at = now()
  where id = v_staff_id;
  insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
  values (v_actor, 'ADMIN_SWITCH_BRANCH', 'staff', v_staff_id, 'Đổi cơ sở đang làm việc',
    jsonb_build_object('from_branch_id', coalesce(v_before, pos_private.main_branch_id()), 'to_branch_id', v_target.id));
  return pos_private.get_branch_context();
end;
$$;

create or replace function public.pos_set_working_branch(p_branch_id uuid)
returns jsonb
language sql
security definer
set search_path = 'public'
as $$ select pos_private.set_working_branch(p_branch_id); $$;

revoke all on function pos_private.set_working_branch(uuid) from public, anon, authenticated;
revoke all on function public.pos_set_working_branch(uuid) from public, anon;
grant execute on function public.pos_set_working_branch(uuid) to authenticated, service_role;

-- 13) Màn Quản lý cơ sở (MB-11, MB-15, MB-22).
create or replace function pos_private.list_branches()
returns jsonb
language plpgsql
stable
security definer
set search_path = 'public'
set row_security = 'off'
as $$
begin
  perform pos_private.require_admin_reader();
  return jsonb_build_object(
    'ready', pos_private.multi_branch_ready(),
    'items', coalesce((
      select jsonb_agg(
        pos_private.branch_json(b) || jsonb_build_object(
          'staff_count', (select count(*) from public.pos_staff s where s.branch_id = b.id and s.role in ('STAFF', 'BRANCH_MANAGER')),
          'active_staff_count', (select count(*) from public.pos_staff s where s.branch_id = b.id and s.role in ('STAFF', 'BRANCH_MANAGER') and s.is_active),
          'manager_count', (select count(*) from public.pos_staff s where s.branch_id = b.id and s.role = 'BRANCH_MANAGER')
        ) order by b.sort_order, b.name)
      from public.pos_branches b
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.pos_list_branches()
returns jsonb
language sql
stable
security definer
set search_path = 'public'
as $$ select pos_private.list_branches(); $$;

create or replace function pos_private.create_branch(
  p_code text, p_name text, p_doc_prefix text, p_address text, p_hotline text
)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $$
declare
  v_actor text;
  v_code text := upper(trim(coalesce(p_code, '')));
  v_name text := trim(coalesce(p_name, ''));
  v_prefix text := upper(trim(coalesce(p_doc_prefix, '')));
  v_address text := nullif(trim(coalesce(p_address, '')), '');
  v_hotline text := nullif(trim(coalesce(p_hotline, '')), '');
  v_row public.pos_branches%rowtype;
begin
  v_actor := pos_private.require_admin();
  if not pos_private.multi_branch_ready() then
    raise exception 'Chưa mở tạo cơ sở mới cho tới khi hoàn tất tách dữ liệu theo cơ sở' using errcode = 'P0001';
  end if;
  if v_code !~ '^[A-Z0-9]{2,10}$' then raise exception 'Mã cơ sở gồm 2–10 chữ in hoa / số' using errcode = 'P0001'; end if;
  if v_name = '' then raise exception 'Tên cơ sở bắt buộc' using errcode = 'P0001'; end if;
  if v_prefix !~ '^[A-Z0-9]{2,6}-$' then raise exception 'Tiền tố chứng từ dạng CS2- (2–6 ký tự + dấu -)' using errcode = 'P0001'; end if;
  if v_address is null or v_hotline is null then raise exception 'Cơ sở phụ bắt buộc có địa chỉ và hotline' using errcode = 'P0001'; end if;
  if exists (select 1 from public.pos_branches where code = v_code) then raise exception 'Mã cơ sở đã tồn tại' using errcode = '23505'; end if;
  if exists (select 1 from public.pos_branches where upper(doc_prefix) = v_prefix) then raise exception 'Tiền tố chứng từ đã được dùng' using errcode = '23505'; end if;
  insert into public.pos_branches (code, name, doc_prefix, is_main, is_active, sort_order, address, hotline)
  values (v_code, v_name, v_prefix, false, true,
    coalesce((select max(sort_order) from public.pos_branches), 0) + 1, v_address, v_hotline)
  returning * into v_row;
  insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
  values (v_actor, 'BRANCH_CREATE', 'branch', v_row.id, 'Tạo cơ sở', pos_private.branch_json(v_row));
  return jsonb_build_object('ok', true, 'branch', pos_private.branch_json(v_row));
end;
$$;

create or replace function public.pos_create_branch(
  p_code text, p_name text, p_doc_prefix text, p_address text, p_hotline text
)
returns jsonb
language sql
security definer
set search_path = 'public'
as $$ select pos_private.create_branch(p_code, p_name, p_doc_prefix, p_address, p_hotline); $$;

create or replace function pos_private.update_branch(
  p_id uuid, p_name text, p_address text, p_hotline text
)
returns jsonb
language plpgsql
security definer
set search_path = 'public'
as $$
declare
  v_actor text;
  v_before public.pos_branches%rowtype;
  v_row public.pos_branches%rowtype;
  v_name text := trim(coalesce(p_name, ''));
  v_address text := nullif(trim(coalesce(p_address, '')), '');
  v_hotline text := nullif(trim(coalesce(p_hotline, '')), '');
begin
  v_actor := pos_private.require_admin();
  select * into v_before from public.pos_branches where id = p_id for update;
  if not found then raise exception 'Không tìm thấy cơ sở' using errcode = 'P0002'; end if;
  if v_name = '' then raise exception 'Tên cơ sở bắt buộc' using errcode = 'P0001'; end if;
  if not v_before.is_main and (v_address is null or v_hotline is null) then
    raise exception 'Cơ sở phụ bắt buộc có địa chỉ và hotline' using errcode = 'P0001';
  end if;
  update public.pos_branches
  set name = v_name, address = v_address, hotline = v_hotline, updated_at = now()
  where id = p_id
  returning * into v_row;
  insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
  values (v_actor, 'BRANCH_UPDATE', 'branch', p_id, 'Cập nhật cơ sở',
    jsonb_build_object('before', pos_private.branch_json(v_before), 'after', pos_private.branch_json(v_row)));
  return jsonb_build_object('ok', true, 'branch', pos_private.branch_json(v_row));
end;
$$;

create or replace function public.pos_update_branch(p_id uuid, p_name text, p_address text, p_hotline text)
returns jsonb
language sql
security definer
set search_path = 'public'
as $$ select pos_private.update_branch(p_id, p_name, p_address, p_hotline); $$;

revoke all on function pos_private.list_branches() from public, anon, authenticated;
revoke all on function pos_private.create_branch(text, text, text, text, text) from public, anon, authenticated;
revoke all on function pos_private.update_branch(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.pos_list_branches() from public, anon;
revoke all on function public.pos_create_branch(text, text, text, text, text) from public, anon;
revoke all on function public.pos_update_branch(uuid, text, text, text) from public, anon;
grant execute on function public.pos_list_branches() to authenticated, service_role;
grant execute on function public.pos_create_branch(text, text, text, text, text) to authenticated, service_role;
grant execute on function public.pos_update_branch(uuid, text, text, text) to authenticated, service_role;
