-- START - ECO0692_ANHNT - P26 - 28/12/2026
-- P26c regression (chạy SAU migration 20261228043329 trong cùng transaction, rồi ROLLBACK).
-- require_admin cần OTP thật → stub trong transaction test (bị ROLLBACK cùng).
create temp table _p26c (case_name text, result text) on commit drop;

create or replace function pos_private.require_admin()
returns text language sql stable as $$ select 'tuananh18101@gmail.com'::text $$;

select set_config('request.jwt.claims', json_build_object(
  'sub', (select id from auth.users where email = 'tuananh18101@gmail.com'),
  'email', 'tuananh18101@gmail.com',
  'role', 'authenticated')::text, true);

do $$
declare
  v_id uuid := (select id from public.pos_cash_fund_discrepancies where code = 'LT-000003');
  v_cash uuid := 'aa3baf5f-24fa-43c5-9291-c0fa405b54c3';
  v_bank uuid := '34417815-1a94-4837-a200-83fa7e2d1114';
  v_cash0 bigint := (select balance_dong from public.pos_cash_accounts where id = v_cash);
  v_bank0 bigint := (select balance_dong from public.pos_cash_accounts where id = v_bank);
  v jsonb;
  v_msg text;
begin
  -- 1. COUNTED_OK thiếu basis → chặn.
  begin
    perform public.pos_cash_fund_discrepancy_resolve(v_id, 'COUNTED_OK', null, null);
    v_msg := 'NOT BLOCKED';
  exception when others then v_msg := sqlerrm;
  end;
  insert into _p26c values ('1 counted_ok_no_basis', v_msg);

  -- 2. SYSTEM → không ghi sổ, số dư giữ nguyên (sub-block bị undo).
  begin
    v := public.pos_cash_fund_discrepancy_resolve(v_id, 'COUNTED_OK', null, 'SYSTEM');
    v_msg := format('ret=%s basis=%s ledgers=%s cashDelta=%s bankDelta=%s', v,
      (select resolution_basis from public.pos_cash_fund_discrepancies where id = v_id),
      (select count(*) from public.pos_cash_ledger where reference_id = v_id),
      (select balance_dong from public.pos_cash_accounts where id = v_cash) - v_cash0,
      (select balance_dong from public.pos_cash_accounts where id = v_bank) - v_bank0);
    raise exception 'undo';
  exception when others then
    if sqlerrm <> 'undo' then v_msg := 'ERR ' || sqlerrm; end if;
  end;
  insert into _p26c values ('2 system', v_msg);

  -- 3. Chênh âm vượt số dư → báo đang có / cần / thiếu, không ghi.
  begin
    update public.pos_cash_fund_discrepancies set diff_cash_dong = -(v_cash0 + 1000) where id = v_id;
    perform public.pos_cash_fund_discrepancy_resolve(v_id, 'COUNTED_OK', null, 'COUNTED');
    v_msg := 'NOT BLOCKED';
    raise exception 'undo';
  exception when others then
    if sqlerrm <> 'undo' then v_msg := sqlerrm; end if;
  end;
  insert into _p26c values ('3 insufficient', v_msg);

  -- 4. MISSING_IN_OUT kèm basis → basis bị bỏ, không ghi sổ.
  begin
    v := public.pos_cash_fund_discrepancy_resolve(v_id, 'MISSING_IN_OUT', 'test', 'COUNTED');
    v_msg := format('basis=%s ledgers=%s',
      coalesce((select resolution_basis from public.pos_cash_fund_discrepancies where id = v_id), 'NULL'),
      (select count(*) from public.pos_cash_ledger where reference_id = v_id));
    raise exception 'undo';
  exception when others then
    if sqlerrm <> 'undo' then v_msg := 'ERR ' || sqlerrm; end if;
  end;
  insert into _p26c values ('4 missing_ignores_basis', v_msg);

  -- 5. COUNTED → 2 bút toán IN theo chênh, số dư cộng đúng, gọi lại idempotent.
  v := public.pos_cash_fund_discrepancy_resolve(v_id, 'COUNTED_OK', null, 'COUNTED');
  insert into _p26c values ('5 counted ret', v::text);
  insert into _p26c
  select '5 counted ledger ' || a.code,
    format('%s %s %s before=%s after=%s ref=%s src=%s actor=%s | %s',
      l.txn_type, l.direction, l.amount_dong, l.balance_before_dong, l.balance_after_dong,
      l.reference_code, l.source_table, l.actor_email, l.content)
  from public.pos_cash_ledger l join public.pos_cash_accounts a on a.id = l.account_id
  where l.reference_id = v_id;
  insert into _p26c values ('5 counted deltas', format('cash=%s bank=%s',
    (select balance_dong from public.pos_cash_accounts where id = v_cash) - v_cash0,
    (select balance_dong from public.pos_cash_accounts where id = v_bank) - v_bank0));
  insert into _p26c values ('5 counted row', (select format('%s %s %s', status, resolution_type, resolution_basis)
    from public.pos_cash_fund_discrepancies where id = v_id));
  v := public.pos_cash_fund_discrepancy_resolve(v_id, 'COUNTED_OK', null, 'COUNTED');
  insert into _p26c values ('5 counted again', v::text || ' ledgers=' ||
    (select count(*) from public.pos_cash_ledger where reference_id = v_id));
  insert into _p26c values ('5 audit', (select payload::text from public.pos_audit_log
    where entity_id = v_id and action = 'CASH_FUND_DISCREPANCY_RESOLVE' order by created_at desc limit 1));
end $$;

select * from _p26c order by case_name;
-- END - ECO0692_ANHNT - P26 - 28/12/2026
