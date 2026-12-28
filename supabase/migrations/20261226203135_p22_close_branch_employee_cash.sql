-- P22 MB-21: ngừng cơ sở chuyển số dư quỹ tiền NV về quỹ Cơ sở chính bằng sổ cái.
-- Không gọi employee_cash_post vì hàm đó assert cơ sở đang làm việc (ADMIN đang ở MAIN).
-- Không CREATE TABLE. §32.1 đã đọc.

create table if not exists tlkv_backup_20261110._p22r_function_defs as
select n.nspname as schema_name, p.proname, pg_get_function_identity_arguments(p.oid) as args,
       pg_get_functiondef(p.oid) as definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where (n.nspname, p.proname) in (
  ('pos_private', 'close_branch')
);
alter table tlkv_backup_20261110._p22r_function_defs enable row level security;

create or replace function pos_private.move_employee_cash_on_close(p_branch_id uuid, p_actor text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_src public.pos_employee_cash_accounts%rowtype;
  v_dst public.pos_cash_accounts%rowtype;
  v_main uuid := pos_private.main_branch_id();
  v_amt bigint;
  v_group uuid;
  v_kind text;
  v_bucket bigint;
begin
  for v_src in
    select * from public.pos_employee_cash_accounts
    where branch_id = p_branch_id
      and (coalesce(cash_balance_dong, 0) > 0 or coalesce(bank_balance_dong, 0) > 0)
    for update
  loop
    foreach v_kind in array array['CASH', 'BANK']
    loop
      v_bucket := case when v_kind = 'CASH' then coalesce(v_src.cash_balance_dong, 0) else coalesce(v_src.bank_balance_dong, 0) end;
      if v_bucket <= 0 then
        continue;
      end if;
      select * into v_dst
      from public.pos_cash_accounts
      where branch_id = v_main
        and account_type = v_kind
        and code in ('CASH-001', 'BANK-001')
      for update;
      if not found then
        raise exception 'Cơ sở chính chưa có quỹ % để nhận số dư', v_kind using errcode = 'P0001';
      end if;
      v_amt := v_bucket;
      v_group := gen_random_uuid();
      insert into public.pos_employee_cash_ledger (
        account_id, txn_type, direction, amount_dong, money_kind,
        balance_before_dong, balance_after_dong, content, reason,
        reference_type, reference_id, actor_email, occurred_at, branch_id, transfer_group_id
      ) values (
        v_src.id, 'TRANSFER', 'OUT', v_amt, v_kind,
        v_src.balance_dong, v_src.balance_dong - v_amt,
        'Ngừng cơ sở chuyển quỹ NV về Cơ sở chính', 'branch_close',
        'branch_close', p_branch_id, p_actor, now(), p_branch_id, v_group
      );
      if v_kind = 'CASH' then
        update public.pos_employee_cash_accounts
        set balance_dong = balance_dong - v_amt,
            cash_balance_dong = cash_balance_dong - v_amt,
            updated_at = now()
        where id = v_src.id;
      else
        update public.pos_employee_cash_accounts
        set balance_dong = balance_dong - v_amt,
            bank_balance_dong = bank_balance_dong - v_amt,
            updated_at = now()
        where id = v_src.id;
      end if;
      select * into v_src from public.pos_employee_cash_accounts where id = v_src.id;

      insert into public.pos_cash_ledger (
        account_id, txn_type, direction, amount_dong, balance_before_dong, balance_after_dong,
        content, reference_type, reference_id, actor_email, occurred_at, branch_id, transfer_group_id
      ) values (
        v_dst.id, 'TRANSFER', 'IN', v_amt, v_dst.balance_dong, v_dst.balance_dong + v_amt,
        'Nhận quỹ NV từ cơ sở ngừng', 'branch_close', p_branch_id, p_actor, now(), v_main, v_group
      );
      update public.pos_cash_accounts
      set balance_dong = balance_dong + v_amt, updated_at = now()
      where id = v_dst.id;
    end loop;
  end loop;
end;
$$;

create or replace function pos_private.close_branch(p_branch_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_actor text;
  v_branch public.pos_branches%rowtype;
  v_main uuid := pos_private.main_branch_id();
  v_items jsonb;
  v_transfer jsonb;
  v_gold record;
begin
  v_actor := pos_private.require_admin();
  select * into v_branch from public.pos_branches where id = p_branch_id for update;
  if not found then raise exception 'Không tìm thấy cơ sở' using errcode = 'P0002'; end if;
  if v_branch.is_main then
    raise exception 'Không ngừng Cơ sở chính' using errcode = 'P0001';
  end if;
  if not v_branch.is_active then
    raise exception 'Cơ sở đã ngừng hoạt động' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.pos_work_shifts s
    where s.branch_id = p_branch_id and s.status = 'active'
  ) then
    raise exception 'Còn ca đang mở tại cơ sở' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.pos_branch_transfers t
    where t.status in ('IN_TRANSIT', 'DISCREPANCY')
      and (t.from_branch_id = p_branch_id or t.to_branch_id = p_branch_id)
  ) then
    raise exception 'Còn phiếu luân chuyển đang đi hoặc lệch chưa xử lý' using errcode = 'P0001';
  end if;

  for v_gold in
    select gs.account_id, gs.sku_id, gs.quantity
    from public.pos_employee_gold_stock gs
    where gs.branch_id = p_branch_id and gs.quantity > 0
    for update
  loop
    perform pos_private.ensure_stock_row(p_branch_id, v_gold.sku_id);
    perform pos_private.apply_stock_change_at(
      p_branch_id, v_gold.sku_id, v_gold.quantity, 'TRANSFER_IN',
      'Hoàn quỹ vàng NV khi ngừng cơ sở', 'branch_close', p_branch_id, v_actor, null, null
    );
    insert into public.pos_employee_gold_ledger (
      account_id, sku_id, txn_type, direction, quantity, qty_before, qty_after,
      content, actor_email, occurred_at, branch_id
    ) values (
      v_gold.account_id, v_gold.sku_id, 'TRANSFER', 'OUT', v_gold.quantity, v_gold.quantity, 0,
      'Ngừng cơ sở hoàn vàng về kho', v_actor, now(), p_branch_id
    );
    update public.pos_employee_gold_stock
    set quantity = 0, updated_at = now()
    where account_id = v_gold.account_id and sku_id = v_gold.sku_id;
  end loop;

  perform pos_private.move_employee_cash_on_close(p_branch_id, v_actor);
  perform pos_private.move_branch_cash_on_close(p_branch_id, v_actor);

  select coalesce(jsonb_agg(jsonb_build_object('sku_id', s.sku_id, 'quantity', s.quantity)), '[]'::jsonb)
    into v_items
  from public.pos_inventory_stock s
  where s.branch_id = p_branch_id and s.quantity > 0;

  if jsonb_array_length(v_items) > 0 then
    if exists (
      select 1
      from public.pos_inventory_stock s
      join public.pos_inventory_units u on u.sku_id = s.sku_id and u.branch_id = s.branch_id and u.status = 'IN_STOCK'
      where s.branch_id = p_branch_id and s.quantity > 0
    ) then
      select coalesce(jsonb_agg(line), '[]'::jsonb) into v_items
      from (
        select jsonb_build_object('sku_id', s.sku_id, 'quantity', s.quantity) as line
        from public.pos_inventory_stock s
        where s.branch_id = p_branch_id and s.quantity > 0
          and not exists (
            select 1 from public.pos_inventory_units u
            where u.sku_id = s.sku_id and u.branch_id = p_branch_id and u.status = 'IN_STOCK'
          )
        union all
        select jsonb_build_object('sku_id', p.sku_id, 'quantity', 1, 'msp', p.msp)
        from public.pos_label_pieces p
        join public.pos_inventory_units u on u.id = p.unit_id
        where p.branch_id = p_branch_id and u.status = 'IN_STOCK'
      ) x;
    end if;
    v_transfer := pos_private.create_branch_transfer(v_main, v_items, 'Đóng cơ sở', p_branch_id, true);
  end if;

  update public.pos_staff
  set branch_id = v_main, working_branch_id = null, updated_at = now()
  where branch_id = p_branch_id;

  update public.pos_branches
  set is_active = false, updated_at = now()
  where id = p_branch_id;

  insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
  values (v_actor, 'BRANCH_CLOSE', 'branch', p_branch_id, 'Ngừng cơ sở',
    jsonb_build_object('transfer', v_transfer));

  return jsonb_build_object('ok', true, 'branch_id', p_branch_id, 'transfer', v_transfer);
end;
$$;
