-- YC thu/chi in phiếu: đủ SL + hàm lượng; thành tiền dòng khớp tổng sau voucher (P18).
-- Đọc phiếu: hydrate từ sale/buy khi snapshot cũ thiếu field.

do $snap$
begin
  if to_regclass('tlkv_backup_20261110._routine_snapshots') is not null then
    insert into tlkv_backup_20261110._routine_snapshots (schema_name, proname, identity_args, definition, note)
    select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid), pg_get_functiondef(p.oid),
      'pre yc lines quantity purity hydrate 2026-12-29'
    from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname, p.proname) in (
      ('pos_private', 'employee_cash_yc_lines_from_sale'),
      ('pos_private', 'employee_cash_yc_lines_from_buy'),
      ('pos_private', 'employee_cash_yc_hydrate_lines'),
      ('public', 'pos_employee_cash_request_get'),
      ('public', 'pos_employee_cash_request_list'),
      ('public', 'pos_employee_cash_request_create_from_sale')
    )
    on conflict do nothing;
  end if;
end
$snap$;

create or replace function pos_private.employee_cash_yc_lines_from_sale(p_sale_id uuid)
returns jsonb
language sql
stable
security definer
set search_path to ''
as $function$
  select coalesce(jsonb_agg(
    jsonb_build_object(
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
      'purity', pos_private.sku_purity(si.sku_id),
      'unit', 'chiếc',
      'quantity', coalesce(si.quantity, 1),
      'weight', si.weight_chi,
      'unitPriceDong', si.unit_price_dong,
      'amountDong', case
        when coalesce(s.voucher_discount_dong, 0) > 0
          and coalesce(s.subtotal_before_discount_dong, 0) > 0
        then round(
          si.total_price_dong::numeric * s.total_dong::numeric
            / s.subtotal_before_discount_dong::numeric
        )::bigint
        else si.total_price_dong
      end
    ) order by si.id
  ), '[]'::jsonb)
  from public.pos_sale_items si
  join public.pos_sales s on s.id = si.sale_id
  where si.sale_id = p_sale_id;
$function$;

create or replace function pos_private.employee_cash_yc_lines_from_buy(p_buy_id uuid)
returns jsonb
language sql
stable
security definer
set search_path to ''
as $function$
  select coalesce(jsonb_agg(
    jsonb_build_object(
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
    ) order by bi.id
  ), '[]'::jsonb)
  from public.pos_buy_items bi
  where bi.buy_id = p_buy_id;
$function$;

-- NET đổi hàng: giữ snapshot; bán/mua thường: luôn lấy dòng đầy đủ từ source.
create or replace function pos_private.employee_cash_yc_hydrate_lines(
  p_source_type text,
  p_source_id uuid,
  p_snapshot jsonb,
  p_content text default null
)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_fresh jsonb;
  v_need boolean := false;
  v_elem jsonb;
begin
  if p_source_id is null then
    return coalesce(p_snapshot, '[]'::jsonb);
  end if;
  if coalesce(p_content, '') ilike '%NET đổi hàng%' then
    return coalesce(p_snapshot, '[]'::jsonb);
  end if;

  if p_source_type = 'sale' then
    v_fresh := pos_private.employee_cash_yc_lines_from_sale(p_source_id);
  elsif p_source_type = 'buy' then
    v_fresh := pos_private.employee_cash_yc_lines_from_buy(p_source_id);
  else
    return coalesce(p_snapshot, '[]'::jsonb);
  end if;

  if v_fresh is null or jsonb_array_length(v_fresh) = 0 then
    return coalesce(p_snapshot, '[]'::jsonb);
  end if;

  if p_snapshot is null or jsonb_array_length(p_snapshot) = 0 then
    return v_fresh;
  end if;

  for v_elem in select * from jsonb_array_elements(p_snapshot) loop
    if v_elem->>'quantity' is null
      or nullif(trim(coalesce(v_elem->>'purity', '')), '') is null
    then
      v_need := true;
      exit;
    end if;
  end loop;

  if v_need then
    return v_fresh;
  end if;

  return p_snapshot;
end;
$function$;

revoke all on function pos_private.employee_cash_yc_lines_from_sale(uuid) from public, anon, authenticated;
revoke all on function pos_private.employee_cash_yc_lines_from_buy(uuid) from public, anon, authenticated;
revoke all on function pos_private.employee_cash_yc_hydrate_lines(text, uuid, jsonb, text) from public, anon, authenticated;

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

  v_lines := pos_private.employee_cash_yc_lines_from_sale(p_sale_id);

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

create or replace function public.pos_employee_cash_request_get(p_request_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
set row_security = off
as $$
declare
  v_email text := public.tlkv_current_email();
  v_is_admin boolean := public.tlkv_is_admin();
  v_staff_cash uuid;
  v_staff_id uuid;
  v_has_gold boolean := false;
  v_is_requester boolean := false;
  v_row jsonb;
  v_src_type text;
  v_src_id uuid;
  v_content text;
begin
  perform pos_private.require_pos_user();

  v_staff_cash := pos_private.employee_cash_my_staff_account_id();

  if not v_is_admin and v_staff_cash is null then
    select s.id into v_staff_id
    from public.pos_staff s
    where lower(s.email) = lower(v_email) and s.is_active
    limit 1;

    if v_staff_id is not null then
      select exists (
        select 1
        from public.pos_employee_gold_accounts a
        where a.kind = 'STAFF' and a.staff_id = v_staff_id and a.is_active
      ) into v_has_gold;
    end if;

    select exists (
      select 1
      from public.pos_employee_cash_requests r
      where r.id = p_request_id
        and lower(coalesce(r.requested_by_email, '')) = lower(v_email)
    ) into v_is_requester;

    if not v_has_gold and not v_is_requester then
      raise exception 'Forbidden' using errcode = '42501';
    end if;
  end if;

  select row_to_json(t)::jsonb into v_row
  from (
    select
      r.id, r.code, r.kind, r.status,
      r.amount_dong as "amountDong",
      r.payment_method as "paymentMethod",
      r.content, r.note,
      r.source_type as "sourceType",
      r.source_id as "sourceId",
      r.source_code as "sourceCode",
      r.customer_id as "customerId",
      r.customer_name as "customerName",
      r.customer_cccd as "customerCccd",
      r.related_staff_name as "relatedStaffName",
      ga.code as "relatedGoldAccountCode",
      r.requested_by_email as "requestedByEmail",
      r.created_at as "createdAt",
      ca.id as "cashAccountId",
      ca.code as "cashAccountCode",
      ca.name as "cashAccountName",
      r.confirmed_by_email as "confirmedByEmail",
      r.confirmed_at as "confirmedAt",
      r.rejected_by_email as "rejectedByEmail",
      r.rejected_at as "rejectedAt",
      r.reject_reason as "rejectReason",
      r.ledger_id as "ledgerId",
      r.lines_json as "lines",
      (r.status = 'PENDING' and (v_is_admin or v_staff_cash is not null)) as "canConfirm",
      (r.status = 'PENDING' and (v_is_admin or v_staff_cash is not null)) as "canReject"
    from public.pos_employee_cash_requests r
    left join public.pos_employee_cash_accounts ca on ca.id = r.cash_account_id
    left join public.pos_employee_gold_accounts ga on ga.id = r.related_gold_account_id
    where r.id = p_request_id
  ) t;

  if v_row is null then raise exception 'EMP_CASH_YC_NOT_FOUND'; end if;

  v_src_type := v_row->>'sourceType';
  v_src_id := nullif(v_row->>'sourceId', '')::uuid;
  v_content := coalesce(v_row->>'content', '');
  v_row := jsonb_set(
    v_row,
    '{lines}',
    pos_private.employee_cash_yc_hydrate_lines(
      v_src_type,
      v_src_id,
      v_row->'lines',
      v_content
    ),
    true
  );

  return v_row;
end;
$$;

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
  v_qt_id uuid;
  v_gold public.pos_employee_gold_accounts%rowtype;
  v_status text := nullif(upper(trim(coalesce(p_status, ''))), '');
  v_total integer;
  v_items jsonb;
  v_gold_only boolean := false;
  v_i integer;
  v_item jsonb;
  v_hydrated jsonb := '[]'::jsonb;
begin
  perform pos_private.require_pos_user();
  if not v_is_admin then
    v_staff_cash := pos_private.employee_cash_my_staff_account_id();
    if v_staff_cash is null then
      select id into v_qt_id from pos_private.cash_fund_my_qt();
      if v_qt_id is null then
        v_gold := pos_private.gold_fund_my_account();
        if v_gold.id is null then
          raise exception 'Forbidden' using errcode = '42501';
        end if;
        v_gold_only := true;
      end if;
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

  if v_items is not null and jsonb_array_length(v_items) > 0 then
    for v_i in 0 .. jsonb_array_length(v_items) - 1 loop
      v_item := v_items->v_i;
      v_item := jsonb_set(
        v_item,
        '{lines}',
        pos_private.employee_cash_yc_hydrate_lines(
          v_item->>'sourceType',
          nullif(v_item->>'sourceId', '')::uuid,
          v_item->'lines',
          coalesce(v_item->>'content', '')
        ),
        true
      );
      v_hydrated := v_hydrated || jsonb_build_array(v_item);
    end loop;
    v_items := v_hydrated;
  end if;

  return jsonb_build_object(
    'items', coalesce(v_items, '[]'::jsonb), 'total', v_total,
    'limit', greatest(1, least(coalesce(p_limit, 50), 200)),
    'offset', greatest(0, coalesce(p_offset, 0))
  );
end;
$function$;

-- complete_sale (P18): snapshot YC từ helper khi tạo phiếu thu
do $patch$
declare
  v_oid oid;
  v_def text;
  v_old text;
  v_new text;
begin
  select p.oid into v_oid
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'pos_private'
    and p.proname = 'complete_sale'
    and pg_get_function_identity_arguments(p.oid) like '%p_vouchers jsonb%';

  if v_oid is null then
    raise notice 'complete_sale (p_vouchers) not found — skip YC lines patch';
    return;
  end if;

  v_def := pg_get_functiondef(v_oid);

  v_old := $o$
        select coalesce(jsonb_agg(jsonb_build_object(
          'name', coalesce(si.product_name_snapshot, si.sku_snapshot, 'Hàng'),
          'purity', null,
          'unit', 'chiếc',
          'weight', si.weight_chi,
          'unitPriceDong', si.unit_price_dong,
          'amountDong', si.total_price_dong
        ) order by si.id), '[]'::jsonb)
        into v_yc_lines
        from public.pos_sale_items si where si.sale_id = v_sale_id;
$o$;

  v_new := $n$
        v_yc_lines := pos_private.employee_cash_yc_lines_from_sale(v_sale_id);
$n$;

  if position(v_old in v_def) = 0 then
    raise notice 'complete_sale YC block already patched or changed';
    return;
  end if;

  v_def := replace(v_def, v_old, v_new);
  execute v_def;
end;
$patch$;

revoke all on function public.pos_employee_cash_request_get(uuid) from public, anon;
grant execute on function public.pos_employee_cash_request_get(uuid) to authenticated, service_role;

revoke all on function public.pos_employee_cash_request_list(text, integer, integer) from public, anon;
grant execute on function public.pos_employee_cash_request_list(text, integer, integer) to authenticated, service_role;

revoke all on function public.pos_employee_cash_request_create_from_sale(uuid, bigint, text) from public, anon;
grant execute on function public.pos_employee_cash_request_create_from_sale(uuid, bigint, text) to authenticated, service_role;