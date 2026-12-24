-- P22 Giai đoạn 1 — xác định cơ sở theo email (khớp tlkv_current_email / tlkv_staff_role),
-- vì pos_staff.auth_user_id có thể null.
-- Email trong tlkv_admin_emails() (chủ cửa hàng) không cần dòng pos_staff → cơ sở chính.
-- Không xác định được → null; caller phải chặn, không fallback.

drop function if exists pos_private.current_branch_id();
drop function if exists pos_private.staff_branch_id(uuid);

create or replace function pos_private.staff_branch_id(p_email text)
returns uuid
language plpgsql
stable
security definer
set search_path = public
set row_security = off
as $$
declare
  v_email text := lower(trim(coalesce(p_email, '')));
  v_branch uuid;
begin
  if v_email = '' then
    return null;
  end if;
  select s.branch_id into v_branch
  from public.pos_staff s
  where lower(trim(s.email)) = v_email and s.is_active
  limit 1;
  if v_branch is not null then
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

create or replace function pos_private.current_branch_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select pos_private.staff_branch_id(public.tlkv_current_email())
$$;

revoke all on function pos_private.staff_branch_id(text) from public;
revoke all on function pos_private.current_branch_id() from public;
