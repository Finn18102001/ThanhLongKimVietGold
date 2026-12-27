-- P22 lô 5 — hồi quy RLS theo cơ sở. Kết thúc raise 'P22_LOT5_OK …' để rollback.
do $$
declare
  v_cs2 uuid;
  v_staff constant text := 'buithihoa@gmail.com';
  v_admin constant text := 'tuananh18101@gmail.com';
  v_voucher uuid;
  v_invoice uuid;
  v_customer uuid;
  v_seen int;
  v_rpc jsonb;
  v_report text := '';
begin
  select id into v_cs2 from public.pos_branches where code = 'CS2';
  select id into v_voucher from public.pos_vouchers order by created_at desc limit 1;
  select i.id, i.customer_id into v_invoice, v_customer
  from public.pos_invoices i
  join public.pos_sales s on s.id = i.sale_id
  where i.customer_id is not null
    and s.status = 'COMPLETED'
  order by i.issued_at desc
  limit 1;

  if v_voucher is null or v_invoice is null then
    raise exception 'P22_LOT5_FAIL thiếu voucher hoặc hóa đơn để giả lập';
  end if;

  update public.pos_vouchers set branch_id = v_cs2 where id = v_voucher;
  update public.pos_invoices set branch_id = v_cs2 where id = v_invoice;
  update public.pos_sales s
    set branch_id = v_cs2
  from public.pos_invoices i
  where i.id = v_invoice and s.id = i.sale_id;

  perform set_config('request.jwt.claims',
    json_build_object('email', v_staff, 'role', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into v_seen from public.pos_vouchers where id = v_voucher;
  if v_seen <> 0 then
    raise exception 'P22_LOT5_FAIL T1 STAFF đọc được voucher CS2';
  end if;
  select count(*) into v_seen from public.pos_invoices where id = v_invoice;
  if v_seen <> 0 then
    raise exception 'P22_LOT5_FAIL T1 STAFF đọc được hóa đơn CS2';
  end if;
  select count(*) into v_seen from public.pos_invoices;
  if v_seen <= 0 then
    raise exception 'P22_LOT5_FAIL T1 STAFF không đọc được hóa đơn Cơ sở chính';
  end if;
  v_rpc := public.pos_list_customer_activity(v_customer);
  if not exists (
    select 1
    from jsonb_array_elements(coalesce(v_rpc->'sales', '[]'::jsonb)) e
    where e->>'id' = v_invoice::text
  ) then
    raise exception 'P22_LOT5_FAIL T1 lịch sử khách STAFF mất hóa đơn CS2';
  end if;
  v_report := v_report || 'T1 ';

  reset role;
  perform set_config('request.jwt.claims',
    json_build_object('email', v_admin, 'role', 'authenticated')::text, true);
  set local role authenticated;

  select count(*) into v_seen from public.pos_vouchers where id = v_voucher;
  if v_seen <> 1 then
    raise exception 'P22_LOT5_FAIL T2 ADMIN không đọc được voucher CS2';
  end if;
  select count(*) into v_seen from public.pos_invoices where id = v_invoice;
  if v_seen <> 1 then
    raise exception 'P22_LOT5_FAIL T2 ADMIN không đọc được hóa đơn CS2';
  end if;
  v_report := v_report || 'T2 ';

  reset role;
  if pos_private.multi_branch_ready() then
    raise exception 'P22_LOT5_FAIL T3 multi_branch_ready đã bật';
  end if;
  v_report := v_report || 'T3 ';

  raise exception 'P22_LOT5_OK %', v_report;
end $$;
