-- P22 MB-22: pos_print_identity(null) lấy cơ sở đang làm việc, không mặc định Cơ sở chính.
-- Cơ sở chính vẫn trả đúng nội dung in hiện tại.
-- Không CREATE TABLE. §32.1 đã đọc.
-- Backup function trước khi replace.

create table if not exists tlkv_backup_20261110._p22q_function_defs as
select n.nspname as schema_name, p.proname, pg_get_function_identity_arguments(p.oid) as args,
       pg_get_functiondef(p.oid) as definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where (n.nspname, p.proname) in (
  ('pos_private', 'print_identity')
);
alter table tlkv_backup_20261110._p22q_function_defs enable row level security;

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
  v_id uuid := coalesce(p_branch_id, pos_private.current_branch_id(), pos_private.main_branch_id());
begin
  if public.tlkv_current_email() = '' or not public.tlkv_has_pos_access() then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  select * into v_branch from public.pos_branches where id = v_id;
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
