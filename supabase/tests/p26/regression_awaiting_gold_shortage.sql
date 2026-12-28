-- P26b regression (chạy SAU migration 20261228042455 trong cùng transaction, rồi ROLLBACK).
-- Chỉ đọc: kiểm tra goldShortages của 3 đơn còn thiếu hàng (HD006510, HD006511, HD006544).
create temp table _p26b (case_name text, result text) on commit drop;

do $$
declare v jsonb;
begin
  perform set_config('request.jwt.claims', json_build_object(
    'sub', '3c14a085-7806-49b4-b944-d19871bb990e',
    'email', 'nhanvienthanglongkimviet@gmail.com',
    'role', 'authenticated',
    'session_id', '77e2bf8d-9941-4442-9c17-559edfbd5add')::text, true);
  v := public.pos_employee_sale_list_awaiting_gold(100, 0);
  insert into _p26b
  select 'qv_main ' || (x->>'invoiceNo'), (x->'goldShortages')::text
  from jsonb_array_elements(v->'items') x;

  perform set_config('request.jwt.claims', json_build_object(
    'sub', '7599e822-6653-4047-8103-be54a655d7d6',
    'email', 'nguyenphuonganh@gmail.com',
    'role', 'authenticated')::text, true);
  v := public.pos_employee_sale_list_awaiting_gold(100, 0);
  insert into _p26b
  select 'staff_no_fund ' || (x->>'invoiceNo'), (x->'goldShortages')::text
  from jsonb_array_elements(v->'items') x;
end $$;

select * from _p26b order by case_name;
