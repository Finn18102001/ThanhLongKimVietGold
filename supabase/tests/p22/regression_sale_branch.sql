-- P22 lô 3b — hồi quy chứng từ bán hàng theo cơ sở. ECO0692_ANHNT - P22 - 25/12/2026
-- Chạy trong transaction rollback (dry-run) hoặc sau khi áp lô 3b. Không gọi RPC dùng sequence chứng từ.
-- Chứng từ CS2 chỉ được giả lập trong transaction này (gán branch_id cho đơn giữ / đơn bán / hóa đơn / voucher có sẵn).
-- Kết thúc bằng raise exception 'P22_LOT3B_OK …' → mọi thay đổi bị rollback.
do $$
declare
  v_main constant uuid := pos_private.main_branch_id();
  v_cs2 uuid;
  v_cs2_name text;
  v_admin constant text := 'tuananh18101@gmail.com';
  v_sid constant uuid := gen_random_uuid();
  v_staff text;
  v_hold uuid;
  v_hold_customer uuid;
  v_sale uuid;
  v_invoice uuid;
  v_invoice_no text;
  v_voucher uuid;
  v_voucher_code text;
  v_expect text;
  v_err text;
  v_json jsonb;
  v_main_held int;
  v_report text := '';
  r record;
begin
  select id, name into v_cs2, v_cs2_name from public.pos_branches where code = 'CS2';
  v_expect := format('Chứng từ thuộc %s, xử lý tại cơ sở đó.', v_cs2_name);
  select lower(email) into v_staff from public.pos_staff
  where role = 'STAFF' and is_active and branch_id = v_main and email is not null limit 1;

  insert into public.pos_login_otp_verified (session_id, email) values (v_sid, v_admin);
  perform set_config('request.jwt.claims',
    json_build_object('email', v_admin, 'role', 'authenticated', 'session_id', v_sid)::text, true);

  -- T1: hàm dùng chung.
  perform pos_private.assert_doc_branch(v_main);
  perform pos_private.assert_doc_branch(null);
  perform pos_private.assert_doc_readable(v_cs2);
  begin
    perform pos_private.assert_doc_branch(v_cs2);
    raise exception 'T1 FAIL: Cơ sở chính ghi được chứng từ CS2';
  exception when raise_exception then
    get stacked diagnostics v_err = message_text;
    if v_err <> v_expect then raise exception 'T1 FAIL: %', v_err; end if;
  end;
  -- Cơ sở CS2 đã đóng → Cơ sở chính xử lý được (MB-21).
  update public.pos_branches set is_active = false where id = v_cs2;
  perform pos_private.assert_doc_branch(v_cs2);
  update public.pos_branches set is_active = true where id = v_cs2;
  v_report := v_report || 'T1 ok; ';

  -- T2: nhân viên Cơ sở chính không xem được chứng từ CS2 theo id.
  if v_staff is not null then
    perform set_config('request.jwt.claims', json_build_object('email', v_staff, 'role', 'authenticated')::text, true);
    begin
      perform pos_private.assert_doc_readable(v_cs2);
      raise exception 'T2 FAIL: nhân viên xem được chứng từ CS2';
    exception when insufficient_privilege then
      null;
    end;
    perform pos_private.assert_doc_readable(v_main);
    perform set_config('request.jwt.claims',
      json_build_object('email', v_admin, 'role', 'authenticated', 'session_id', v_sid)::text, true);
    v_report := v_report || 'T2 ok; ';
  else
    v_report := v_report || 'T2 skip (không có STAFF); ';
  end if;

  -- T3: đơn giữ thuộc CS2.
  select count(*) into v_main_held from public.pos_held_orders where status = 'HELD' and branch_id = v_main;
  select h.id, h.customer_id into v_hold, v_hold_customer
  from public.pos_held_orders h join public.pos_customers c on c.id = h.customer_id
  where not c.is_walk_in
  order by h.created_at desc limit 1;
  if v_hold is null then raise exception 'T3 SKIP: chưa có đơn giữ của khách thật'; end if;
  update public.pos_held_orders set branch_id = v_cs2, status = 'HELD' where id = v_hold;
  v_json := public.pos_list_held_orders();
  if exists (select 1 from jsonb_array_elements(v_json->'items') e where (e->>'id')::uuid = v_hold) then
    raise exception 'T3 FAIL: danh sách Cơ sở chính có đơn giữ CS2';
  end if;
  if jsonb_array_length(v_json->'items') <> (select count(*) from public.pos_held_orders where status = 'HELD' and branch_id = v_main) then
    raise exception 'T3 FAIL: số đơn giữ Cơ sở chính % sai', jsonb_array_length(v_json->'items');
  end if;
  for r in select * from (values ('get'), ('cancel'), ('save')) as t(op) loop
    begin
      if r.op = 'get' then perform public.pos_get_held_order(v_hold);
      elsif r.op = 'cancel' then perform public.pos_cancel_held_order(v_hold);
      else perform public.pos_save_held_order('[]'::jsonb, v_hold_customer, 'CASH', null, v_hold);
      end if;
      raise exception 'T3 FAIL: % đơn giữ CS2 tại Cơ sở chính', r.op;
    exception when raise_exception then
      get stacked diagnostics v_err = message_text;
      if v_err <> v_expect then raise exception 'T3 FAIL % : %', r.op, v_err; end if;
    end;
  end loop;
  v_report := v_report || 'T3 ok; ';

  -- T4: đơn bán + hóa đơn thuộc CS2.
  select s.id, i.id, i.invoice_no into v_sale, v_invoice, v_invoice_no
  from public.pos_sales s join public.pos_invoices i on i.sale_id = s.id
  where s.status = 'COMPLETED' and i.voided_at is null
  order by s.completed_at desc limit 1;
  update public.pos_sales set branch_id = v_cs2 where id = v_sale;
  update public.pos_invoices set branch_id = v_cs2 where id = v_invoice;
  if public.pos_get_return_invoice(v_invoice_no) is not null then
    raise exception 'T4 FAIL: Cơ sở chính tìm được hóa đơn CS2 để trả hàng';
  end if;
  for r in select * from (values ('void'), ('return'), ('slip'), ('payload'), ('collect'), ('cancel_preorder'),
                                  ('confirm_agreement'), ('prepare_delivery'), ('deliver'), ('fulfill'),
                                  ('cash_request'), ('confirm_gold')) as t(op) loop
    begin
      case r.op
        when 'void' then perform pos_private.void_sale_invoice(v_invoice, 'p22 lot3b test', 'p22-lot3b-' || gen_random_uuid());
        when 'return' then perform pos_private.complete_return('p22-lot3b-' || gen_random_uuid(), v_invoice_no, 'p22 test',
                                     null, 'CASH', null, '[{"sale_item_id":"00000000-0000-0000-0000-000000000000","quantity":1}]'::jsonb);
        when 'slip' then perform public.pos_issue_deposit_slip(v_sale, 'p22-lot3b-' || gen_random_uuid());
        when 'payload' then perform public.pos_save_deposit_doc_payload(v_sale, '{}'::jsonb);
        when 'collect' then perform pos_private.collect_sale_payment(v_sale, 1::bigint, 'CASH', null::text,
                                     'p22-lot3b-' || gen_random_uuid(), null::date, null::uuid, null::text, null::text);
        when 'cancel_preorder' then perform public.pos_cancel_preorder(v_sale, 'p22-lot3b-' || gen_random_uuid(), 'p22 test');
        when 'confirm_agreement' then perform public.pos_confirm_deposit_agreement(v_sale, 'p22-lot3b-' || gen_random_uuid(), null);
        when 'prepare_delivery' then perform public.pos_prepare_deposit_delivery(v_sale, 'p22-lot3b-' || gen_random_uuid());
        when 'deliver' then perform public.pos_deliver_sale_items(v_sale, 'p22-lot3b-' || gen_random_uuid(), '[]'::jsonb, null, true);
        when 'fulfill' then perform public.pos_fulfill_deposit(v_sale, 'p22-lot3b-' || gen_random_uuid(), null);
        when 'cash_request' then perform public.pos_employee_cash_request_create_from_sale(v_sale, 1, null);
        when 'confirm_gold' then perform pos_private.employee_sale_confirm_gold(v_sale);
      end case;
      raise exception 'T4 FAIL: % chứng từ CS2 tại Cơ sở chính', r.op;
    exception when others then
      get stacked diagnostics v_err = message_text;
      if v_err = 'EMP_FUND_FLAG_OFF' then
        v_report := v_report || r.op || ' skip (quỹ NV tắt); ';
      elsif v_err <> v_expect then
        raise exception 'T4 FAIL % : %', r.op, v_err;
      end if;
    end;
  end loop;
  v_report := v_report || 'T4 ok; ';

  -- T5: voucher CS2 không dùng được tại Cơ sở chính (MB-18).
  select id, code into v_voucher, v_voucher_code from public.pos_vouchers order by created_at desc limit 1;
  if v_voucher is not null then
    update public.pos_vouchers set branch_id = v_cs2 where id = v_voucher;
    begin
      perform pos_private.validate_and_record_sale_vouchers(gen_random_uuid(), 1000000,
        jsonb_build_array(jsonb_build_object('voucher_id', v_voucher)));
      raise exception 'T5 FAIL: Cơ sở chính dùng được voucher CS2';
    exception when raise_exception then
      get stacked diagnostics v_err = message_text;
      if v_err <> format('Voucher %s chỉ dùng tại cơ sở tạo voucher.', v_voucher_code) then
        raise exception 'T5 FAIL: %', v_err;
      end if;
    end;
    v_report := v_report || 'T5 ok; ';
  else
    v_report := v_report || 'T5 skip (chưa có voucher); ';
  end if;

  -- T6: admin làm việc ở CS2 → thấy đơn giữ + hóa đơn CS2, assert qua.
  update public.pos_staff set working_branch_id = v_cs2 where lower(email) = v_admin;
  if pos_private.require_current_branch_id() <> v_cs2 then raise exception 'T6 FAIL: cơ sở hiện tại không phải CS2'; end if;
  v_json := public.pos_list_held_orders();
  if jsonb_array_length(v_json->'items') <> 1 or (v_json->'items'->0->>'id')::uuid <> v_hold then
    raise exception 'T6 FAIL: CS2 thấy đơn giữ %', v_json->'items';
  end if;
  if public.pos_get_return_invoice(v_invoice_no) is null then
    raise exception 'T6 FAIL: CS2 không tìm được hóa đơn CS2';
  end if;
  perform pos_private.assert_doc_branch(v_cs2);
  begin
    perform pos_private.assert_doc_branch(v_main);
    raise exception 'T6 FAIL: CS2 ghi được chứng từ Cơ sở chính';
  exception when raise_exception then
    get stacked diagnostics v_err = message_text;
    if v_err not like 'Chứng từ thuộc %, xử lý tại cơ sở đó.' then raise exception 'T6 FAIL: %', v_err; end if;
  end;
  perform public.pos_employee_sale_list_awaiting_gold(20, 0);
  update public.pos_staff set working_branch_id = null where lower(email) = v_admin;
  v_report := v_report || 'T6 ok; ';

  -- T7: Cơ sở chính vẫn chạy bình thường.
  perform public.pos_employee_sale_list_awaiting_gold(20, 0);
  v_json := public.pos_list_held_orders();
  if jsonb_array_length(v_json->'items') <> (select count(*) from public.pos_held_orders where status = 'HELD' and branch_id = v_main) then
    raise exception 'T7 FAIL: danh sách đơn giữ Cơ sở chính lệch';
  end if;
  v_report := v_report || 'T7 ok; ';

  -- T8: email lạ → chặn.
  perform set_config('request.jwt.claims', json_build_object('email', 'p22-unknown@example.invalid', 'role', 'authenticated')::text, true);
  begin
    perform pos_private.assert_doc_branch(v_main);
    raise exception 'T8 FAIL: email lạ qua được assert_doc_branch';
  exception when insufficient_privilege then
    v_report := v_report || 'T8 ok';
  end;

  raise exception 'P22_LOT3B_OK %', v_report;
end $$;
