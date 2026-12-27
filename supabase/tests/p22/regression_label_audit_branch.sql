-- P22 lô 3f3 — hồi quy tem / kiểm kê / biến động ngày theo cơ sở.
-- Chạy trong transaction; kết thúc bằng raise 'P22_LOT3F3_OK …' để rollback.
do $$
declare
  v_main constant uuid := pos_private.main_branch_id();
  v_cs2 uuid;
  v_admin constant text := 'tuananh18101@gmail.com';
  v_sid constant uuid := gen_random_uuid();
  v_count uuid;
  v_piece uuid;
  v_sku uuid;
  v_msp text;
  v_json jsonb;
  v_ids uuid[];
  v_report text := '';
begin
  select id into v_cs2 from public.pos_branches where code = 'CS2';
  select id into v_count from public.pos_stock_counts where branch_id = v_main order by created_at desc limit 1;
  select id, sku_id, msp into v_piece, v_sku, v_msp
  from public.pos_label_pieces
  where branch_id = v_main and msp is not null
  order by created_at desc
  limit 1;

  insert into public.pos_login_otp_verified (session_id, email) values (v_sid, v_admin);
  perform set_config('request.jwt.claims',
    json_build_object('email', v_admin, 'role', 'authenticated', 'session_id', v_sid)::text, true);

  if v_count is not null then
    v_json := public.pos_get_stock_count(v_count);
    if v_json is null then
      raise exception 'P22_LOT3F3_FAIL T1 xem kiểm kê Cơ sở chính';
    end if;
  end if;
  if v_sku is not null then
    v_json := public.pos_stock_day_movements(array[v_sku], (timezone('Asia/Ho_Chi_Minh', now()))::date);
    if v_json is null then
      raise exception 'P22_LOT3F3_FAIL T1 biến động ngày Cơ sở chính';
    end if;
  end if;
  v_report := v_report || 'T1 ';

  if v_count is not null then
    update public.pos_stock_counts set branch_id = v_cs2 where id = v_count;
    -- ADMIN được xem theo id (assert_doc_readable); xử lý vẫn bị assert_doc_branch.
    v_json := public.pos_get_stock_count(v_count);
    if v_json is null then
      raise exception 'P22_LOT3F3_FAIL T2 ADMIN không xem được kiểm kê CS2';
    end if;
    begin
      perform public.pos_start_label_audit(v_count);
      raise exception 'P22_LOT3F3_FAIL T2 bắt đầu kiểm tem CS2';
    exception
      when others then
        if sqlerrm like 'P22_LOT3F3_FAIL%' then raise; end if;
    end;
  end if;
  v_report := v_report || 'T2 ';

  if v_piece is not null then
    update public.pos_label_pieces set branch_id = v_cs2 where id = v_piece;
    v_ids := public.pos_find_sku_ids_by_msp(v_msp, 20);
    if v_sku = any (v_ids) and not exists (
      select 1 from public.pos_label_pieces p
      where p.sku_id = v_sku and p.branch_id = v_main and p.id <> v_piece
        and (upper(p.msp) like '%' || upper(v_msp) || '%')
    ) then
      raise exception 'P22_LOT3F3_FAIL T3 tìm MSP vẫn thấy piece CS2';
    end if;
    begin
      perform public.pos_record_label_print(v_piece, 1, '90x14', 'REPRINT', 'Vàng Thăng Long Kim Việt', '', 0, 0, 0, 0, 0);
      raise exception 'P22_LOT3F3_FAIL T3 in lại piece CS2';
    exception
      when others then
        if sqlerrm like 'P22_LOT3F3_FAIL%' then raise; end if;
    end;
  end if;
  v_report := v_report || 'T3 ';

  raise exception 'P22_LOT3F3_OK %', v_report;
end $$;
