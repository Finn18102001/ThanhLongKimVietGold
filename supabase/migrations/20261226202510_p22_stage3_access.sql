-- P22 Giai đoạn 3 — quyền BRANCH_MANAGER, xem cơ sở cho ADMIN_VIEWER, in theo cơ sở.
-- Sổ: docs/pos-big-update/P22-00-MULTI-BRANCH.md MB-5, MB-12, MB-22, Q15, §9.3 bước 9.
-- Không bật multi_branch_ready(). Không tạo giao dịch Cơ sở 2.
-- Không CREATE TABLE public. §32.1 đã đọc; chỉ RPC + thay function.
-- Backup function: tlkv_backup_20261110._p22o_function_defs.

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
      raise exception 'P22 stage3 access: % có % dòng ngoài Cơ sở chính — dừng', r.table_name, v_cnt;
    end if;
  end loop;

  if pos_private.multi_branch_ready() then
    raise exception 'P22 stage3 access: multi_branch_ready() đã bật — dừng';
  end if;
end $$;

create table if not exists tlkv_backup_20261110._p22o_function_defs as
select n.nspname as schema_name, p.proname, pg_get_function_identity_arguments(p.oid) as args,
       pg_get_functiondef(p.oid) as definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where (n.nspname, p.proname) in (
  ('public', 'tlkv_has_pos_access'),
  ('public', 'tlkv_can_admin_read'),
  ('pos_private', 'staff_branch_id'),
  ('pos_private', 'get_session'),
  ('pos_private', 'assert_work_hours_for_staff'),
  ('pos_private', 'get_branch_context'),
  ('pos_private', 'set_working_branch'),
  ('pos_private', 'create_staff'),
  ('pos_private', 'list_staff'),
  ('pos_private', 'update_staff'),
  ('pos_private', 'set_staff_active'),
  ('pos_private', 'delete_staff'),
  ('pos_private', 'get_staff')
);
alter table tlkv_backup_20261110._p22o_function_defs enable row level security;

create or replace function public.tlkv_has_pos_access()
returns boolean
language plpgsql
stable
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare v_email text := public.tlkv_current_email();
begin
  if v_email = '' then return false; end if;
  if exists (select 1 from unnest(public.tlkv_admin_emails()) as e(email) where lower(trim(e.email)) = v_email) then
    return true;
  end if;
  return exists (
    select 1 from public.pos_staff s
    where s.email = v_email and s.is_active
      and s.role in ('ADMIN', 'STAFF', 'ADMIN_VIEWER', 'BRANCH_MANAGER')
  );
end;
$$;

create or replace function public.tlkv_can_admin_read()
returns boolean
language plpgsql
stable
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare v_email text := public.tlkv_current_email();
begin
  if v_email = '' then return false; end if;
  if exists (select 1 from unnest(public.tlkv_admin_emails()) as e(email) where lower(trim(e.email)) = v_email) then
    return true;
  end if;
  return exists (
    select 1 from public.pos_staff s
    where s.email = v_email and s.is_active
      and s.role in ('ADMIN', 'ADMIN_VIEWER', 'BRANCH_MANAGER')
  );
end;
$$;

create or replace function pos_private.staff_branch_id(p_email text)
returns uuid
language plpgsql
stable
security definer
set search_path to 'public'
set row_security to 'off'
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
    if v_role in ('ADMIN', 'ADMIN_VIEWER') then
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

create or replace function pos_private.assert_work_hours_for_staff()
returns void
language plpgsql
stable
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare
  v_local time;
  v_start time;
  v_end time;
  v_warn int;
  v_over boolean;
  v_role text := coalesce(public.tlkv_staff_role(), '');
begin
  -- ADMIN / ADMIN_VIEWER (và email allowlist không có hồ sơ) không áp giờ làm.
  -- BRANCH_MANAGER vận hành như STAFF nên vẫn áp giờ làm (Q15).
  if v_role in ('ADMIN', 'ADMIN_VIEWER') then
    return;
  end if;
  if v_role = '' and public.tlkv_can_admin_read() then
    return;
  end if;

  select w.start_t, w.end_t, w.warn_minutes, w.override_active
    into v_start, v_end, v_warn, v_over
  from pos_private.work_hours_window() w;

  v_local := (timezone('Asia/Ho_Chi_Minh', now()))::time;
  if not pos_private.work_hours_is_within(v_local, v_start, v_end) then
    raise exception 'Đã hết ca làm việc.'
      using errcode = 'P0001';
  end if;
end;
$$;

create or replace function pos_private.get_session()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare
  v_email text := public.tlkv_current_email();
  v_role text;
  v_name text;
  v_staff_id uuid;
  v_shared boolean := false;
  v_created timestamptz;
  v_expires timestamptz;
  v_start time;
  v_end time;
  v_warn int;
  v_over boolean;
  v_local time;
  v_within boolean;
  v_end_at timestamptz;
  v_warn_at timestamptz;
  v_applies boolean;
  v_sid uuid;
  v_otp_required boolean;
  v_otp_verified boolean := false;
  v_verified_at timestamptz;
begin
  if v_email = '' or not public.tlkv_has_pos_access() then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  v_role := public.tlkv_staff_role();
  if v_role is null then
    v_role := 'ADMIN';
  end if;

  select s.id, s.full_name, coalesce(s.is_shared, false)
    into v_staff_id, v_name, v_shared
  from public.pos_staff s
  where s.email = v_email
  limit 1;

  if v_name is null or v_name = '' then
    v_name := split_part(v_email, '@', 1);
  end if;

  v_sid := pos_private.current_auth_session_id();
  v_otp_required := pos_private.otp_email_requires_step2(v_email);
  if v_otp_required and v_sid is not null then
    select v.verified_at into v_verified_at
    from public.pos_login_otp_verified v
    where v.session_id = v_sid
      and lower(v.email) = lower(v_email);
    v_otp_verified := v_verified_at is not null;
  end if;

  if v_otp_required and v_otp_verified then
    v_created := v_verified_at;
  else
    v_created := pos_private.auth_session_created_at();
  end if;
  if v_created is not null then
    v_expires := v_created + pos_private.session_max_interval();
  end if;

  select w.start_t, w.end_t, w.warn_minutes, w.override_active
    into v_start, v_end, v_warn, v_over
  from pos_private.work_hours_window() w;

  v_applies := v_role in ('STAFF', 'BRANCH_MANAGER');
  v_local := (timezone('Asia/Ho_Chi_Minh', now()))::time;
  v_within := pos_private.work_hours_is_within(v_local, v_start, v_end);
  v_end_at := pos_private.work_hours_next_end_at(v_local, v_start, v_end);

  if v_warn > 0 then
    v_warn_at := v_end_at - make_interval(mins => v_warn);
  end if;

  return jsonb_build_object(
    'ok', true,
    'email', v_email,
    'role', v_role,
    'full_name', v_name,
    'staff_id', v_staff_id,
    'is_shared', v_shared,
    'business_date', (timezone('Asia/Ho_Chi_Minh', now()))::date::text,
    'session_created_at', v_created,
    'session_expires_at', v_expires,
    'otp', jsonb_build_object(
      'required', v_otp_required,
      'verified', v_otp_verified,
      'verified_at', v_verified_at
    ),
    'work_hours', jsonb_build_object(
      'applies', v_applies,
      'within', v_within,
      'start', to_char(v_start, 'HH24:MI'),
      'end', to_char(v_end, 'HH24:MI'),
      'warn_minutes', v_warn,
      'override_active', v_over,
      'end_at', v_end_at,
      'warn_at', v_warn_at
    )
  );
end;
$$;

create or replace function pos_private.get_branch_context()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
set row_security to 'off'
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
    'can_switch', v_role in ('ADMIN', 'ADMIN_VIEWER'),
    'ready', pos_private.multi_branch_ready(),
    'branches', coalesce((
      select jsonb_agg(pos_private.branch_json(b) order by b.sort_order, b.name)
      from public.pos_branches b
      where b.is_active or b.id = v_current
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function pos_private.set_working_branch(p_branch_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_actor text;
  v_role text;
  v_target public.pos_branches%rowtype;
  v_staff_id uuid;
  v_before uuid;
begin
  v_actor := public.tlkv_current_email();
  v_role := coalesce(public.tlkv_staff_role(), '');
  if v_actor = '' or v_role not in ('ADMIN', 'ADMIN_VIEWER') then
    raise exception 'Không đủ quyền thực hiện.' using errcode = '42501';
  end if;
  if v_role = 'ADMIN' then
    perform pos_private.require_admin();
  else
    perform pos_private.require_admin_reader();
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
    raise exception 'Tài khoản chưa có hồ sơ nhân viên, không lưu được cơ sở đang xem' using errcode = 'P0001';
  end if;
  update public.pos_staff
  set working_branch_id = case when v_target.is_main then null else v_target.id end,
      updated_at = now()
  where id = v_staff_id;
  insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
  values (v_actor, 'ADMIN_SWITCH_BRANCH', 'staff', v_staff_id, 'Đổi cơ sở đang làm việc',
    jsonb_build_object('from_branch_id', coalesce(v_before, pos_private.main_branch_id()), 'to_branch_id', v_target.id, 'role', v_role));
  return pos_private.get_branch_context();
end;
$$;

create or replace function pos_private.require_staff_writer()
returns text
language plpgsql
stable
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare
  v_email text := public.tlkv_current_email();
  v_role text := coalesce(public.tlkv_staff_role(), '');
begin
  if v_email = '' then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  if public.tlkv_is_admin() then
    return pos_private.require_admin();
  end if;
  if v_role = 'BRANCH_MANAGER' and public.tlkv_has_pos_access() then
    perform pos_private.assert_session_fresh();
    perform pos_private.assert_work_hours_for_staff();
    return v_email;
  end if;
  raise exception 'Không đủ quyền thực hiện.' using errcode = '42501';
end;
$$;

create or replace function pos_private.assert_branch_manager_staff_target(p_staff public.pos_staff)
returns void
language plpgsql
stable
security definer
set search_path to 'public'
as $$
begin
  if coalesce(public.tlkv_staff_role(), '') <> 'BRANCH_MANAGER' then
    return;
  end if;
  if p_staff.role <> 'STAFF' or p_staff.branch_id is distinct from pos_private.current_branch_id() then
    raise exception 'Quản lý cơ sở chỉ được thao tác nhân viên của cơ sở mình' using errcode = '42501';
  end if;
end;
$$;

create or replace function pos_private.create_staff(
  p_full_name text,
  p_email text,
  p_phone text default null,
  p_role text default 'STAFF',
  p_note text default null,
  p_auth_user_id uuid default null,
  p_is_active boolean default true,
  p_branch_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_actor text;
  v_email text := lower(trim(coalesce(p_email, '')));
  v_name text := trim(coalesce(p_full_name, ''));
  v_role text := upper(trim(coalesce(p_role, 'STAFF')));
  v_id uuid;
  v_branch uuid := coalesce(p_branch_id, pos_private.main_branch_id());
  v_active boolean := coalesce(p_is_active, true);
  v_actor_role text := coalesce(public.tlkv_staff_role(), '');
begin
  v_actor := pos_private.require_staff_writer();
  if v_name = '' then raise exception 'Họ tên bắt buộc' using errcode = 'P0001'; end if;
  if v_email = '' or position('@' in v_email) = 0 then raise exception 'Email không hợp lệ' using errcode = 'P0001'; end if;
  if v_actor_role = 'BRANCH_MANAGER' then
    if v_role <> 'STAFF' then
      raise exception 'Quản lý cơ sở chỉ được tạo nhân viên' using errcode = '42501';
    end if;
    v_branch := pos_private.require_current_branch_id();
  elsif v_role not in ('ADMIN', 'STAFF', 'ADMIN_VIEWER', 'BRANCH_MANAGER') then
    raise exception 'Vai trò không hợp lệ' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.pos_staff where email = v_email) then
    raise exception 'Email nhân viên đã tồn tại' using errcode = '23505';
  end if;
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

create or replace function pos_private.list_staff(
  p_query text default '',
  p_role text default null,
  p_active boolean default null,
  p_limit integer default 50,
  p_offset integer default 0,
  p_branch_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_q text := lower(trim(coalesce(p_query, '')));
  v_limit integer := greatest(1, least(coalesce(p_limit, 50), 200));
  v_offset integer := greatest(0, coalesce(p_offset, 0));
  v_total integer;
  v_items jsonb;
  v_branch uuid := p_branch_id;
begin
  perform pos_private.require_admin_reader();
  if coalesce(public.tlkv_staff_role(), '') = 'BRANCH_MANAGER' then
    v_branch := pos_private.require_current_branch_id();
  end if;
  select count(*)::integer into v_total from public.pos_staff s
  where (v_q = '' or s.full_name ilike '%' || v_q || '%' or s.email ilike '%' || v_q || '%' or coalesce(s.phone, '') ilike '%' || v_q || '%' or s.staff_no ilike '%' || v_q || '%')
    and (p_role is null or s.role = p_role) and (p_active is null or s.is_active = p_active)
    and (v_branch is null or s.branch_id = v_branch);
  select coalesce(jsonb_agg(pos_private.staff_json(x.id) order by x.created_at desc), '[]'::jsonb) into v_items
  from (select s.id, s.created_at from public.pos_staff s
    where (v_q = '' or s.full_name ilike '%' || v_q || '%' or s.email ilike '%' || v_q || '%' or coalesce(s.phone, '') ilike '%' || v_q || '%' or s.staff_no ilike '%' || v_q || '%')
      and (p_role is null or s.role = p_role) and (p_active is null or s.is_active = p_active)
      and (v_branch is null or s.branch_id = v_branch)
    order by s.created_at desc limit v_limit offset v_offset) x;
  return jsonb_build_object('items', v_items, 'total', v_total, 'limit', v_limit, 'offset', v_offset);
end;
$$;

create or replace function pos_private.get_staff(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_staff jsonb;
  v_row public.pos_staff%rowtype;
begin
  perform pos_private.require_admin_reader();
  select * into v_row from public.pos_staff where id = p_id;
  if not found then raise exception 'Không tìm thấy nhân viên' using errcode = 'P0002'; end if;
  perform pos_private.assert_branch_manager_staff_target(v_row);
  v_staff := pos_private.staff_json(p_id);
  return jsonb_build_object('ok', true, 'staff', v_staff);
end;
$$;

create or replace function pos_private.update_staff(
  p_id uuid,
  p_full_name text,
  p_phone text default null,
  p_role text default null,
  p_note text default null,
  p_is_active boolean default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_actor text;
  v_name text := trim(coalesce(p_full_name, ''));
  v_role text;
  v_cur public.pos_staff%rowtype;
begin
  v_actor := pos_private.require_staff_writer();
  select * into v_cur from public.pos_staff where id = p_id;
  if not found then raise exception 'Không tìm thấy nhân viên' using errcode = 'P0002'; end if;
  perform pos_private.assert_branch_manager_staff_target(v_cur);
  if v_name = '' then raise exception 'Họ tên bắt buộc' using errcode = 'P0001'; end if;
  if p_role is not null then
    v_role := upper(trim(p_role));
    if coalesce(public.tlkv_staff_role(), '') = 'BRANCH_MANAGER' and v_role <> 'STAFF' then
      raise exception 'Quản lý cơ sở không được đổi vai trò nhân viên' using errcode = '42501';
    end if;
    if v_role not in ('ADMIN', 'STAFF', 'ADMIN_VIEWER', 'BRANCH_MANAGER') then
      raise exception 'Vai trò không hợp lệ' using errcode = 'P0001';
    end if;
  end if;
  perform pos_private.assert_staff_branch_state(
    coalesce(v_role, v_cur.role), v_cur.branch_id, coalesce(p_is_active, v_cur.is_active));
  update public.pos_staff set full_name = v_name, phone = nullif(trim(coalesce(p_phone, '')), ''),
    role = coalesce(v_role, role), note = nullif(trim(coalesce(p_note, '')), ''),
    is_active = coalesce(p_is_active, is_active),
    working_branch_id = case when coalesce(v_role, role) in ('ADMIN', 'ADMIN_VIEWER') then working_branch_id else null end,
    updated_at = now() where id = p_id;
  insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
  values (v_actor, 'STAFF_UPDATE', 'staff', p_id, 'Cập nhật nhân viên',
    jsonb_build_object('role_before', v_cur.role, 'role_after', coalesce(v_role, v_cur.role)));
  return jsonb_build_object('ok', true, 'staff', pos_private.staff_json(p_id));
end;
$$;

create or replace function pos_private.set_staff_active(p_id uuid, p_is_active boolean)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_actor text;
  v_cur public.pos_staff%rowtype;
begin
  v_actor := pos_private.require_staff_writer();
  select * into v_cur from public.pos_staff where id = p_id;
  if not found then raise exception 'Không tìm thấy nhân viên' using errcode = 'P0002'; end if;
  perform pos_private.assert_branch_manager_staff_target(v_cur);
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

create or replace function pos_private.delete_staff(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_actor text;
  v_email text;
  v_auth uuid;
  v_self text := public.tlkv_current_email();
  v_has_sales boolean;
  v_has_payments boolean;
  v_cur public.pos_staff%rowtype;
begin
  v_actor := pos_private.require_staff_writer();

  select * into v_cur from public.pos_staff where id = p_id;
  if not found then
    raise exception 'Không tìm thấy nhân viên' using errcode = 'P0002';
  end if;
  perform pos_private.assert_branch_manager_staff_target(v_cur);
  v_email := v_cur.email;
  v_auth := v_cur.auth_user_id;

  if v_self <> '' and lower(trim(v_email)) = v_self then
    raise exception 'Không thể xóa tài khoản đang đăng nhập' using errcode = 'P0001';
  end if;

  select exists (
    select 1 from public.pos_sales s where s.operator_staff_id = p_id
  ) into v_has_sales;

  select exists (
    select 1 from public.pos_sale_payments p where p.received_by_staff_id = p_id
  ) into v_has_payments;

  if v_has_sales or v_has_payments then
    raise exception
      'Nhân viên đang có hóa đơn/giao dịch liên quan. Không thể xóa — hãy tắt tài khoản.'
      using errcode = 'P0001';
  end if;

  begin
    delete from public.pos_staff where id = p_id;
  exception
    when foreign_key_violation then
      raise exception
        'Đang có dữ liệu nghiệp vụ không thể xóa. Không thể xóa nhân viên — hãy tắt tài khoản.'
        using errcode = 'P0001';
  end;

  insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
  values (
    v_actor, 'STAFF_DELETE', 'staff', p_id, 'Xóa hồ sơ nhân viên',
    jsonb_build_object('email', v_email, 'auth_user_id', v_auth)
  );

  return jsonb_build_object('ok', true, 'auth_user_id', v_auth, 'email', v_email);
end;
$$;

create or replace function pos_private.print_identity(p_branch_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare
  v_branch public.pos_branches%rowtype;
begin
  if public.tlkv_current_email() = '' or not public.tlkv_has_pos_access() then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  select * into v_branch from public.pos_branches where id = coalesce(p_branch_id, pos_private.main_branch_id());
  if not found then
    raise exception 'Không tìm thấy cơ sở' using errcode = 'P0002';
  end if;
  if v_branch.is_main then
    return jsonb_build_object(
      'branch_id', v_branch.id,
      'is_main', true,
      'address_line', 'Địa chỉ: 322 Nguyễn Trãi, Phường Đại Mỗ, TP.HN',
      'hotline_line', 'Hotline: 099.568.2568',
      'label_address', 'Đc: 322 Nguyễn Trãi, P. Đại Mỗ',
      'company_address', 'Số 322 Nguyễn Trãi, Phường Đại Mỗ, TP Hà Nội',
      'company_phone', '099.568.2568'
    );
  end if;
  return jsonb_build_object(
    'branch_id', v_branch.id,
    'is_main', false,
    'address_line', 'Địa chỉ: ' || coalesce(nullif(btrim(v_branch.address), ''), v_branch.name),
    'hotline_line', 'Hotline: ' || coalesce(nullif(btrim(v_branch.hotline), ''), '—'),
    'label_address', 'Đc: ' || coalesce(nullif(btrim(v_branch.address), ''), v_branch.name),
    'company_address', coalesce(nullif(btrim(v_branch.address), ''), v_branch.name),
    'company_phone', coalesce(nullif(btrim(v_branch.hotline), ''), '')
  );
end;
$$;

create or replace function public.pos_print_identity(p_branch_id uuid default null)
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $$
  select pos_private.print_identity(p_branch_id);
$$;

grant execute on function public.pos_print_identity(uuid) to authenticated;
grant execute on function public.tlkv_has_pos_access() to authenticated, anon;
grant execute on function public.tlkv_can_admin_read() to authenticated;
