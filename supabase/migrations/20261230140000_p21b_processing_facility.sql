-- P21b: Gia công qua cơ sở gia công + nhập lại 2 bước
-- Ref: docs/pos-big-update/P21-01-PROCESSING-FACILITY-FLOW.md

-- 1) Cơ sở gia công
insert into public.pos_branches (id, code, name, doc_prefix, is_main, is_active, sort_order)
values (
  'b21b0000-0000-4000-8000-00000000fac1'::uuid,
  'GCONG',
  'Cơ sở gia công',
  'GC',
  false,
  true,
  90
)
on conflict (id) do update set
  code = excluded.code,
  name = excluded.name,
  is_active = true;

-- 2) Mở rộng phiếu gia công
alter table public.pos_processing_orders
  add column if not exists source_branch_id uuid references public.pos_branches(id),
  add column if not exists facility_branch_id uuid references public.pos_branches(id),
  add column if not exists target_branch_id uuid references public.pos_branches(id),
  add column if not exists pending_inbound_at timestamptz,
  add column if not exists shipped_by text,
  add column if not exists confirmed_by text;

alter table public.pos_processing_orders drop constraint if exists pos_processing_orders_status_check;
alter table public.pos_processing_orders
  add constraint pos_processing_orders_status_check
  check (
    status = any (
      array[
        'OPEN'::text,
        'AT_FACILITY'::text,
        'PENDING_INBOUND'::text,
        'CLOSED'::text,
        'VOIDED'::text
      ]
    )
  );

create index if not exists idx_pos_processing_orders_target_status
  on public.pos_processing_orders (target_branch_id, status)
  where target_branch_id is not null;

create index if not exists idx_pos_processing_orders_facility_status
  on public.pos_processing_orders (facility_branch_id, status)
  where facility_branch_id is not null;

-- 3) Draft dòng trả (xưởng soạn)
create table if not exists public.pos_processing_draft_lines (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.pos_processing_orders(id) on delete cascade,
  line_kind text not null check (line_kind in ('EXISTING_SKU', 'NEW_PRODUCT')),
  target_branch_id uuid references public.pos_branches(id),
  target_sku_id uuid references public.pos_skus(id) on delete restrict,
  new_product_json jsonb,
  quantity integer not null check (quantity > 0),
  weight_chi numeric(14,4) not null check (weight_chi >= 0),
  total_chi numeric(14,4) not null check (total_chi >= 0),
  cost_price_dong bigint not null default 0 check (cost_price_dong >= 0),
  labor_dong bigint not null default 0 check (labor_dong >= 0),
  product_name_snapshot text,
  brand_name_snapshot text,
  sort_order integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pos_processing_draft_lines_new_product_chk check (
    (line_kind = 'NEW_PRODUCT' and new_product_json is not null and target_sku_id is null)
    or (line_kind = 'EXISTING_SKU' and target_sku_id is not null)
  )
);

create index if not exists idx_pos_processing_draft_lines_order
  on public.pos_processing_draft_lines (order_id, sort_order);

revoke all on public.pos_processing_draft_lines from public, anon, authenticated;
grant select, insert, update, delete on public.pos_processing_draft_lines to service_role;
alter table public.pos_processing_draft_lines enable row level security;

-- 4) Ledger types
alter table public.pos_inventory_transactions
  drop constraint if exists pos_inventory_tx_type_check;

alter table public.pos_inventory_transactions
  add constraint pos_inventory_tx_type_check
  check (type = any (array[
    'PURCHASE_RECEIVED'::text,
    'SALE'::text,
    'CUSTOMER_RETURN'::text,
    'SUPPLIER_RETURN'::text,
    'STOCK_ADJUSTMENT_IN'::text,
    'STOCK_ADJUSTMENT_OUT'::text,
    'PREORDER_FULFILL'::text,
    'SALE_VOID'::text,
    'PURCHASE_VOID'::text,
    'GC_OUT'::text,
    'GC_RETURN_IN'::text,
    'GC_VOID_RELEASE'::text,
    'TRANSFER_OUT'::text,
    'TRANSFER_IN'::text,
    'TRANSFER_CANCEL'::text,
    'TRANSFER_WRITE_OFF'::text,
    'GC_FACILITY_IN'::text,
    'GC_FACILITY_OUT'::text,
    'GC_LOSS'::text
  ]));

-- 5) Helpers
create or replace function pos_private.processing_facility_branch_id()
returns uuid
language sql
immutable
as $$
  select 'b21b0000-0000-4000-8000-00000000fac1'::uuid;
$$;

create or replace function pos_private.current_pos_staff_role()
returns text
language sql
stable
security definer
set search_path to ''
as $$
  select s.role
  from public.pos_staff s
  where lower(s.email) = lower(public.tlkv_current_email())
    and s.is_active
  limit 1;
$$;

create or replace function pos_private.require_processing_facility()
returns text
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_email text := public.tlkv_current_email();
begin
  if v_email = '' then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  if coalesce(pos_private.current_pos_staff_role(), '') <> 'PROCESSING_FACILITY' then
    raise exception 'Forbidden' using errcode = '42501';
  end if;
  perform pos_private.assert_session_fresh();
  return v_email;
end;
$$;

create or replace function pos_private.ensure_inventory_stock_row(
  p_branch_id uuid,
  p_sku_id uuid
)
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  insert into public.pos_inventory_stock (sku_id, branch_id, quantity, updated_at)
  values (p_sku_id, p_branch_id, 0, now())
  on conflict (branch_id, sku_id) do nothing;
end;
$$;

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
  where o.id = p_order_id;
$$;

-- 6) create_processing_out → chuyển tồn nguồn → xưởng, status AT_FACILITY
create or replace function pos_private.create_processing_out(p_lines jsonb, p_note text)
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
begin
  v_actor := pos_private.require_admin();
  v_source := pos_private.require_current_branch_id();

  if v_note = '' then
    raise exception 'Vui lòng nhập ghi chú cho phiếu xuất gia công' using errcode = 'P0001';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Phiếu xuất gia công phải có ít nhất 1 sản phẩm' using errcode = 'P0001';
  end if;

  v_gc_no := pos_private.next_doc_no('PROCESSING');

  insert into public.pos_processing_orders (
    branch_id, source_branch_id, facility_branch_id,
    gc_no, status, note, actor_email
  )
  values (v_source, v_source, v_facility, v_gc_no, 'AT_FACILITY', v_note, v_actor)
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

-- 7) void: OPEN (legacy) hoặc AT_FACILITY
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

  perform pos_private.assert_doc_readable(v_order.branch_id);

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

-- 8) complete_processing_return — chỉ phiếu OPEN legacy (không qua xưởng)
create or replace function pos_private.complete_processing_return(p_gc_no text, p_lines jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_actor text;
  v_order public.pos_processing_orders%rowtype;
  v_line jsonb;
  v_sku_id uuid;
  v_qty integer;
  v_cost bigint;
  v_labor bigint;
  v_sku record;
  v_line_chi numeric(14,4);
  v_total_qty integer := 0;
  v_total_chi numeric(14,4) := 0;
  v_loss_chi numeric(14,4);
  v_branch uuid;
begin
  v_actor := pos_private.require_admin();

  select * into v_order
  from public.pos_processing_orders o
  where upper(o.gc_no) = upper(btrim(coalesce(p_gc_no, '')))
  for update;

  if not found then
    raise exception 'Không tìm thấy phiếu xuất gia công %', p_gc_no using errcode = 'P0001';
  end if;
  if v_order.status <> 'OPEN' or v_order.facility_branch_id is not null then
    raise exception 'Phiếu % phải xác nhận nhập tại cơ sở đích (trạng thái: %)', v_order.gc_no, v_order.status using errcode = 'P0001';
  end if;

  perform pos_private.assert_doc_readable(v_order.branch_id);
  v_branch := v_order.branch_id;

  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Phiếu nhập trả gia công phải có ít nhất 1 sản phẩm' using errcode = 'P0001';
  end if;

  for v_line in select * from jsonb_array_elements(p_lines)
  loop
    v_sku_id := (v_line->>'skuId')::uuid;
    v_qty := coalesce((v_line->>'quantity')::integer, 0);
    v_cost := greatest(0, coalesce((v_line->>'costPriceDong')::bigint, 0));
    v_labor := greatest(0, coalesce((v_line->>'laborDong')::bigint, 0));
    if v_sku_id is null or v_qty <= 0 then
      raise exception 'Số lượng nhập trả phải > 0' using errcode = 'P0001';
    end if;

    select s.id, s.sku, s.name, coalesce(s.weight_chi, 0) as weight_chi, b.name as brand_name
    into v_sku
    from public.pos_skus s
    left join public.brands b on b.id = s.brand_id
    where s.id = v_sku_id;

    if not found then
      raise exception 'Không tìm thấy mã hàng nhập trả' using errcode = 'P0001';
    end if;

    v_line_chi := round((v_qty::numeric * v_sku.weight_chi::numeric), 4);
    v_total_qty := v_total_qty + v_qty;
    v_total_chi := v_total_chi + v_line_chi;

    perform pos_private.ensure_inventory_stock_row(v_branch, v_sku_id);
    perform pos_private.apply_stock_change_at(
      v_branch, v_sku_id, v_qty, 'GC_RETURN_IN',
      'Nhập trả gia công từ Gia công ' || v_order.gc_no,
      'PROCESSING_ORDER', v_order.id, v_actor, v_cost, v_sku.brand_name
    );

    insert into public.pos_processing_return_lines (
      order_id, sku_id, sku_snapshot, product_name_snapshot, brand_name_snapshot,
      quantity, weight_chi, total_chi, cost_price_dong, labor_dong
    ) values (
      v_order.id, v_sku_id, v_sku.sku, v_sku.name, v_sku.brand_name,
      v_qty, v_sku.weight_chi, v_line_chi, v_cost, v_labor
    );
  end loop;

  v_total_chi := round(v_total_chi, 4);
  if v_total_chi > v_order.total_out_chi then
    raise exception 'Tổng số chỉ nhập trả (% chỉ) vượt quá số chỉ đã xuất gia công (% chỉ)', v_total_chi, v_order.total_out_chi using errcode = 'P0001';
  end if;

  v_loss_chi := round(v_order.total_out_chi - v_total_chi, 4);

  update public.pos_processing_orders
  set status = 'CLOSED',
      total_return_qty = v_total_qty,
      total_return_chi = v_total_chi,
      loss_chi = v_loss_chi,
      closed_at = now(),
      closed_by = v_actor
  where id = v_order.id;

  return pos_private.processing_order_json(v_order.id);
end;
$$;

-- 9) Xưởng — lưu draft dòng trả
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
    end if;

    insert into public.pos_processing_draft_lines (
      order_id, line_kind, target_branch_id, target_sku_id, new_product_json,
      quantity, weight_chi, total_chi, cost_price_dong, labor_dong,
      product_name_snapshot, brand_name_snapshot, sort_order, updated_at
    ) values (
      v_order.id, v_kind, v_target_branch, v_target_sku, v_new_json,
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

-- 10) Xưởng — gửi về cơ sở đích
create or replace function pos_private.processing_ship_inbound(p_gc_no text, p_target_branch_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_actor text;
  v_order public.pos_processing_orders%rowtype;
  v_facility uuid := pos_private.processing_facility_branch_id();
  v_line record;
  v_draft_chi numeric(14,4);
  v_draft_cnt bigint;
begin
  v_actor := pos_private.require_processing_facility();

  if p_target_branch_id is null then
    raise exception 'Chọn cơ sở nhận hàng trả' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.pos_branches b where b.id = p_target_branch_id and b.is_active) then
    raise exception 'Cơ sở đích không hợp lệ' using errcode = 'P0001';
  end if;
  if p_target_branch_id = v_facility then
    raise exception 'Cơ sở đích không được là xưởng gia công' using errcode = 'P0001';
  end if;

  select * into v_order
  from public.pos_processing_orders o
  where upper(o.gc_no) = upper(btrim(coalesce(p_gc_no, '')))
  for update;

  if not found then
    raise exception 'Không tìm thấy phiếu gia công %', p_gc_no using errcode = 'P0001';
  end if;
  if v_order.status <> 'AT_FACILITY' then
    raise exception 'Phiếu % không thể gửi (trạng thái %)', v_order.gc_no, v_order.status using errcode = 'P0001';
  end if;

  select count(*), coalesce(sum(d.total_chi), 0)
  into v_draft_cnt, v_draft_chi
  from public.pos_processing_draft_lines d
  where d.order_id = v_order.id;

  if v_draft_cnt = 0 then
    raise exception 'Cần ít nhất 1 dòng hàng trả trước khi gửi' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.pos_processing_draft_lines d
    where d.order_id = v_order.id and d.target_branch_id is distinct from p_target_branch_id
  ) then
    raise exception 'Mọi dòng draft phải cùng cơ sở đích đã chọn' using errcode = 'P0001';
  end if;

  v_draft_chi := round(v_draft_chi, 4);
  if v_draft_chi > v_order.total_out_chi then
    raise exception 'Tổng chỉ draft vượt chỉ đã xuất' using errcode = 'P0001';
  end if;

  for v_line in
    select * from public.pos_processing_out_lines l where l.order_id = v_order.id
  loop
    perform pos_private.apply_stock_change_at(
      v_facility, v_line.sku_id, -v_line.quantity, 'GC_FACILITY_OUT',
      'Xuất kho gia công gửi ' || v_order.gc_no || ' về cơ sở',
      'PROCESSING_ORDER', v_order.id, v_actor, null, v_line.brand_name_snapshot
    );
  end loop;

  update public.pos_processing_orders
  set status = 'PENDING_INBOUND',
      target_branch_id = p_target_branch_id,
      pending_inbound_at = now(),
      shipped_by = v_actor
  where id = v_order.id;

  return pos_private.processing_order_json(v_order.id);
end;
$$;

-- 11) Admin cơ sở đích — xác nhận nhập
create or replace function pos_private.processing_confirm_inbound(p_gc_no text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_actor text;
  v_order public.pos_processing_orders%rowtype;
  v_branch uuid;
  v_draft record;
  v_sku_id uuid;
  v_sku_code text;
  v_sku_name text;
  v_brand_name text;
  v_order_json jsonb;
  v_gold_age_raw text;
  v_gold_age numeric;
  v_total_qty integer := 0;
  v_total_chi numeric(14,4) := 0;
  v_loss_chi numeric(14,4);
begin
  v_actor := pos_private.require_admin();
  v_branch := pos_private.require_current_branch_id();

  select * into v_order
  from public.pos_processing_orders o
  where upper(o.gc_no) = upper(btrim(coalesce(p_gc_no, '')))
  for update;

  if not found then
    raise exception 'Không tìm thấy phiếu gia công %', p_gc_no using errcode = 'P0001';
  end if;
  if v_order.status <> 'PENDING_INBOUND' then
    raise exception 'Phiếu % chưa chờ nhập kho (trạng thái %)', v_order.gc_no, v_order.status using errcode = 'P0001';
  end if;
  if v_order.target_branch_id is distinct from v_branch then
    raise exception 'Phiếu gia công không thuộc cơ sở hiện tại' using errcode = 'P0001';
  end if;

  for v_draft in
    select * from public.pos_processing_draft_lines d
    where d.order_id = v_order.id
    order by d.sort_order asc, d.created_at asc
  loop
    v_sku_id := null;
    v_sku_code := null;
    v_sku_name := null;
    v_brand_name := v_draft.brand_name_snapshot;

    if v_draft.line_kind = 'EXISTING_SKU' then
      v_sku_id := v_draft.target_sku_id;
      select s.sku, s.name, coalesce(v_brand_name, b.name)
      into v_sku_code, v_sku_name, v_brand_name
      from public.pos_skus s
      left join public.brands b on b.id = s.brand_id
      where s.id = v_sku_id;
      if not found then
        raise exception 'SKU nhập trả không tồn tại' using errcode = 'P0001';
      end if;
    else
      v_order_json := v_draft.new_product_json;
      if upper(trim(coalesce(v_order_json->>'metal_class', ''))) = 'ACCESSORY' then
        select created.sku_id, created.sku_code
        into v_sku_id, v_sku_code
        from pos_private.create_accessory_sku(
          v_order_json->>'name',
          nullif(v_order_json->>'brand_id', '')::uuid,
          nullif(v_order_json->>'category_id', '')::uuid,
          v_order_json->>'sku_prefix',
          nullif(v_order_json->>'product_type_id', '')::uuid,
          nullif(v_order_json->>'sell_price_dong', '')::bigint,
          v_order_json->>'price_note'
        ) as created;
      else
        select created.sku_id, created.sku_code
        into v_sku_id, v_sku_code
        from pos_private.create_order_jewelry_sku(
          v_order_json->>'name',
          nullif(v_order_json->>'brand_id', '')::uuid,
          nullif(v_order_json->>'category_id', '')::uuid,
          nullif(v_order_json->>'price_row_id', ''),
          v_order_json->>'price_note',
          coalesce(nullif(v_order_json->>'weight_chi', '')::numeric, v_draft.weight_chi),
          v_order_json->>'sku_prefix',
          coalesce((v_order_json->>'visible')::boolean, false),
          nullif(v_order_json->>'product_type_id', '')::uuid,
          nullif(v_order_json->>'metal_class', '')
        ) as created;

        v_gold_age_raw := nullif(trim(coalesce(v_order_json->>'gold_age', '')), '');
        if v_gold_age_raw is not null then
          v_gold_age := v_gold_age_raw::numeric;
          update public.products p
          set gold_age = v_gold_age
          from public.pos_skus s
          where s.id = v_sku_id and p.id = s.catalog_product_id;
        end if;
      end if;

      select s.name, b.name
      into v_sku_name, v_brand_name
      from public.pos_skus s
      left join public.brands b on b.id = s.brand_id
      where s.id = v_sku_id;
    end if;

    perform pos_private.ensure_inventory_stock_row(v_branch, v_sku_id);
    perform pos_private.apply_stock_change_at(
      v_branch, v_sku_id, v_draft.quantity, 'GC_RETURN_IN',
      'Nhập trả gia công từ Gia công ' || v_order.gc_no,
      'PROCESSING_ORDER', v_order.id, v_actor, v_draft.cost_price_dong, v_brand_name
    );

    insert into public.pos_processing_return_lines (
      order_id, sku_id, sku_snapshot, product_name_snapshot, brand_name_snapshot,
      quantity, weight_chi, total_chi, cost_price_dong, labor_dong
    ) values (
      v_order.id, v_sku_id, v_sku_code, coalesce(v_sku_name, v_draft.product_name_snapshot), v_brand_name,
      v_draft.quantity, v_draft.weight_chi, v_draft.total_chi, v_draft.cost_price_dong, v_draft.labor_dong
    );

    v_total_qty := v_total_qty + v_draft.quantity;
    v_total_chi := v_total_chi + v_draft.total_chi;
  end loop;

  v_total_chi := round(v_total_chi, 4);
  v_loss_chi := round(v_order.total_out_chi - v_total_chi, 4);

  if v_loss_chi > 0 then
    insert into public.pos_inventory_transactions (
      sku_id, type, quantity, before_quantity, after_quantity,
      reason, reference_type, reference_id, actor_email, branch_id
    )
    values (
      null, 'GC_LOSS', 0, 0, 0,
      'Hao hụt gia công từ Gia công ' || v_order.gc_no || ' (' || v_loss_chi::text || ' chỉ)',
      'PROCESSING_ORDER', v_order.id, v_actor, v_branch
    );
  end if;

  delete from public.pos_processing_draft_lines where order_id = v_order.id;

  update public.pos_processing_orders
  set status = 'CLOSED',
      total_return_qty = v_total_qty,
      total_return_chi = v_total_chi,
      loss_chi = v_loss_chi,
      closed_at = now(),
      closed_by = v_actor,
      confirmed_by = v_actor
  where id = v_order.id;

  return pos_private.processing_order_json(v_order.id);
end;
$$;

-- 12) List / get theo vai trò
create or replace function pos_private.list_processing_orders(
  p_status text default null,
  p_limit integer default 50,
  p_offset integer default 0,
  p_scope text default 'SOURCE'
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 50), 200));
  v_offset integer := greatest(0, coalesce(p_offset, 0));
  v_items jsonb;
  v_total bigint;
  v_role text;
  v_branch uuid;
  v_facility uuid := pos_private.processing_facility_branch_id();
  v_scope text := upper(btrim(coalesce(p_scope, 'SOURCE')));
begin
  v_role := pos_private.current_pos_staff_role();

  if v_role = 'PROCESSING_FACILITY' then
    perform pos_private.require_processing_facility();
    select count(*) into v_total
    from public.pos_processing_orders o
    where o.facility_branch_id = v_facility
      and o.status = 'AT_FACILITY'
      and (p_status is null or btrim(p_status) = '' or o.status = upper(btrim(p_status)));

    select coalesce(jsonb_agg(jsonb_build_object(
      'id', o.id, 'gcNo', o.gc_no, 'status', o.status, 'note', o.note,
      'totalOutQty', o.total_out_qty, 'totalOutChi', o.total_out_chi,
      'totalReturnQty', o.total_return_qty, 'totalReturnChi', o.total_return_chi,
      'lossChi', o.loss_chi, 'actorEmail', o.actor_email,
      'createdAt', o.created_at, 'closedAt', o.closed_at, 'voidedAt', o.voided_at,
      'targetBranchId', o.target_branch_id, 'pendingInboundAt', o.pending_inbound_at
    ) order by o.created_at desc), '[]'::jsonb)
    into v_items
    from (
      select *
      from public.pos_processing_orders o
      where o.facility_branch_id = v_facility and o.status = 'AT_FACILITY'
        and (p_status is null or btrim(p_status) = '' or o.status = upper(btrim(p_status)))
      order by o.created_at desc
      limit v_limit offset v_offset
    ) o;

    return jsonb_build_object('items', v_items, 'total', v_total, 'limit', v_limit, 'offset', v_offset);
  end if;

  perform pos_private.require_admin();
  v_branch := pos_private.require_current_branch_id();

  if v_scope = 'INBOUND' then
    select count(*) into v_total
    from public.pos_processing_orders o
    where o.target_branch_id = v_branch
      and o.status = 'PENDING_INBOUND'
      and (p_status is null or btrim(p_status) = '' or o.status = upper(btrim(p_status)));

    select coalesce(jsonb_agg(jsonb_build_object(
      'id', o.id, 'gcNo', o.gc_no, 'status', o.status, 'note', o.note,
      'totalOutQty', o.total_out_qty, 'totalOutChi', o.total_out_chi,
      'totalReturnQty', o.total_return_qty, 'totalReturnChi', o.total_return_chi,
      'lossChi', o.loss_chi, 'actorEmail', o.actor_email,
      'createdAt', o.created_at, 'closedAt', o.closed_at, 'voidedAt', o.voided_at,
      'targetBranchId', o.target_branch_id, 'pendingInboundAt', o.pending_inbound_at
    ) order by o.pending_inbound_at desc nulls last, o.created_at desc), '[]'::jsonb)
    into v_items
    from (
      select *
      from public.pos_processing_orders o
      where o.target_branch_id = v_branch and o.status = 'PENDING_INBOUND'
        and (p_status is null or btrim(p_status) = '' or o.status = upper(btrim(p_status)))
      order by o.pending_inbound_at desc nulls last, o.created_at desc
      limit v_limit offset v_offset
    ) o;
  else
    select count(*) into v_total
    from public.pos_processing_orders o
    where o.branch_id = v_branch
      and (p_status is null or btrim(p_status) = '' or o.status = upper(btrim(p_status)));

    select coalesce(jsonb_agg(jsonb_build_object(
      'id', o.id, 'gcNo', o.gc_no, 'status', o.status, 'note', o.note,
      'totalOutQty', o.total_out_qty, 'totalOutChi', o.total_out_chi,
      'totalReturnQty', o.total_return_qty, 'totalReturnChi', o.total_return_chi,
      'lossChi', o.loss_chi, 'actorEmail', o.actor_email,
      'createdAt', o.created_at, 'closedAt', o.closed_at, 'voidedAt', o.voided_at,
      'targetBranchId', o.target_branch_id, 'pendingInboundAt', o.pending_inbound_at
    ) order by o.created_at desc), '[]'::jsonb)
    into v_items
    from (
      select *
      from public.pos_processing_orders o
      where o.branch_id = v_branch
        and (p_status is null or btrim(p_status) = '' or o.status = upper(btrim(p_status)))
      order by o.created_at desc
      limit v_limit offset v_offset
    ) o;
  end if;

  return jsonb_build_object('items', v_items, 'total', v_total, 'limit', v_limit, 'offset', v_offset);
end;
$$;

create or replace function pos_private.get_processing_order(p_gc_no text)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_role text;
  v_branch uuid;
  v_facility uuid := pos_private.processing_facility_branch_id();
  v_order public.pos_processing_orders%rowtype;
begin
  v_role := pos_private.current_pos_staff_role();

  select o.* into v_order
  from public.pos_processing_orders o
  where upper(o.gc_no) = upper(btrim(coalesce(p_gc_no, '')));

  if not found then
    return null;
  end if;

  if v_role = 'PROCESSING_FACILITY' then
    perform pos_private.require_processing_facility();
    if v_order.facility_branch_id <> v_facility or v_order.status <> 'AT_FACILITY' then
      raise exception 'Forbidden' using errcode = '42501';
    end if;
  elsif v_order.status = 'PENDING_INBOUND' then
    perform pos_private.require_admin();
    v_branch := pos_private.require_current_branch_id();
    if v_order.target_branch_id is distinct from v_branch then
      raise exception 'Forbidden' using errcode = '42501';
    end if;
  else
    perform pos_private.require_admin();
    perform pos_private.assert_doc_readable(v_order.branch_id);
  end if;

  return pos_private.processing_order_json(v_order.id);
end;
$$;

create or replace function pos_private.processing_workspace_counts()
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_role text;
  v_branch uuid;
  v_facility uuid := pos_private.processing_facility_branch_id();
  v_at_facility bigint := 0;
  v_pending_inbound bigint := 0;
begin
  v_role := pos_private.current_pos_staff_role();

  if v_role = 'PROCESSING_FACILITY' then
    perform pos_private.require_processing_facility();
    select count(*) into v_at_facility
    from public.pos_processing_orders o
    where o.facility_branch_id = v_facility and o.status = 'AT_FACILITY';
  else
    perform pos_private.require_admin();
    v_branch := pos_private.require_current_branch_id();
    select count(*) into v_pending_inbound
    from public.pos_processing_orders o
    where o.target_branch_id = v_branch and o.status = 'PENDING_INBOUND';
  end if;

  return jsonb_build_object(
    'atFacility', v_at_facility,
    'pendingInbound', v_pending_inbound
  );
end;
$$;

-- 13) Role PROCESSING_FACILITY + NV xưởng
alter table public.pos_staff drop constraint if exists pos_staff_role_check;
alter table public.pos_staff
  add constraint pos_staff_role_check
  check (
    role = any (
      array[
        'ADMIN'::text,
        'STAFF'::text,
        'ADMIN_VIEWER'::text,
        'BRANCH_MANAGER'::text,
        'CUSTOMER_CARE'::text,
        'PROCESSING_FACILITY'::text
      ]
    )
  );

insert into public.pos_staff (
  auth_user_id, staff_no, full_name, email, phone, role, is_active, note, branch_id
)
select
  u.id,
  'GCONG01',
  'Xưởng gia công',
  'giacongtlkv@gmail.com',
  null,
  'PROCESSING_FACILITY',
  true,
  'P21b — chỉ màn Gia công',
  pos_private.processing_facility_branch_id()
from auth.users u
where lower(u.email) = lower('giacongtlkv@gmail.com')
  and not exists (
    select 1 from public.pos_staff s where lower(s.email) = lower('giacongtlkv@gmail.com')
  );

-- 14) Public RPC — drop overload cũ 3 tham số nếu còn
drop function if exists public.pos_list_processing_orders(text, integer, integer);

create or replace function public.pos_list_processing_orders(
  p_status text default null,
  p_limit integer default 50,
  p_offset integer default 0,
  p_scope text default 'SOURCE'
)
returns jsonb
language sql
security definer
set search_path to ''
as $$ select pos_private.list_processing_orders(p_status, p_limit, p_offset, p_scope); $$;

create or replace function public.pos_get_processing_order(p_gc_no text)
returns jsonb
language sql
security definer
set search_path to ''
as $$ select pos_private.get_processing_order(p_gc_no); $$;

create or replace function public.pos_create_processing_out(p_lines jsonb, p_note text)
returns jsonb
language sql
security definer
set search_path to ''
as $$ select pos_private.create_processing_out(p_lines, p_note); $$;

create or replace function public.pos_complete_processing_return(p_gc_no text, p_lines jsonb)
returns jsonb
language sql
security definer
set search_path to ''
as $$ select pos_private.complete_processing_return(p_gc_no, p_lines); $$;

create or replace function public.pos_void_processing_order(p_gc_no text, p_reason text)
returns jsonb
language sql
security definer
set search_path to ''
as $$ select pos_private.void_processing_order(p_gc_no, p_reason); $$;

create or replace function public.pos_processing_draft_upsert(p_gc_no text, p_lines jsonb)
returns jsonb
language sql
security definer
set search_path to ''
as $$ select pos_private.processing_draft_upsert(p_gc_no, p_lines); $$;

create or replace function public.pos_processing_ship_inbound(p_gc_no text, p_target_branch_id uuid)
returns jsonb
language sql
security definer
set search_path to ''
as $$ select pos_private.processing_ship_inbound(p_gc_no, p_target_branch_id); $$;

create or replace function public.pos_processing_confirm_inbound(p_gc_no text)
returns jsonb
language sql
security definer
set search_path to ''
as $$ select pos_private.processing_confirm_inbound(p_gc_no); $$;

create or replace function public.pos_processing_workspace_counts()
returns jsonb
language sql
security definer
set search_path to ''
as $$ select pos_private.processing_workspace_counts(); $$;

revoke all on function pos_private.processing_facility_branch_id() from public, anon, authenticated;
revoke all on function pos_private.current_pos_staff_role() from public, anon, authenticated;
revoke all on function pos_private.require_processing_facility() from public, anon, authenticated;
revoke all on function pos_private.ensure_inventory_stock_row(uuid, uuid) from public, anon, authenticated;
revoke all on function pos_private.processing_draft_upsert(text, jsonb) from public, anon, authenticated;
revoke all on function pos_private.processing_ship_inbound(text, uuid) from public, anon, authenticated;
revoke all on function pos_private.processing_confirm_inbound(text) from public, anon, authenticated;
revoke all on function pos_private.processing_workspace_counts() from public, anon, authenticated;

revoke all on function public.pos_list_processing_orders(text, integer, integer, text) from public, anon;
revoke all on function public.pos_processing_draft_upsert(text, jsonb) from public, anon;
revoke all on function public.pos_processing_ship_inbound(text, uuid) from public, anon;
revoke all on function public.pos_processing_confirm_inbound(text) from public, anon;
revoke all on function public.pos_processing_workspace_counts() from public, anon;

grant execute on function public.pos_list_processing_orders(text, integer, integer, text) to authenticated, service_role;
grant execute on function public.pos_processing_draft_upsert(text, jsonb) to authenticated, service_role;
grant execute on function public.pos_processing_ship_inbound(text, uuid) to authenticated, service_role;
grant execute on function public.pos_processing_confirm_inbound(text) to authenticated, service_role;
grant execute on function public.pos_processing_workspace_counts() to authenticated, service_role;