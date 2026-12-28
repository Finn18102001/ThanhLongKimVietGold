-- START - ECO0692_ANHNT - P26 - 28/12/2026
-- Chạy thử: migration p26f + file này trong MỘT transaction; cuối raise → rollback, không ghi gì.
-- Dùng phiên quỹ thật đang ACTIVE (giả JWT có session_id) — giữ khóa vài giây, chạy lúc vắng giao dịch.
set local lock_timeout = '3s';

do $$
declare
  v_me text := current_user;
  r jsonb := '{}'::jsonb;
  v_res jsonb;
  v_disc uuid := '850119c0-49ab-4725-a4c9-fa513f4ae6a4';
  v_disc2 uuid;
  v_disc3 uuid;
  j1 uuid := '1ffe25df-6645-48e1-b416-92045e148ab6';
  j2 uuid := '20719ebb-0878-4177-b0ef-5101e48944c0';
  i1 uuid := 'b32d7cab-233b-4ef8-b47d-faa4da06db39';
  v_acc uuid;
  v_branch uuid := '00000000-0000-0000-0000-000000000001';
  fi1 int; si1 int; fj1 int; sj1 int;
  fi1b int; si1b int; fj1b int; sj1b int;
  v_state jsonb;
  v_sys jsonb;
  v_cash bigint;
  v_bank bigint;
  v_fake uuid;
  v_main uuid;
  n int;
begin
  select id into v_acc from public.pos_employee_gold_accounts where code = 'QV-000002';

  -- ===== Admin: giải quyết lệch vàng
  perform set_config('request.jwt.claims', json_build_object('sub', '32b02a9b-d5d5-417c-abce-e5fc4835b2f3',
    'email', 'tuananh18101@gmail.com', 'role', 'authenticated', 'session_id', '03602f0a-afac-4273-be4e-5805ee529bda')::text, true);
  perform set_config('role', 'authenticated', true);

  begin
    perform public.pos_gold_fund_resolve_discrepancy(v_disc, 'COUNTED_OK', 'x', 'SYSTEM', '[]'::jsonb);
    r := r || '{"t1_no_lines":"NO_ERROR"}';
  exception when others then r := r || jsonb_build_object('t1_no_lines', sqlerrm); end;

  begin
    perform public.pos_gold_fund_resolve_discrepancy(v_disc, 'COUNTED_OK', '', 'SYSTEM',
      jsonb_build_array(jsonb_build_object('skuId', j1, 'quantity', 21), jsonb_build_object('skuId', i1, 'quantity', 12)));
    r := r || '{"t2_no_reason":"NO_ERROR"}';
  exception when others then r := r || jsonb_build_object('t2_no_reason', sqlerrm); end;

  begin
    perform public.pos_gold_fund_resolve_discrepancy(v_disc, 'COUNTED_OK', 'x', 'SYSTEM',
      jsonb_build_array(jsonb_build_object('skuId', j1, 'quantity', 20), jsonb_build_object('skuId', i1, 'quantity', 12)));
    r := r || '{"t3_mismatch":"NO_ERROR"}';
  exception when others then r := r || jsonb_build_object('t3_mismatch', sqlerrm); end;

  begin
    perform public.pos_gold_fund_resolve_discrepancy(v_disc, 'COUNTED_OK', 'x', null,
      jsonb_build_array(jsonb_build_object('skuId', j1, 'quantity', 21), jsonb_build_object('skuId', i1, 'quantity', 12)));
    r := r || '{"t4_no_basis":"NO_ERROR"}';
  exception when others then r := r || jsonb_build_object('t4_no_basis', sqlerrm); end;

  begin
    perform public.pos_gold_fund_resolve_discrepancy(v_disc, 'COUNTED_OK', 'x', 'SYSTEM',
      jsonb_build_array(jsonb_build_object('skuId', j1, 'quantity', 21), jsonb_build_object('skuId', j1, 'quantity', 0)));
    r := r || '{"t4b_dup_or_zero":"NO_ERROR"}';
  exception when others then r := r || jsonb_build_object('t4b_dup_or_zero', sqlerrm); end;

  v_res := public.pos_gold_fund_resolve_discrepancy(v_disc, 'COUNTED_OK', 'NV đếm nhầm', 'SYSTEM',
    jsonb_build_array(jsonb_build_object('skuId', j1, 'quantity', 20), jsonb_build_object('skuId', j2, 'quantity', 1),
      jsonb_build_object('skuId', i1, 'quantity', 12)));
  perform set_config('role', v_me, true);
  select count(*) into n from public.pos_gold_fund_discrepancy_lines where discrepancy_id = v_disc and fund_ledger_id is null;
  r := r || jsonb_build_object('t5_system_ok', v_res->>'code', 't5_lines_no_ledger', n,
    't5_status', (select status || '/' || resolution_basis from public.pos_gold_fund_discrepancies where id = v_disc));

  -- Phiếu giả lệch âm để thử «Số nhân viên đếm đúng» (IN + OUT)
  insert into public.pos_gold_fund_discrepancies (code, branch_id, session_id, gold_account_id, login_email, owner_email,
    owner_name, session_opened_at, system_jewelry, system_investment, system_other, counted_jewelry, counted_investment,
    counted_other, diff_jewelry, diff_investment, diff_other)
  select 'LV-TEST1', v_branch, id, v_acc, 'test', 'test', 'test', now(), 0, 0, 0, 0, 0, 0, 1, -2, 0
  from public.pos_gold_fund_sessions s where gold_account_id = v_acc
    and not exists (select 1 from public.pos_gold_fund_discrepancies d where d.session_id = s.id)
  order by opened_at desc limit 1
  returning id into v_disc2;
  insert into public.pos_gold_fund_discrepancies (code, branch_id, session_id, gold_account_id, login_email, owner_email,
    owner_name, session_opened_at, system_jewelry, system_investment, system_other, counted_jewelry, counted_investment,
    counted_other, diff_jewelry, diff_investment, diff_other, phase)
  select 'LV-TEST2', v_branch, id, v_acc, 'test', 'test', 'test', now(), 0, 0, 0, 0, 0, 0, 0, -100000, 0, 'CLOSING'
  from public.pos_gold_fund_sessions s where gold_account_id = v_acc
    and not exists (select 1 from public.pos_gold_fund_discrepancies d where d.session_id = s.id)
  order by opened_at desc limit 1
  returning id into v_disc3;

  select coalesce((select quantity from public.pos_employee_gold_stock where account_id = v_acc and sku_id = i1), 0) into fi1;
  select coalesce((select quantity from public.pos_inventory_stock where sku_id = i1 and branch_id = v_branch), 0) into si1;
  select coalesce((select quantity from public.pos_employee_gold_stock where account_id = v_acc and sku_id = j1), 0) into fj1;
  select coalesce((select quantity from public.pos_inventory_stock where sku_id = j1 and branch_id = v_branch), 0) into sj1;

  perform set_config('role', 'authenticated', true);
  v_res := public.pos_gold_fund_resolve_discrepancy(v_disc2, 'COUNTED_OK', 'Thiếu 2 BLV, dư 1 TS', 'COUNTED',
    jsonb_build_array(jsonb_build_object('skuId', i1, 'quantity', -2), jsonb_build_object('skuId', j1, 'quantity', 1)));
  begin
    perform public.pos_gold_fund_resolve_discrepancy(v_disc3, 'COUNTED_OK', 'x', 'COUNTED',
      jsonb_build_array(jsonb_build_object('skuId', i1, 'quantity', -100000)));
    r := r || '{"t7_insufficient":"NO_ERROR"}';
  exception when others then r := r || jsonb_build_object('t7_insufficient', sqlerrm); end;
  execute 'set constraints all immediate';
  perform set_config('role', v_me, true);

  select coalesce((select quantity from public.pos_employee_gold_stock where account_id = v_acc and sku_id = i1), 0) into fi1b;
  select coalesce((select quantity from public.pos_inventory_stock where sku_id = i1 and branch_id = v_branch), 0) into si1b;
  select coalesce((select quantity from public.pos_employee_gold_stock where account_id = v_acc and sku_id = j1), 0) into fj1b;
  select coalesce((select quantity from public.pos_inventory_stock where sku_id = j1 and branch_id = v_branch), 0) into sj1b;
  select count(*) into n from public.pos_employee_gold_ledger l
  where l.txn_type = 'STORE_OUT_SYNC' and l.source_row_id in (
    select inventory_txn_id from public.pos_gold_fund_discrepancy_lines where discrepancy_id = v_disc2);
  r := r || jsonb_build_object('t6_counted',
    format('fund i1 %s->%s store i1 %s->%s fund j1 %s->%s store j1 %s->%s store_out_sync=%s ledgers=%s',
      fi1, fi1b, si1, si1b, fj1, fj1b, sj1, sj1b, n,
      (select count(*) from public.pos_gold_fund_discrepancy_lines where discrepancy_id = v_disc2
        and fund_ledger_id is not null and inventory_txn_id is not null)));

  perform set_config('role', 'authenticated', true);
  v_res := public.pos_gold_fund_list_discrepancies('RESOLVED', 5, 0);
  r := r || jsonb_build_object('t8_list_lines', (select jsonb_array_length(x->'lines') from jsonb_array_elements(v_res->'items') x
    where x->>'code' = 'LV-000003'));
  v_res := public.pos_gold_fund_discrepancy_sku_options(v_disc, null);
  r := r || jsonb_build_object('t9_sku_default', jsonb_array_length(v_res->'items'));
  v_res := public.pos_gold_fund_discrepancy_sku_options(v_disc, 'tlkv-blv');
  r := r || jsonb_build_object('t9_sku_query', jsonb_array_length(v_res->'items'));
  perform set_config('role', v_me, true);

  -- ===== Đóng ca quỹ vàng chính (phiên giả, không gắn auth session)
  perform pos_private.gold_fund_reconcile();
  insert into public.pos_gold_fund_sessions (branch_id, gold_account_id, fund_role, login_email,
    owner_staff_id, owner_email, owner_name)
  select v_branch, v_acc, 'MAIN', 'nhanvienthanglongkimviet@gmail.com', owner_staff_id, owner_email, owner_name
  from public.pos_gold_fund_sessions where id = 'b5383a29-c15f-43a8-9101-e8f3b993d703'
  returning id into v_main;
  perform set_config('request.jwt.claims', json_build_object('sub', '3c14a085-7806-49b4-b944-d19871bb990e',
    'email', 'nhanvienthanglongkimviet@gmail.com', 'role', 'authenticated')::text, true);
  perform set_config('role', 'authenticated', true);
  v_state := public.pos_gold_fund_my_state();
  v_sys := v_state->'system';
  begin
    perform public.pos_gold_fund_shift_close(0, 0, 0, 1, 1, 1);
    r := r || '{"g1_changed":"NO_ERROR"}';
  exception when others then r := r || jsonb_build_object('g1_changed', sqlerrm); end;
  v_res := public.pos_gold_fund_shift_close((v_sys->>'jewelry')::int, (v_sys->>'investment')::int, (v_sys->>'other')::int,
    (v_sys->>'jewelry')::int + 1, (v_sys->>'investment')::int, (v_sys->>'other')::int);
  r := r || jsonb_build_object('g2_close', v_res);
  v_state := public.pos_gold_fund_my_state();
  r := r || jsonb_build_object('g2_needs_opening_after', v_state->'needsOpening');
  perform set_config('role', v_me, true);
  r := r || jsonb_build_object('g2_session', (select status || '/' || close_reason || '/' || close_check || '/' || close_diff_jewelry
    from public.pos_gold_fund_sessions where id = v_main),
    'g2_disc_phase', (select phase from public.pos_gold_fund_discrepancies where code = v_res->>'discrepancyCode'),
    'g0_reconcile_old', (select status || '/' || close_reason || '/' || coalesce(close_check, 'null')
      from public.pos_gold_fund_sessions where id = 'b5383a29-c15f-43a8-9101-e8f3b993d703'));

  -- Phiên quỹ chính đóng không qua kiểm kê → UNCHECKED
  insert into public.pos_gold_fund_sessions (branch_id, gold_account_id, fund_role, login_email,
    owner_staff_id, owner_email, owner_name)
  select v_branch, v_acc, 'MAIN', 'nhanvienthanglongkimviet@gmail.com', owner_staff_id, owner_email, owner_name
  from public.pos_gold_fund_sessions where id = 'b5383a29-c15f-43a8-9101-e8f3b993d703'
  returning id into v_fake;
  perform set_config('role', 'authenticated', true);
  perform public.pos_gold_fund_close_session('logout');
  perform set_config('role', v_me, true);
  r := r || jsonb_build_object('g3_logout_check', (select close_reason || '/' || close_check from public.pos_gold_fund_sessions where id = v_fake));

  -- ===== Đóng ca quỹ tiền chính
  perform set_config('request.jwt.claims', json_build_object('sub', '9ef447a8-0840-43ca-a32d-1af22b84ca6e',
    'email', 'quytienchinh@gmail.com', 'role', 'authenticated',
    'session_id', '3545d5d5-b0ea-472e-89ee-d2d3617b4dba')::text, true);
  perform set_config('role', 'authenticated', true);
  v_state := public.pos_cash_fund_my_state();
  v_cash := (v_state->'storeCash'->>'balanceDong')::bigint;
  v_bank := (v_state->'storeBank'->>'balanceDong')::bigint;
  v_res := public.pos_cash_fund_shift_close(v_cash, v_bank, v_cash, v_bank);
  r := r || jsonb_build_object('c1_close', v_res);
  perform set_config('role', v_me, true);
  r := r || jsonb_build_object('c1_session', (select status || '/' || close_reason || '/' || close_check
    from public.pos_cash_fund_sessions where id = '69a9776c-1fd1-4434-a9c4-49b9ced6d64b'),
    'c1_sub', (select string_agg(status || '/' || close_reason || '/' || coalesce(close_check, 'null'), ',')
    from public.pos_cash_fund_sessions where parent_session_id = '69a9776c-1fd1-4434-a9c4-49b9ced6d64b'
      and closed_at >= now()));

  -- ===== Admin: badge + danh sách chưa kiểm tồn
  perform set_config('request.jwt.claims', json_build_object('sub', '32b02a9b-d5d5-417c-abce-e5fc4835b2f3',
    'email', 'tuananh18101@gmail.com', 'role', 'authenticated', 'session_id', '03602f0a-afac-4273-be4e-5805ee529bda')::text, true);
  perform set_config('role', 'authenticated', true);
  r := r || jsonb_build_object('b_gold', public.pos_gold_fund_discrepancy_badge(),
    'b_cash', public.pos_cash_fund_discrepancy_badge(),
    'l_gold_unchecked', (public.pos_gold_fund_session_list(true, 5, 0))->'total',
    'l_cash_unchecked', (public.pos_cash_fund_unchecked_sessions(5, 0))->'total',
    'l_cash_phase', (select x->>'phase' from jsonb_array_elements((public.pos_cash_fund_discrepancy_list('OPEN', null, null, null, 1, 0))->'items') x limit 1));
  perform public.pos_gold_fund_mark_discrepancies_seen();
  r := r || jsonb_build_object('b_gold_after_seen', public.pos_gold_fund_discrepancy_badge());
  perform set_config('role', v_me, true);

  raise exception 'P26F RESULT %', r;
end $$;
-- END - ECO0692_ANHNT - P26 - 28/12/2026
