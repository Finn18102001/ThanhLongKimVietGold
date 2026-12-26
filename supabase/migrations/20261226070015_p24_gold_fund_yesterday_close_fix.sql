-- P24: tồn cuối hôm qua = tồn hiện tại khi SKU không có biến động từ đầu ngày.
-- Tránh lệch chuỗi ledger khi hai dòng VOID trùng occurred_at/created_at.

create or replace function pos_private.gold_fund_sku_close(p_account_id uuid, p_before timestamptz)
returns table(sku_id uuid, qty integer)
language plpgsql
stable
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare
  r record;
  v_sku uuid;
  v_running integer := 0;
  v_started boolean := false;
  v_moved boolean;
begin
  for r in
    select l.sku_id, l.qty_before, l.qty_after, l.occurred_at, l.created_at, l.id
    from public.pos_employee_gold_ledger l
    where l.account_id = p_account_id
      and l.occurred_at < p_before
    order by l.sku_id, l.occurred_at, l.created_at, l.id
  loop
    if v_sku is distinct from r.sku_id then
      if v_started then
        select exists (
          select 1 from public.pos_employee_gold_ledger l2
          where l2.account_id = p_account_id
            and l2.sku_id = v_sku
            and l2.occurred_at >= p_before
        ) into v_moved;
        sku_id := v_sku;
        if v_moved then
          qty := v_running;
        else
          select coalesce(st.quantity, 0) into qty
          from public.pos_employee_gold_stock st
          where st.account_id = p_account_id and st.sku_id = v_sku;
          qty := coalesce(qty, 0);
        end if;
        return next;
      end if;
      v_sku := r.sku_id;
      v_running := 0;
      v_started := true;
    end if;
    if r.qty_before = v_running then
      v_running := r.qty_after;
    elsif r.qty_after = v_running then
      null;
    else
      v_running := r.qty_after;
    end if;
  end loop;
  if v_started then
    select exists (
      select 1 from public.pos_employee_gold_ledger l2
      where l2.account_id = p_account_id
        and l2.sku_id = v_sku
        and l2.occurred_at >= p_before
    ) into v_moved;
    sku_id := v_sku;
    if v_moved then
      qty := v_running;
    else
      select coalesce(st.quantity, 0) into qty
      from public.pos_employee_gold_stock st
      where st.account_id = p_account_id and st.sku_id = v_sku;
      qty := coalesce(qty, 0);
    end if;
    return next;
  end if;
end;
$$;
