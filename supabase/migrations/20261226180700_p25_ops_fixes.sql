-- P25 2026-12-27: vận hành quầy (khách điều chỉnh, vàng TT 99, công mua, SP phụ trên giấy ĐB,
-- ẩn phiếu nhập với STAFF, filter ngày KH, MSP trên YC, QV hủy YC PENDING).
-- Backup: 00-BACKUP-ROLLBACK.md §3. Bảng hiện có — không đổi GRANT (§32.1). Mục 11 không đụng.

-- 1) Snapshot bảng + function sẽ thay
create table if not exists tlkv_backup_20261110.pos_skus__t278u as table public.pos_skus;
create table if not exists tlkv_backup_20261110.products__t278u as table public.products;

create table if not exists tlkv_backup_20261110._routines__t278u as
select n.nspname as schema_name,
       p.proname,
       pg_get_function_identity_arguments(p.oid) as identity_args,
       pg_get_functiondef(p.oid) as definition,
       now() as backed_up_at
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where (n.nspname, p.proname) in (
   ('pos_private', 'market_gold_class_from'),
   ('pos_private', 'list_customers'),
   ('public', 'pos_list_customers'),
   ('public', 'pos_list_documents'),
   ('public', 'pos_export_documents'),
   ('public', 'pos_get_purchase_receipt'),
   ('public', 'pos_employee_cash_request_create_from_sale'),
   ('public', 'pos_buy_issue_fund_request'),
   ('public', 'pos_employee_cash_request_list'),
   ('public', 'pos_employee_cash_request_reject')
 );

alter table tlkv_backup_20261110.pos_skus__t278u enable row level security;
alter table tlkv_backup_20261110.products__t278u enable row level security;
alter table tlkv_backup_20261110._routines__t278u enable row level security;
revoke all on tlkv_backup_20261110.pos_skus__t278u from anon, authenticated;
revoke all on tlkv_backup_20261110.products__t278u from anon, authenticated;
revoke all on tlkv_backup_20261110._routines__t278u from anon, authenticated;

-- 2) Cột additive
alter table public.pos_skus
  add column if not exists buy_labor_dong bigint;

alter table public.pos_skus
  drop constraint if exists pos_skus_buy_labor_dong_chk;
alter table public.pos_skus
  add constraint pos_skus_buy_labor_dong_chk
  check (buy_labor_dong is null or buy_labor_dong >= 0);

comment on column public.pos_skus.buy_labor_dong is
  'P25: tiền công mua/nhập lưu riêng từ lần ghi sau migration. Null = chưa lưu, UI hiện —. Không backfill.';

alter table public.products
  add column if not exists invoice_show_gold_certificate boolean not null default false;

comment on column public.products.invoice_show_gold_certificate is
  'P25: sản phẩm phụ hiện trên Giấy đảm bảo vàng khi true. Mặc định false (opt-in).';

alter table public.pos_skus drop constraint if exists pos_skus_market_purity_class_chk;
alter table public.pos_skus
  add constraint pos_skus_market_purity_class_chk
  check (
    market_purity_class is null
    or market_purity_class = any (array['9999'::text, '999'::text, '99'::text, '9'::text, 'SILVER'::text])
  );

-- 3) Class vàng TT: tuổi chuẩn hóa đúng 99 → '99'
create or replace function pos_private.market_gold_class_from(p_gold_type text, p_gold_age text)
returns text
language plpgsql
immutable
set search_path to ''
as $function$
declare
  v_type text := coalesce(p_gold_type, '');
  v_age text := trim(coalesce(p_gold_age, ''));
  v_num text;
  v numeric;
begin
  if lower(v_type) like '%bạc%' or upper(v_type) like '%BẠC%' or lower(v_type) like '%bac%' then
    return 'SILVER';
  end if;

  v_num := substring(replace(v_age, ',', '.') from '[0-9]+(?:\.[0-9]+)?');
  if v_num is null or v_num = '' then
    return case when v_type like '%9999%' then '9999' else '999' end;
  end if;

  v := v_num::numeric;
  if v_age ~* 'k' then
    v := v * 100 / 24;
  end if;
  while v > 100 loop
    v := v / 10;
  end loop;

  if v >= 99.95 then
    return '9999';
  elsif v = 99 then
    return '99';
  elsif v >= 99.0 then
    return '999';
  end if;
  return '9';
end;
$function$;

-- Backfill SKU MG đang nằm class 999 nhưng tuổi mua chuẩn hóa = 99
update public.pos_skus s
   set market_purity_class = '99'
 where s.is_market_gold
   and coalesce(s.market_purity_class, '999') = '999'
   and exists (
     select 1
       from public.pos_buy_items bi
      where bi.sku_id = s.id
        and pos_private.market_gold_class_from(bi.gold_type, bi.gold_age::text) = '99'
   );

-- 4) Filter ngày khách hàng
drop function if exists public.pos_list_customers(text, text, text, integer, integer, text, text, text);
drop function if exists pos_private.list_customers(text, text, text, integer, integer, text, text, text);

create or replace function pos_private.list_customers(
  p_query text default ''::text,
  p_group text default null::text,
  p_sort text default 'newest'::text,
  p_limit integer default 8,
  p_offset integer default 0,
  p_activity text default null::text,
  p_investment_tier text default null::text,
  p_jewelry_tier text default null::text,
  p_from date default null::date,
  p_to date default null::date
)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_q text := lower(trim(coalesce(p_query, '')));
  v_group text := nullif(trim(coalesce(p_group, '')), '');
  v_sort text := coalesce(nullif(trim(p_sort), ''), 'newest');
  v_activity text := nullif(trim(coalesce(p_activity, '')), '');
  v_investment_tier text := nullif(trim(coalesce(p_investment_tier, '')), '');
  v_jewelry_tier text := nullif(trim(coalesce(p_jewelry_tier, '')), '');
  v_limit integer := least(greatest(coalesce(p_limit, 8), 1), 5000);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_total integer := 0;
  v_items jsonb;
begin
  perform pos_private.require_pos_user();

  if v_group is not null and v_group not in ('RETAIL', 'MEMBER', 'LOYAL', 'VIP') then
    raise exception 'Nhóm khách không hợp lệ' using errcode = '22023';
  end if;
  if v_sort not in ('newest', 'name', 'total') then
    raise exception 'Kiểu sắp xếp không hợp lệ' using errcode = '22023';
  end if;
  if v_activity is not null and v_activity not in ('purchased', 'never') then
    raise exception 'Bộ lọc trạng thái không hợp lệ' using errcode = '22023';
  end if;
  if v_investment_tier is not null and v_investment_tier not in ('NONE', 'INVESTOR', 'GOLD_CARD', 'DIAMOND_CARD') then
    raise exception 'Hạng đầu tư không hợp lệ' using errcode = '22023';
  end if;
  if v_jewelry_tier is not null and v_jewelry_tier not in ('NONE', 'MEMBER', 'DIAMOND_CARD', 'VIP') then
    raise exception 'Hạng trang sức không hợp lệ' using errcode = '22023';
  end if;

  select count(*) into v_total
    from public.pos_customers c
    left join public.pos_customer_tiers t on t.customer_id = c.id
   where not c.is_walk_in
     and (v_group is null or c.customer_group = v_group)
     and (v_investment_tier is null or coalesce(t.investment_tier, 'NONE') = v_investment_tier)
     and (v_jewelry_tier is null or coalesce(t.jewelry_tier, 'NONE') = v_jewelry_tier)
     and (p_from is null or (c.created_at at time zone 'Asia/Ho_Chi_Minh')::date >= p_from)
     and (p_to is null or (c.created_at at time zone 'Asia/Ho_Chi_Minh')::date <= p_to)
     and (
       v_q = ''
       or lower(c.name) like '%' || v_q || '%'
       or c.phone like '%' || v_q || '%'
       or lower(c.customer_no) like '%' || v_q || '%'
       or lower(coalesce(c.citizen_id, '')) like '%' || v_q || '%'
       or lower(coalesce(c.tax_code, '')) like '%' || v_q || '%'
       or lower(coalesce(c.business_name, '')) like '%' || v_q || '%'
     )
     and (
       v_activity is null
       or (v_activity = 'purchased' and exists (
         select 1 from public.pos_sales s where s.customer_id = c.id and s.status = 'COMPLETED'
       ))
       or (v_activity = 'never' and not exists (
         select 1 from public.pos_sales s where s.customer_id = c.id and s.status = 'COMPLETED'
       ))
     );

  select coalesce(jsonb_agg(ranked.row_json order by ranked.ord), '[]'::jsonb)
    into v_items
    from (
      select pos_private.customer_json(c.id) as row_json,
             row_number() over (
               order by
                 case when v_sort = 'name' then lower(c.name) end asc,
                 case when v_sort = 'total' then (
                   select coalesce(sum(s.total_dong), 0)
                     from public.pos_sales s
                    where s.customer_id = c.id and s.status = 'COMPLETED'
                 ) end desc,
                 case when v_sort = 'newest' then c.created_at end desc,
                 c.name asc
             ) as ord
        from public.pos_customers c
        left join public.pos_customer_tiers t on t.customer_id = c.id
       where not c.is_walk_in
         and (v_group is null or c.customer_group = v_group)
         and (v_investment_tier is null or coalesce(t.investment_tier, 'NONE') = v_investment_tier)
         and (v_jewelry_tier is null or coalesce(t.jewelry_tier, 'NONE') = v_jewelry_tier)
         and (p_from is null or (c.created_at at time zone 'Asia/Ho_Chi_Minh')::date >= p_from)
         and (p_to is null or (c.created_at at time zone 'Asia/Ho_Chi_Minh')::date <= p_to)
         and (
           v_q = ''
           or lower(c.name) like '%' || v_q || '%'
           or c.phone like '%' || v_q || '%'
           or lower(c.customer_no) like '%' || v_q || '%'
           or lower(coalesce(c.citizen_id, '')) like '%' || v_q || '%'
           or lower(coalesce(c.tax_code, '')) like '%' || v_q || '%'
           or lower(coalesce(c.business_name, '')) like '%' || v_q || '%'
         )
         and (
           v_activity is null
           or (v_activity = 'purchased' and exists (
             select 1 from public.pos_sales s where s.customer_id = c.id and s.status = 'COMPLETED'
           ))
           or (v_activity = 'never' and not exists (
             select 1 from public.pos_sales s where s.customer_id = c.id and s.status = 'COMPLETED'
           ))
         )
    ) ranked
   where ranked.ord > v_offset and ranked.ord <= v_offset + v_limit;

  return jsonb_build_object('items', v_items, 'total', v_total, 'limit', v_limit, 'offset', v_offset);
end;
$function$;

create or replace function public.pos_list_customers(
  p_query text default ''::text,
  p_group text default null::text,
  p_sort text default 'newest'::text,
  p_limit integer default 8,
  p_offset integer default 0,
  p_activity text default null::text,
  p_investment_tier text default null::text,
  p_jewelry_tier text default null::text,
  p_from date default null::date,
  p_to date default null::date
)
returns jsonb
language sql
stable
security definer
set search_path to ''
as $function$
  select pos_private.list_customers(
    p_query, p_group, p_sort, p_limit, p_offset,
    p_activity, p_investment_tier, p_jewelry_tier, p_from, p_to
  );
$function$;

revoke all on function public.pos_list_customers(text, text, text, integer, integer, text, text, text, date, date) from public, anon;
grant execute on function public.pos_list_customers(text, text, text, integer, integer, text, text, text, date, date) to authenticated, service_role;

-- 5) STAFF không thấy phiếu nhập trên list / export / chi tiết
do $patch$
declare
  def text;
begin
  def := pg_get_functiondef('public.pos_list_documents'::regproc);
  if position('P25_STAFF_HIDE_STOCK_RECEIPT' in def) = 0 then
    def := replace(
      def,
      'and (p_document_type is null or p_document_type = ''STOCK_RECEIPT'')',
      'and (p_document_type is null or p_document_type = ''STOCK_RECEIPT'')
      and v_admin -- P25_STAFF_HIDE_STOCK_RECEIPT'
    );
    execute def;
  end if;

  def := pg_get_functiondef('public.pos_export_documents'::regproc);
  if position('P25_STAFF_HIDE_STOCK_RECEIPT' in def) = 0 then
    def := replace(def, 'v_result jsonb;', 'v_result jsonb;
  v_admin boolean;');
    def := replace(
      def,
      'perform pos_private.require_pos_user();',
      'perform pos_private.require_pos_user();
  v_admin := public.tlkv_can_admin_read();'
    );
    def := replace(
      def,
      'and (p_document_type is null or p_document_type = ''STOCK_RECEIPT'')',
      'and (p_document_type is null or p_document_type = ''STOCK_RECEIPT'')
      and v_admin -- P25_STAFF_HIDE_STOCK_RECEIPT'
    );
    execute def;
  end if;

  def := pg_get_functiondef('public.pos_get_purchase_receipt'::regproc);
  if position('P25_STAFF_HIDE_STOCK_RECEIPT' in def) = 0 then
    def := replace(
      def,
      'perform pos_private.require_pos_user();',
      'perform pos_private.require_pos_user();
  if not public.tlkv_can_admin_read() then
    raise exception ''Forbidden'' using errcode = ''42501''; -- P25_STAFF_HIDE_STOCK_RECEIPT
  end if;'
    );
    execute def;
  end if;
end
$patch$;

-- 6) YC lines: thêm skuId + msp (in «Tên - MSP»)
create or replace function public.pos_employee_cash_request_create_from_sale(
  p_sale_id uuid,
  p_amount_dong bigint default null::bigint,
  p_note text default null::text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $function$
declare
  v_actor text;
  v_sale public.pos_sales%rowtype;
  v_inv text;
  v_cust public.pos_customers%rowtype;
  v_amount bigint;
  v_gold_id uuid;
  v_staff public.pos_staff%rowtype;
  v_lines jsonb;
begin
  v_actor := pos_private.require_admin();
  if not pos_private.employee_fund_flag_on() then
    raise exception 'EMP_FUND_FLAG_OFF';
  end if;
  select * into v_sale from public.pos_sales where id = p_sale_id;
  perform pos_private.assert_doc_branch(v_sale.branch_id);
  if not found then raise exception 'EMP_CASH_YC_SALE_NOT_FOUND'; end if;

  select invoice_no into v_inv from public.pos_invoices where sale_id = p_sale_id order by issued_at desc limit 1;
  if v_sale.customer_id is not null then
    select * into v_cust from public.pos_customers where id = v_sale.customer_id;
  end if;

  v_amount := coalesce(p_amount_dong, nullif(v_sale.paid_dong, 0), v_sale.total_dong);
  if v_amount is null or v_amount <= 0 then raise exception 'EMP_CASH_YC_AMOUNT_INVALID'; end if;

  if v_sale.operator_staff_id is not null then
    select * into v_staff from public.pos_staff where id = v_sale.operator_staff_id;
    select a.id into v_gold_id
    from public.pos_employee_gold_accounts a
    where a.kind = 'STAFF' and a.staff_id = v_sale.operator_staff_id and a.is_active
    limit 1;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'name', coalesce(si.product_name_snapshot, si.sku_snapshot, 'Hàng'),
    'skuId', si.sku_id,
    'msp', coalesce(
      (select lp.msp from public.pos_label_pieces lp
        where lp.sku_id = si.sku_id and lp.msp is not null
        order by lp.created_at desc limit 1),
      (select u.shared_product_code from public.pos_inventory_units u
        where u.sku_id = si.sku_id and u.shared_product_code is not null
        order by u.created_at desc limit 1)
    ),
    'purity', null,
    'unit', 'chiếc',
    'weight', si.weight_chi,
    'unitPriceDong', si.unit_price_dong,
    'amountDong', si.total_price_dong
  ) order by si.id), '[]'::jsonb)
  into v_lines
  from public.pos_sale_items si
  where si.sale_id = p_sale_id;

  return pos_private.employee_cash_request_create(
    'THU', v_amount, coalesce(v_sale.payment_method, 'CASH'),
    'Thu tiền hóa đơn ' || coalesce(v_inv, v_sale.sale_no),
    'sale', p_sale_id, coalesce(v_inv, v_sale.sale_no),
    v_sale.customer_id, coalesce(v_cust.name, null), coalesce(v_cust.citizen_id, null),
    v_sale.operator_staff_id, coalesce(v_staff.full_name, null), v_gold_id,
    p_note, v_lines, v_actor
  );
end;
$function$;

create or replace function public.pos_buy_issue_fund_request(p_buy_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $function$
declare
  v_actor text;
  v_buy public.pos_buys%rowtype;
  v_amount bigint;
  v_cust_name text;
  v_cust_cccd text;
  v_staff_id uuid;
  v_staff_name text;
  v_related_gold uuid;
  v_yc_lines jsonb;
  v_yc jsonb;
  v_existing record;
begin
  v_actor := pos_private.require_pos_user();
  if not pos_private.employee_fund_flag_on() then
    raise exception 'Feature Flag Quỹ nhân viên đang TẮT' using errcode = 'P0001';
  end if;

  select * into v_buy from public.pos_buys where id = p_buy_id for update;
  if not found then raise exception 'Phiếu mua không tồn tại' using errcode = 'P0001'; end if;
  if v_buy.status <> 'PROCESSING' then
    raise exception 'Giao dịch không còn đang xử lý' using errcode = 'P0001';
  end if;
  if v_buy.workflow_status not in ('INVOICE_ISSUED', 'FORM02_READY') then
    raise exception 'Chỉ phát hành YC-CHI khi đã có hóa đơn mua (chờ Phiếu 02)' using errcode = 'P0001';
  end if;

  v_amount := coalesce(nullif(v_buy.intended_paid_dong, 0), v_buy.total_dong);
  if v_amount is null or v_amount <= 0 then
    raise exception 'Số tiền chi không hợp lệ' using errcode = '22023';
  end if;

  select id, code, status, amount_dong
  into v_existing
  from public.pos_employee_cash_requests
  where source_type = 'buy'
    and source_id = v_buy.id
    and kind = 'CHI'
    and status in ('PENDING', 'CONFIRMED')
  order by case when status = 'CONFIRMED' then 0 else 1 end, created_at desc
  limit 1;

  if v_existing.id is not null then
    return jsonb_build_object(
      'ok', true,
      'id', v_existing.id,
      'code', v_existing.code,
      'status', v_existing.status,
      'amountDong', v_existing.amount_dong,
      'alreadyExists', true,
      'buyNo', v_buy.buy_no
    );
  end if;

  v_cust_name := v_buy.customer_name_snapshot;
  v_cust_cccd := v_buy.customer_citizen_id_snapshot;
  if v_buy.customer_id is not null then
    select coalesce(c.name, v_cust_name), coalesce(c.citizen_id, v_cust_cccd)
      into v_cust_name, v_cust_cccd
    from public.pos_customers c where c.id = v_buy.customer_id;
  end if;

  if nullif(trim(coalesce(v_buy.actor_email, '')), '') is not null then
    select s.id, s.full_name into v_staff_id, v_staff_name
    from public.pos_staff s
    where lower(s.email) = lower(v_buy.actor_email) and s.is_active
    limit 1;
    if v_staff_id is not null then
      select a.id into v_related_gold
      from public.pos_employee_gold_accounts a
      where a.kind = 'STAFF' and a.staff_id = v_staff_id and a.is_active
      limit 1;
    end if;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'name', coalesce(bi.product_name_snapshot, 'Hàng mua'),
    'skuId', bi.sku_id,
    'msp', coalesce(
      (select lp.msp from public.pos_label_pieces lp
        where lp.sku_id = bi.sku_id and lp.msp is not null
        order by lp.created_at desc limit 1),
      (select u.shared_product_code from public.pos_inventory_units u
        where u.sku_id = bi.sku_id and u.shared_product_code is not null
        order by u.created_at desc limit 1)
    ),
    'purity', bi.gold_age,
    'unit', 'chiếc',
    'quantity', coalesce(bi.quantity, 1),
    'weight', coalesce(bi.weight_after_chi, bi.weight_chi),
    'unitPriceDong', bi.unit_price_dong,
    'amountDong', bi.total_price_dong
  ) order by bi.id), '[]'::jsonb)
  into v_yc_lines
  from public.pos_buy_items bi
  where bi.buy_id = v_buy.id;

  v_yc := pos_private.employee_cash_request_create(
    'CHI',
    v_amount,
    coalesce(v_buy.payment_method, 'CASH'),
    'Chi tiền phiếu mua ' || coalesce(v_buy.buy_no, p_buy_id::text),
    'buy',
    v_buy.id,
    v_buy.buy_no,
    v_buy.customer_id,
    v_cust_name,
    v_cust_cccd,
    v_staff_id,
    v_staff_name,
    v_related_gold,
    'YC-CHI in phiếu từ QV (Flag ON) — chờ QT xác nhận trước Phiếu 02',
    v_yc_lines,
    v_actor
  );

  insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
  values (
    v_actor, 'BUY_FUND_YC_ISSUED', 'buy', v_buy.id,
    'In phiếu YC-CHI ' || coalesce(v_yc->>'code', '') || ' cho ' || v_buy.buy_no,
    v_yc
  );

  return jsonb_build_object(
    'ok', true,
    'id', v_yc->'id',
    'code', v_yc->>'code',
    'status', 'PENDING',
    'amountDong', v_amount,
    'alreadyExists', coalesce((v_yc->>'alreadyExists')::boolean, false),
    'buyNo', v_buy.buy_no
  );
end;
$function$;

-- 7) Quỹ vàng xem / hủy YC PENDING gắn tài khoản vàng của mình
create or replace function public.pos_employee_cash_request_list(
  p_status text default null::text,
  p_limit integer default 50,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
set row_security to 'off'
as $function$
declare
  v_is_admin boolean := public.tlkv_is_admin();
  v_staff_cash uuid;
  v_gold public.pos_employee_gold_accounts%rowtype;
  v_status text := nullif(upper(trim(coalesce(p_status, ''))), '');
  v_total integer;
  v_items jsonb;
  v_gold_only boolean := false;
begin
  perform pos_private.require_pos_user();
  if not v_is_admin then
    v_staff_cash := pos_private.employee_cash_my_staff_account_id();
    if v_staff_cash is null then
      v_gold := pos_private.gold_fund_my_account();
      if v_gold.id is null then
        raise exception 'Forbidden' using errcode = '42501';
      end if;
      v_gold_only := true;
    end if;
  end if;
  if v_status is not null and v_status not in ('PENDING', 'CONFIRMED', 'REJECTED') then
    raise exception 'EMP_CASH_YC_STATUS_INVALID';
  end if;

  select count(*)::integer into v_total
  from public.pos_employee_cash_requests r
  where (v_status is null or r.status = v_status)
    and (not v_gold_only or r.related_gold_account_id = v_gold.id);

  select coalesce(jsonb_agg(row_to_json(t)::jsonb), '[]'::jsonb)
  into v_items
  from (
    select
      r.id, r.code, r.kind, r.status,
      r.amount_dong as "amountDong",
      r.payment_method as "paymentMethod",
      r.content, r.note,
      r.source_type as "sourceType",
      r.source_id as "sourceId",
      r.source_code as "sourceCode",
      r.customer_id as "customerId", r.customer_name as "customerName",
      r.customer_cccd as "customerCccd",
      r.related_staff_name as "relatedStaffName",
      ga.code as "relatedGoldAccountCode",
      r.requested_by_email as "requestedByEmail",
      r.created_at as "createdAt",
      ca.code as "cashAccountCode",
      r.confirmed_by_email as "confirmedByEmail",
      r.confirmed_at as "confirmedAt",
      r.rejected_by_email as "rejectedByEmail",
      r.rejected_at as "rejectedAt",
      r.reject_reason as "rejectReason",
      r.lines_json as "lines",
      (r.status = 'PENDING' and not v_gold_only) as "canConfirm",
      (r.status = 'PENDING') as "canReject"
    from public.pos_employee_cash_requests r
    left join public.pos_employee_cash_accounts ca on ca.id = r.cash_account_id
    left join public.pos_employee_gold_accounts ga on ga.id = r.related_gold_account_id
    where (v_status is null or r.status = v_status)
      and (not v_gold_only or r.related_gold_account_id = v_gold.id)
    order by r.created_at desc
    limit greatest(1, least(coalesce(p_limit, 50), 200))
    offset greatest(0, coalesce(p_offset, 0))
  ) t;

  return jsonb_build_object(
    'items', v_items, 'total', v_total,
    'limit', greatest(1, least(coalesce(p_limit, 50), 200)),
    'offset', greatest(0, coalesce(p_offset, 0))
  );
end;
$function$;

create or replace function public.pos_employee_cash_request_reject(
  p_request_id uuid,
  p_reason text default null::text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $function$
declare
  v_email text;
  v_is_admin boolean := public.tlkv_is_admin();
  v_req public.pos_employee_cash_requests%rowtype;
  v_staff_cash uuid;
  v_gold_actor boolean := false;
  v_reason text;
  v_invoice_id uuid;
  v_voided jsonb;
  v_buy public.pos_buys%rowtype;
  v_key text;
  v_stamp jsonb;
begin
  perform pos_private.require_pos_user();
  v_email := public.tlkv_current_email();
  v_staff_cash := pos_private.employee_cash_my_staff_account_id();

  select * into v_req from public.pos_employee_cash_requests where id = p_request_id;
  if not found then raise exception 'EMP_CASH_YC_NOT_FOUND'; end if;

  if not v_is_admin and v_staff_cash is null then
    if v_req.related_gold_account_id is null
       or not pos_private.employee_gold_owns_account(v_req.related_gold_account_id) then
      raise exception 'Forbidden' using errcode = '42501';
    end if;
    v_gold_actor := true;
  end if;
  v_stamp := pos_private.cash_fund_stamp();

  v_reason := nullif(trim(coalesce(p_reason, '')), '');
  if v_gold_actor and v_reason is null then
    raise exception 'Hủy YC từ Quỹ vàng bắt buộc nhập lý do' using errcode = '22023';
  end if;

  if v_req.status = 'REJECTED' then
    return jsonb_build_object('ok', true, 'code', v_req.code, 'alreadyRejected', true);
  end if;
  if v_req.status <> 'PENDING' then raise exception 'EMP_CASH_YC_NOT_PENDING'; end if;
  if v_reason is null then
    v_reason := 'QT từ chối YC ' || v_req.code;
  end if;

  if v_req.source_type = 'buy' and v_req.source_id is not null then
    select * into v_buy from public.pos_buys where id = v_req.source_id;
    if found and v_buy.status = 'PROCESSING' then
      v_voided := pos_private.cancel_buy_awaiting_payment(v_req.source_id, v_reason, v_email);
      if v_stamp is not null then
        update public.pos_employee_cash_requests
        set fund_session_id = (v_stamp->>'sessionId')::uuid,
            fund_owner_email = v_stamp->>'ownerEmail'
        where id = v_req.id;
      end if;
      return jsonb_build_object(
        'ok', true,
        'code', v_req.code,
        'alreadyRejected', false,
        'voided', coalesce(v_voided, 'null'::jsonb),
        'sourceType', v_req.source_type,
        'sourceId', v_req.source_id
      );
    end if;
  end if;

  select * into v_req from public.pos_employee_cash_requests where id = p_request_id for update;
  if not found then raise exception 'EMP_CASH_YC_NOT_FOUND'; end if;
  if v_req.status = 'REJECTED' then
    return jsonb_build_object('ok', true, 'code', v_req.code, 'alreadyRejected', true);
  end if;
  if v_req.status <> 'PENDING' then raise exception 'EMP_CASH_YC_NOT_PENDING'; end if;

  update public.pos_employee_cash_requests
  set status = 'REJECTED',
      rejected_by_email = v_email,
      rejected_at = now(),
      reject_reason = v_reason,
      fund_session_id = (v_stamp->>'sessionId')::uuid,
      fund_owner_email = v_stamp->>'ownerEmail',
      updated_at = now()
  where id = v_req.id
    and status = 'PENDING';
  if not found then
    raise exception 'EMP_CASH_YC_NOT_PENDING';
  end if;

  v_key := 'yc-reject-void:' || v_req.id::text;
  begin
    if v_req.source_type = 'sale' then
      select i.id into v_invoice_id
      from public.pos_invoices i
      where i.sale_id = v_req.source_id
      order by i.issued_at desc nulls last
      limit 1;
      if v_invoice_id is not null then
        v_voided := pos_private.void_sale_invoice(v_invoice_id, v_reason, v_key);
      end if;
    elsif v_req.source_type = 'buy' then
      v_voided := pos_private.void_buy(v_req.source_id, v_reason, v_key);
    end if;
  exception when others then
    insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
    values (
      v_email, 'EMP_CASH_YC_REJECT_VOID_SOFT', 'employee_cash_request', v_req.id,
      'Reject YC ok nhưng void chứng từ lỗi: ' || sqlerrm,
      jsonb_build_object('sourceType', v_req.source_type, 'sourceId', v_req.source_id, 'code', v_req.code)
    );
  end;

  return jsonb_build_object(
    'ok', true,
    'code', v_req.code,
    'alreadyRejected', false,
    'voided', coalesce(v_voided, 'null'::jsonb),
    'sourceType', v_req.source_type,
    'sourceId', v_req.source_id
  );
end;
$function$;

revoke all on function public.pos_employee_cash_request_create_from_sale(uuid, bigint, text) from public, anon;
grant execute on function public.pos_employee_cash_request_create_from_sale(uuid, bigint, text) to authenticated, service_role;
revoke all on function public.pos_buy_issue_fund_request(uuid) from public, anon;
grant execute on function public.pos_buy_issue_fund_request(uuid) to authenticated, service_role;
revoke all on function public.pos_employee_cash_request_list(text, integer, integer) from public, anon;
grant execute on function public.pos_employee_cash_request_list(text, integer, integer) to authenticated, service_role;
revoke all on function public.pos_employee_cash_request_reject(uuid, text) from public, anon;
grant execute on function public.pos_employee_cash_request_reject(uuid, text) to authenticated, service_role;
