-- P21b: PROCESSING_FACILITY được đăng nhập POS.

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
      and s.role in (
        'ADMIN', 'STAFF', 'ADMIN_VIEWER', 'BRANCH_MANAGER', 'CUSTOMER_CARE', 'PROCESSING_FACILITY'
      )
  );
end;
$$;