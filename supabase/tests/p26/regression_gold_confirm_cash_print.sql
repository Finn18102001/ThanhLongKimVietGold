-- P26 regression (chạy SAU khi nối migration 20261228040859 trong cùng transaction, rồi ROLLBACK).
-- Không ghi dữ liệu thật: confirm thử trên đơn chắc chắn bị chặn (thiếu custody).
create temp table _p26 (case_name text, result text) on commit drop;

do $$
declare v jsonb; v_b boolean; v_msg text;
begin
  -- Quỹ vàng chính: thấy đơn lập trên chính tài khoản đăng nhập dù HĐ restamp sang chủ phiên.
  perform set_config('request.jwt.claims', json_build_object(
    'sub', '3c14a085-7806-49b4-b944-d19871bb990e',
    'email', 'nhanvienthanglongkimviet@gmail.com',
    'role', 'authenticated',
    'session_id', '77e2bf8d-9941-4442-9c17-559edfbd5add')::text, true);
  v := public.pos_employee_sale_list_awaiting_gold(100, 0);
  insert into _p26 values ('qv_main_list_total', v->>'total');
  insert into _p26 values ('qv_main_list_sales', (select string_agg(x->>'saleNo' || ':' || (x->>'canActGold'), ',' order by x->>'saleNo') from jsonb_array_elements(v->'items') x));
  begin
    perform public.pos_employee_sale_confirm_gold((select id from public.pos_sales where sale_no = 'SALE-005837'));
    insert into _p26 values ('qv_main_confirm_005837', 'UNEXPECTED_OK');
  exception when others then
    get stacked diagnostics v_msg = message_text;
    insert into _p26 values ('qv_main_confirm_005837', sqlstate || ' ' || v_msg);
  end;
  begin
    perform public.pos_employee_sale_confirm_gold((select id from public.pos_sales where sale_no = 'SALE-005804'));
    insert into _p26 values ('qv_main_confirm_005804', 'UNEXPECTED_OK');
  exception when others then
    get stacked diagnostics v_msg = message_text;
    insert into _p26 values ('qv_main_confirm_005804', sqlstate || ' ' || v_msg);
  end;
  v_b := public.pos_invoice_cash_fund_can_print('HD006463');
  insert into _p26 values ('qv_main_can_print_HD006463', v_b::text);

  -- Quỹ tiền chính: in được HĐ đã thanh toán đủ + YC-THU đã xác nhận.
  perform set_config('request.jwt.claims', json_build_object(
    'sub', (select id::text from auth.users where email = 'quytienchinh@gmail.com'),
    'email', 'quytienchinh@gmail.com',
    'role', 'authenticated')::text, true);
  insert into _p26 values ('qt_can_print_HD006463_delivered', public.pos_invoice_cash_fund_can_print('HD006463')::text);
  insert into _p26 values ('qt_can_print_HD006604_awaiting_gold', public.pos_invoice_cash_fund_can_print('HD006604')::text);
  insert into _p26 values ('qt_can_print_unknown', public.pos_invoice_cash_fund_can_print('HD-NOT-EXIST')::text);
  v := public.pos_employee_sale_list_awaiting_gold(100, 0);
  insert into _p26 values ('qt_list_canActGold', coalesce((select string_agg(distinct x->>'canActGold', ',') from jsonb_array_elements(v->'items') x), 'no-items'));

  -- NV thường không có Quỹ vàng: thấy đơn của mình nhưng canActGold=false; confirm bị 42501.
  perform set_config('request.jwt.claims', json_build_object(
    'sub', '7599e822-6653-4047-8103-be54a655d7d6',
    'email', 'nguyenphuonganh@gmail.com',
    'role', 'authenticated')::text, true);
  v := public.pos_employee_sale_list_awaiting_gold(100, 0);
  insert into _p26 values ('staff_list_canActGold', coalesce((select string_agg(distinct x->>'canActGold', ',') from jsonb_array_elements(v->'items') x), 'no-items'));
  insert into _p26 values ('staff_can_print_HD006463', public.pos_invoice_cash_fund_can_print('HD006463')::text);
  begin
    perform public.pos_employee_sale_confirm_gold((select id from public.pos_sales where sale_no = 'SALE-005837'));
    insert into _p26 values ('staff_confirm', 'UNEXPECTED_OK');
  exception when others then
    get stacked diagnostics v_msg = message_text;
    insert into _p26 values ('staff_confirm', sqlstate || ' ' || v_msg);
  end;
end $$;

select * from _p26;
