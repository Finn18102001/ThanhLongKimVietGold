-- Invoice tab print gate: any POS user may learn whether Quỹ tiền confirmed a sale YC-THU.
-- Direct SELECT on pos_employee_cash_requests is limited to admin / cash staff (RLS).

create or replace function public.pos_sale_cash_fund_confirmed(p_sale_id uuid)
returns boolean
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  perform pos_private.require_pos_user();
  if p_sale_id is null then
    return false;
  end if;
  return exists (
    select 1
    from public.pos_employee_cash_requests r
    where r.source_type = 'sale'
      and r.source_id = p_sale_id
      and r.kind = 'THU'
      and r.status = 'CONFIRMED'
  );
end;
$$;

revoke all on function public.pos_sale_cash_fund_confirmed(uuid) from public, anon;
grant execute on function public.pos_sale_cash_fund_confirmed(uuid) to authenticated, service_role;
