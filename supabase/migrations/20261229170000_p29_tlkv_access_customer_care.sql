-- P29: CUSTOMER_CARE được coi là có quyền POS + giờ làm như STAFF.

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
      and s.role in ('ADMIN', 'STAFF', 'ADMIN_VIEWER', 'BRANCH_MANAGER', 'CUSTOMER_CARE')
  );
end;
$$;

do $patch$
declare
  def text;
begin
  select pg_get_functiondef('pos_private.get_session()'::regprocedure) into def;
  if def is not null and def !~ 'CUSTOMER_CARE' then
    def := replace(def, 'v_applies := v_role in (''STAFF'', ''BRANCH_MANAGER'');',
      'v_applies := v_role in (''STAFF'', ''BRANCH_MANAGER'', ''CUSTOMER_CARE'');');
    execute def;
  end if;
end;
$patch$;