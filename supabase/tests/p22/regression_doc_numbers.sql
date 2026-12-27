-- P22 lô 4 — hồi quy số chứng từ cơ sở phụ. Không gọi next_doc_no cho Cơ sở chính
-- vì sequence không rollback. Kết thúc raise 'P22_LOT4_OK …' để rollback bộ đếm CS2.
do $$
declare
  v_cs2 uuid;
  v_inv_before bigint;
  v_sale_before bigint;
  v_buy_before bigint;
  v_no text;
  v_no2 text;
  v_report text := '';
begin
  select id into v_cs2 from public.pos_branches where code = 'CS2';
  select last_value into v_inv_before from public.pos_invoice_seq;
  select last_value into v_sale_before from public.pos_sale_seq;
  select last_value into v_buy_before from public.pos_buy_seq;

  v_no := pos_private.next_doc_no('INVOICE', v_cs2);
  v_no2 := pos_private.next_doc_no('INVOICE', v_cs2);
  if v_no <> 'CS2-HD000001' or v_no2 <> 'CS2-HD000002' then
    raise exception 'P22_LOT4_FAIL T1 số HĐ CS2 % %', v_no, v_no2;
  end if;
  if (select last_value from public.pos_invoice_seq) <> v_inv_before then
    raise exception 'P22_LOT4_FAIL T1 đã đốt sequence hóa đơn Cơ sở chính';
  end if;
  v_report := v_report || 'T1 ';

  v_no := pos_private.next_doc_no('BUY', v_cs2);
  v_no2 := pos_private.next_doc_no('CASH_ACCOUNT', v_cs2);
  if v_no <> 'CS2-BUY-000001' or v_no2 <> 'CS2-QT-000001' then
    raise exception 'P22_LOT4_FAIL T2 mã CS2 % %', v_no, v_no2;
  end if;
  if (select last_value from public.pos_sale_seq) <> v_sale_before
     or (select last_value from public.pos_buy_seq) <> v_buy_before then
    raise exception 'P22_LOT4_FAIL T2 đã đốt sequence bán/mua Cơ sở chính';
  end if;
  v_report := v_report || 'T2 ';

  if pos_private.multi_branch_ready() then
    raise exception 'P22_LOT4_FAIL T3 multi_branch_ready đã bật';
  end if;
  v_report := v_report || 'T3 ';

  raise exception 'P22_LOT4_OK %', v_report;
end $$;
