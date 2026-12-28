-- P21b: bắt buộc chọn NV tiếp nhận xưởng, tồn cơ sở đích qua RPC, lịch sử gia công, void theo cơ sở nguồn.

alter table public.pos_processing_orders
  add column if not exists facility_receiver_staff_id uuid references public.pos_staff(id);

alter table public.pos_processing_draft_lines
  add column if not exists source_out_line_id uuid references public.pos_processing_out_lines(id) on delete set null;

create or replace function pos_private.processing_order_json(p_order_id uuid)
returns jsonb
language sql
security definer
set search_path to ''
as $$
  select jsonb_build_object(
    'id', o.id,
    'gcNo', o.gc_no,
    'status', o.status,
    'note', o.note,
    'sourceBranchId', o.source_branch_id,
    'facilityBranchId', o.facility_branch_id,
    'targetBranchId', o.target_branch_id,
    'facilityReceiverStaffId', o.facility_receiver_staff_id,
    'facilityReceiverEmail', fr.email,
    'facilityReceiverFullName', fr.full_name,
    'totalOutQty', o.total_out_qty,
    'totalOutChi', o.total_out_chi,
    'totalReturnQty', o.total_return_qty,
    'totalReturnChi', o.total_return_chi,
    'lossChi', o.loss_chi,
    'actorEmail', o.actor_email,
    'createdAt', o.created_at,
    'closedAt', o.closed_at,
    'closedBy', o.closed_by,
    'pendingInboundAt', o.pending_inbound_at,
    'shippedBy', o.shipped_by,
    'confirmedBy', o.confirmed_by,
    'voidedAt', o.voided_at,
    'voidedBy', o.voided_by,
    'voidReason', o.void_reason,
    'outLines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', l.id,
        'skuId', l.sku_id,
        'sku', l.sku_snapshot,
        'productName', l.product_name_snapshot,
        'brandName', l.brand_name_snapshot,
        'quantity', l.quantity,
        'weightChi', l.weight_chi_snapshot,
        'totalChi', l.total_chi
      ) order by l.created_at asc, l.id asc)
      from public.pos_processing_out_lines l
      where l.order_id = o.id
    ), '[]'::jsonb),
    'returnLines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', r.id,
        'skuId', r.sku_id,
        'sku', r.sku_snapshot,
        'productName', r.product_name_snapshot,
        'brandName', r.brand_name_snapshot,
        'quantity', r.quantity,
        'weightChi', r.weight_chi,
        'totalChi', r.total_chi,
        'costPriceDong', r.cost_price_dong,
        'laborDong', r.labor_dong
      ) order by r.created_at asc, r.id asc)
      from public.pos_processing_return_lines r
      where r.order_id = o.id
    ), '[]'::jsonb),
    'draftLines', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', d.id,
        'lineKind', d.line_kind,
        'targetBranchId', d.target_branch_id,
        'targetSkuId', d.target_sku_id,
        'sourceOutLineId', d.source_out_line_id,
        'newProductJson', d.new_product_json,
        'quantity', d.quantity,
        'weightChi', d.weight_chi,
        'totalChi', d.total_chi,
        'costPriceDong', d.cost_price_dong,
        'laborDong', d.labor_dong,
        'productName', d.product_name_snapshot,
        'brandName', d.brand_name_snapshot,
        'sortOrder', d.sort_order
      ) order by d.sort_order asc, d.created_at asc, d.id asc)
      from public.pos_processing_draft_lines d
      where d.order_id = o.id
    ), '[]'::jsonb)
  )
  from public.pos_processing_orders o
  left join public.pos_staff fr on fr.id = o.facility_receiver_staff_id
  where o.id = p_order_id;
$$;

create or replace function pos_private.list_processing_facility_receivers()
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
begin
  perform pos_private.require_admin();
  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', s.id,
      'email', s.email,
      'fullName', coalesce(nullif(btrim(s.full_name), ''), s.email)
    ) order by s.full_name nulls last, s.email)
    from public.pos_staff s
    where s.is_active
      and s.role = 'PROCESSING_FACILITY'
      and s.branch_id = pos_private.processing_facility_branch_id()
  ), '[]'::jsonb);
end;
$$;

create or replace function pos_private.list_processing_target_stock(p_branch_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
begin
  perform pos_private.require_processing_facility();
  if p_branch_id is null then
    raise exception 'Chọn cơ sở đích trước khi tải tồn' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.pos_branches b
    where b.id = p_branch_id and upper(b.code) = 'GCONG'
  ) then
    raise exception 'Cơ sở đích phải là cơ sở bán hàng, không phải xưởng' using errcode = 'P0001';
  end if;

  return coalesce((
    select jsonb_agg(jsonb_build_object(
      'skuId', s.id,
      'sku', s.sku,
      'name', s.name,
      'brandName', br.name,
      'weightChi', coalesce(s.weight_chi, 0),
      'quantity', coalesce(st.quantity, 0),
      'metalClass', p.metal_class
    ) order by s.sku asc)
    from public.pos_inventory_stock st
    join public.pos_skus s on s.id = st.sku_id
    left join public.brands br on br.id = s.brand_id
    left join public.products p on p.id = s.catalog_product_id
    where st.branch_id = p_branch_id
      and coalesce(st.quantity, 0) > 0
      and upper(coalesce(p.metal_class, '')) <> 'ACCESSORY'
  ), '[]'::jsonb);
end;
$$;

create or replace function pos_private.create_processing_out(
  p_lines jsonb,
  p_note text,
  p_facility_receiver_staff_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_actor text;
  v_note text := btrim(coalesce(p_note, ''));
  v_source uuid;
  v_facility uuid := pos_private.processing_facility_branch_id();
  v_gc_no text;
  v_order_id uuid;
  v_line jsonb;
  v_sku_id uuid;
  v_qty integer;
  v_sku record;
  v_line_chi numeric(14,4);
  v_total_qty integer := 0;
  v_total_chi numeric(14,4) := 0;
  v_receiver public.pos_staff%rowtype;
begin
  v_actor := pos_private.require_admin();
  v_source := pos_private.require_current_branch_id();

  if p_facility_receiver_staff_id is null then
    raise exception 'Chọn tài khoản tiếp nhận tại xưởng gia công' using errcode = 'P0001';
  end if;

  select * into v_receiver
  from public.pos_staff s
  where s.id = p_facility_receiver_staff_id
    and s.is_active
    and s.role = 'PROCESSING_FACILITY'
    and s.branch_id = v_facility;

  if not found then
    raise exception 'Tài khoản tiếp nhận không hợp lệ hoặc không thuộc xưởng gia công' using errcode = 'P0001';
  end if;

  if v_note = '' then
    raise exception 'Vui lòng nhập ghi chú cho phiếu xuất gia công' using errcode = 'P0001';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Phiếu xuất gia công phải có ít nhất 1 sản phẩm' using errcode = 'P0001';
  end if;

  v_gc_no := pos_private.next_doc_no('PROCESSING');

  insert into public.pos_processing_orders (
    branch_id, source_branch_id, facility_branch_id, facility_receiver_staff_id,
    gc_no, status, note, actor_email
  )
  values (
    v_source, v_source, v_facility, p_facility_receiver_staff_id,
    v_gc_no, 'AT_FACILITY', v_note, v_actor
  )
  returning id into v_order_id;

  for v_line in select * from jsonb_array_elements(p_lines)
  loop
    v_sku_id := (v_line->>'skuId')::uuid;
    v_qty := coalesce((v_line->>'quantity')::integer, 0);
    if v_sku_id is null or v_qty <= 0 then
      raise exception 'Số lượng xuất gia công phải > 0' using errcode = 'P0001';
    end if;

    select s.id, s.sku, s.name, coalesce(s.weight_chi, 0) as weight_chi,
           b.name as brand_name, p.metal_class
    into v_sku
    from public.pos_skus s
    left join public.brands b on b.id = s.brand_id
    left join public.products p on p.id = s.catalog_product_id
    where s.id = v_sku_id;

    if not found then
      raise exception 'Không tìm thấy mã hàng xuất gia công' using errcode = 'P0001';
    end if;
    if upper(coalesce(v_sku.metal_class, '')) = 'ACCESSORY' then
      raise exception 'Sản phẩm phụ (ACCESSORY) không được xuất đi gia công: %', v_sku.sku using errcode = 'P0001';
    end if;

    v_line_chi := round((v_qty::numeric * v_sku.weight_chi::numeric), 4);

    perform pos_private.apply_stock_change_at(
      v_source, v_sku_id, -v_qty, 'GC_OUT',
      'Xuất đi gia công ' || v_gc_no || ': ' || v_note,
      'PROCESSING_ORDER', v_order_id, v_actor, null, v_sku.brand_name
    );

    perform pos_private.ensure_inventory_stock_row(v_facility, v_sku_id);
    perform pos_private.apply_stock_change_at(
      v_facility, v_sku_id, v_qty, 'GC_FACILITY_IN',
      'Chuyển xưởng gia công ' || v_gc_no,
      'PROCESSING_ORDER', v_order_id, v_actor, null, v_sku.brand_name
    );

    insert into public.pos_processing_out_lines (
      order_id, sku_id, sku_snapshot, product_name_snapshot, brand_name_snapshot,
      quantity, weight_chi_snapshot, total_chi
    ) values (
      v_order_id, v_sku_id, v_sku.sku, v_sku.name, v_sku.brand_name,
      v_qty, v_sku.weight_chi, v_line_chi
    );

    v_total_qty := v_total_qty + v_qty;
    v_total_chi := v_total_chi + v_line_chi;
  end loop;

  update public.pos_processing_orders
  set total_out_qty = v_total_qty,
      total_out_chi = round(v_total_chi, 4)
  where id = v_order_id;

  return pos_private.processing_order_json(v_order_id);
end;
$$;

create or replace function pos_private.void_processing_order(p_gc_no text, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_actor text;
  v_reason text := btrim(coalesce(p_reason, ''));
  v_order public.pos_processing_orders%rowtype;
  v_line record;
  v_facility uuid := pos_private.processing_facility_branch_id();
  v_readable uuid;
begin
  v_actor := pos_private.require_admin();

  if v_reason = '' then
    raise exception 'Vui lòng nhập lý do hủy phiếu gia công' using errcode = 'P0001';
  end if;

  select * into v_order
  from public.pos_processing_orders o
  where upper(o.gc_no) = upper(btrim(coalesce(p_gc_no, '')))
  for update;

  if not found then
    raise exception 'Không tìm thấy phiếu gia công %', p_gc_no using errcode = 'P0001';
  end if;

  v_readable := coalesce(v_order.source_branch_id, v_order.branch_id);
  perform pos_private.assert_doc_readable(v_readable);

  if v_order.status = 'OPEN' and v_order.facility_branch_id is null then
    null;
  elsif v_order.status = 'AT_FACILITY' then
    null;
  else
    raise exception 'Chỉ được hủy phiếu chưa gửi về cơ sở (trạng thái: %)', v_order.status using errcode = 'P0001';
  end if;

  for v_line in
    select * from public.pos_processing_out_lines l where l.order_id = v_order.id order by l.created_at asc
  loop
    if v_order.facility_branch_id is not null then
      perform pos_private.apply_stock_change_at(
        v_facility, v_line.sku_id, -v_line.quantity, 'GC_FACILITY_OUT',
        'Hủy phiếu gia công ' || v_order.gc_no || ': ' || v_reason,
        'PROCESSING_ORDER', v_order.id, v_actor, null, v_line.brand_name_snapshot
      );
      perform pos_private.apply_stock_change_at(
        v_order.source_branch_id, v_line.sku_id, v_line.quantity, 'GC_VOID_RELEASE',
        'Hủy phiếu gia công ' || v_order.gc_no || ': ' || v_reason,
        'PROCESSING_ORDER', v_order.id, v_actor, null, v_line.brand_name_snapshot
      );
    else
      perform pos_private.apply_stock_change_at(
        v_order.branch_id, v_line.sku_id, v_line.quantity, 'GC_VOID_RELEASE',
        'Hủy phiếu gia công ' || v_order.gc_no || ': ' || v_reason,
        'PROCESSING_ORDER', v_order.id, v_actor, null, v_line.brand_name_snapshot
      );
    end if;
  end loop;

  delete from public.pos_processing_draft_lines where order_id = v_order.id;

  update public.pos_processing_orders
  set status = 'VOIDED',
      voided_at = now(),
      voided_by = v_actor,
      void_reason = v_reason
  where id = v_order.id;

  return pos_private.processing_order_json(v_order.id);
end;
$$;

create or replace function pos_private.processing_draft_upsert(p_gc_no text, p_lines jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_actor text;
  v_order public.pos_processing_orders%rowtype;
  v_line jsonb;
  v_kind text;
  v_target_branch uuid;
  v_target_sku uuid;
  v_source_out_line uuid;
  v_qty integer;
  v_weight numeric(14,4);
  v_cost bigint;
  v_labor bigint;
  v_total_chi numeric(14,4);
  v_draft_chi numeric(14,4) := 0;
  v_sku record;
  v_sort integer := 0;
  v_new_json jsonb;
  v_name text;
  v_brand text;
begin
  v_actor := pos_private.require_processing_facility();

  select * into v_order
  from public.pos_processing_orders o
  where upper(o.gc_no) = upper(btrim(coalesce(p_gc_no, '')))
  for update;

  if not found then
    raise exception 'Không tìm thấy phiếu gia công %', p_gc_no using errcode = 'P0001';
  end if;
  if v_order.status <> 'AT_FACILITY' then
    raise exception 'Phiếu % không ở trạng thái xưởng soạn hàng', v_order.gc_no using errcode = 'P0001';
  end if;
  if v_order.facility_branch_id <> pos_private.processing_facility_branch_id() then
    raise exception 'Phiếu không thuộc cơ sở gia công' using errcode = 'P0001';
  end if;

  delete from public.pos_processing_draft_lines where order_id = v_order.id;

  if p_lines is null or jsonb_typeof(p_lines) <> 'array' then
    return pos_private.processing_order_json(v_order.id);
  end if;

  for v_line in select * from jsonb_array_elements(p_lines)
  loop
    v_sort := v_sort + 1;
    v_kind := upper(btrim(coalesce(v_line->>'lineKind', '')));
    v_target_branch := nullif(v_line->>'targetBranchId', '')::uuid;
    v_target_sku := nullif(v_line->>'targetSkuId', '')::uuid;
    v_source_out_line := nullif(v_line->>'sourceOutLineId', '')::uuid;
    v_qty := coalesce((v_line->>'quantity')::integer, 0);
    v_weight := coalesce((v_line->>'weightChi')::numeric, 0);
    v_cost := greatest(0, coalesce((v_line->>'costPriceDong')::bigint, 0));
    v_labor := greatest(0, coalesce((v_line->>'laborDong')::bigint, 0));
    v_new_json := v_line->'newProductJson';

    if v_kind not in ('EXISTING_SKU', 'NEW_PRODUCT') or v_qty <= 0 or v_weight < 0 then
      raise exception 'Dòng draft gia công không hợp lệ' using errcode = 'P0001';
    end if;
    if v_target_branch is null then
      raise exception 'Thiếu cơ sở đích cho dòng draft' using errcode = 'P0001';
    end if;

    v_total_chi := round((v_qty::numeric * v_weight::numeric), 4);
    v_draft_chi := v_draft_chi + v_total_chi;
    v_name := null;
    v_brand := null;

    if v_kind = 'EXISTING_SKU' then
      select s.sku, s.name, b.name
      into v_sku
      from public.pos_skus s
      left join public.brands b on b.id = s.brand_id
      where s.id = v_target_sku;
      if not found then
        raise exception 'Không tìm thấy SKU tại cơ sở đích' using errcode = 'P0001';
      end if;
      v_name := v_sku.name;
      v_brand := v_sku.brand_name;
    else
      if v_new_json is null or jsonb_typeof(v_new_json) <> 'object' then
        raise exception 'Thiếu thông tin sản phẩm mới' using errcode = 'P0001';
      end if;
      v_name := coalesce(v_new_json->>'name', '');
      if btrim(v_name) = '' then
        raise exception 'Tên sản phẩm mới không được trống' using errcode = 'P0001';
      end if;
      if nullif(v_new_json->>'brand_id', '') is null then
        raise exception 'Thương hiệu là bắt buộc' using errcode = 'P0001';
      end if;
    end if;

    insert into public.pos_processing_draft_lines (
      order_id, line_kind, target_branch_id, target_sku_id, source_out_line_id, new_product_json,
      quantity, weight_chi, total_chi, cost_price_dong, labor_dong,
      product_name_snapshot, brand_name_snapshot, sort_order, updated_at
    ) values (
      v_order.id, v_kind, v_target_branch, v_target_sku, v_source_out_line, v_new_json,
      v_qty, v_weight, v_total_chi, v_cost, v_labor,
      v_name, v_brand, v_sort, now()
    );
  end loop;

  v_draft_chi := round(v_draft_chi, 4);
  if v_draft_chi > v_order.total_out_chi then
    raise exception 'Tổng chỉ draft (% chỉ) vượt chỉ đã xuất (% chỉ)', v_draft_chi, v_order.total_out_chi using errcode = 'P0001';
  end if;

  return pos_private.processing_order_json(v_order.id);
end;
$$;

create or replace function pos_private.list_processing_history(
  p_status text default null,
  p_limit integer default 100,
  p_offset integer default 0,
  p_scope text default 'ADMIN'
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 100), 500));
  v_offset integer := greatest(0, coalesce(p_offset, 0));
  v_scope text := upper(coalesce(p_scope, 'ADMIN'));
  v_facility uuid := pos_private.processing_facility_branch_id();
  v_items jsonb;
  v_total bigint;
begin
  if v_scope = 'FACILITY' then
    perform pos_private.require_processing_facility();
  else
    perform pos_private.require_admin();
  end if;

  select count(*) into v_total
  from public.pos_processing_orders o
  where (p_status is null or btrim(p_status) = '' or o.status = upper(btrim(p_status)))
    and (
      (v_scope = 'FACILITY' and o.facility_branch_id = v_facility)
      or (v_scope = 'ADMIN')
    );

  select coalesce(jsonb_agg(row_data order by row_data->>'createdAt' desc), '[]'::jsonb)
  into v_items
  from (
    select (
      pos_private.processing_order_json(o.id)
      || jsonb_build_object(
        'sourceBranchName', sb.name,
        'targetBranchName', tb.name
      )
    ) as row_data
    from public.pos_processing_orders o
    left join public.pos_branches sb on sb.id = o.source_branch_id
    left join public.pos_branches tb on tb.id = o.target_branch_id
    where (p_status is null or btrim(p_status) = '' or o.status = upper(btrim(p_status)))
      and (
        (v_scope = 'FACILITY' and o.facility_branch_id = v_facility)
        or (v_scope = 'ADMIN')
      )
    order by o.created_at desc
    limit v_limit offset v_offset
  ) sub;

  return jsonb_build_object('total', v_total, 'items', coalesce(v_items, '[]'::jsonb));
end;
$$;

drop function if exists public.pos_create_processing_out(jsonb, text);

create or replace function public.pos_list_processing_facility_receivers()
returns jsonb
language sql
security definer
set search_path to ''
as $$ select pos_private.list_processing_facility_receivers(); $$;

create or replace function public.pos_list_processing_target_stock(p_branch_id uuid)
returns jsonb
language sql
security definer
set search_path to ''
as $$ select pos_private.list_processing_target_stock(p_branch_id); $$;

create or replace function public.pos_create_processing_out(
  p_lines jsonb,
  p_note text,
  p_facility_receiver_staff_id uuid
)
returns jsonb
language sql
security definer
set search_path to ''
as $$ select pos_private.create_processing_out(p_lines, p_note, p_facility_receiver_staff_id); $$;

create or replace function public.pos_list_processing_history(
  p_status text default null,
  p_limit integer default 100,
  p_offset integer default 0,
  p_scope text default 'ADMIN'
)
returns jsonb
language sql
security definer
set search_path to ''
as $$ select pos_private.list_processing_history(p_status, p_limit, p_offset, p_scope); $$;

revoke all on function public.pos_list_processing_facility_receivers() from public, anon;
revoke all on function public.pos_list_processing_target_stock(uuid) from public, anon;
revoke all on function public.pos_create_processing_out(jsonb, text, uuid) from public, anon;
revoke all on function public.pos_list_processing_history(text, integer, integer, text) from public, anon;

grant execute on function public.pos_list_processing_facility_receivers() to authenticated, service_role;
grant execute on function public.pos_list_processing_target_stock(uuid) to authenticated, service_role;
grant execute on function public.pos_create_processing_out(jsonb, text, uuid) to authenticated, service_role;
grant execute on function public.pos_list_processing_history(text, integer, integer, text) to authenticated, service_role;

revoke all on function pos_private.list_processing_facility_receivers() from public, anon, authenticated;
revoke all on function pos_private.list_processing_target_stock(uuid) from public, anon, authenticated;