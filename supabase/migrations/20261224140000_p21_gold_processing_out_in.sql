-- P21: Xuất đi gia công & Nhập trả gia công (TLKV POS)
-- Ref: docs/pos-big-update/P21-00-GOLD-PROCESSING-OUT-IN.md
-- §32.1 Data API GRANT: RPC-only tables — revoke anon/authenticated, grant service_role, enable RLS.

create sequence if not exists public.pos_processing_order_seq start with 1 increment by 1;
revoke all on sequence public.pos_processing_order_seq from public, anon, authenticated;
grant usage, select, update on sequence public.pos_processing_order_seq to service_role;

create table if not exists public.pos_processing_orders (
  id uuid primary key default gen_random_uuid(),
  gc_no text not null unique,
  status text not null default 'OPEN' check (status in ('OPEN', 'CLOSED', 'VOIDED')),
  note text not null check (btrim(note) <> ''),
  total_out_qty integer not null default 0 check (total_out_qty >= 0),
  total_out_chi numeric(14,4) not null default 0 check (total_out_chi >= 0),
  total_return_qty integer not null default 0 check (total_return_qty >= 0),
  total_return_chi numeric(14,4) not null default 0 check (total_return_chi >= 0),
  loss_chi numeric(14,4) not null default 0 check (loss_chi >= 0),
  actor_email text not null,
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  closed_by text,
  voided_at timestamptz,
  voided_by text,
  void_reason text
);

create index if not exists idx_pos_processing_orders_status_created
  on public.pos_processing_orders (status, created_at desc);

create table if not exists public.pos_processing_out_lines (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.pos_processing_orders(id) on delete cascade,
  sku_id uuid not null references public.pos_skus(id) on delete restrict,
  sku_snapshot text not null,
  product_name_snapshot text not null,
  brand_name_snapshot text,
  quantity integer not null check (quantity > 0),
  weight_chi_snapshot numeric(14,4) not null check (weight_chi_snapshot >= 0),
  total_chi numeric(14,4) not null check (total_chi >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_pos_processing_out_lines_order
  on public.pos_processing_out_lines (order_id);

create table if not exists public.pos_processing_return_lines (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.pos_processing_orders(id) on delete cascade,
  sku_id uuid not null references public.pos_skus(id) on delete restrict,
  sku_snapshot text not null,
  product_name_snapshot text not null,
  brand_name_snapshot text,
  quantity integer not null check (quantity > 0),
  weight_chi numeric(14,4) not null check (weight_chi >= 0),
  total_chi numeric(14,4) not null check (total_chi >= 0),
  cost_price_dong bigint not null default 0 check (cost_price_dong >= 0),
  labor_dong bigint not null default 0 check (labor_dong >= 0),
  created_at timestamptz not null default now()
);

create index if not exists idx_pos_processing_return_lines_order
  on public.pos_processing_return_lines (order_id);

-- §32.1 explicit grants (RPC-only; no anon / no direct authenticated table CRUD)
revoke all on public.pos_processing_orders,
  public.pos_processing_out_lines,
  public.pos_processing_return_lines
  from public, anon, authenticated;

grant select, insert, update, delete on public.pos_processing_orders,
  public.pos_processing_out_lines,
  public.pos_processing_return_lines
  to service_role;

alter table public.pos_processing_orders enable row level security;
alter table public.pos_processing_out_lines enable row level security;
alter table public.pos_processing_return_lines enable row level security;

-- Extend pos_inventory_transactions type check for processing ledger entries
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
    'GC_VOID_RELEASE'::text
  ]));

-- Helper: serialize one processing order with outLines & returnLines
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
    'totalOutQty', o.total_out_qty,
    'totalOutChi', o.total_out_chi,
    'totalReturnQty', o.total_return_qty,
    'totalReturnChi', o.total_return_chi,
    'lossChi', o.loss_chi,
    'actorEmail', o.actor_email,
    'createdAt', o.created_at,
    'closedAt', o.closed_at,
    'closedBy', o.closed_by,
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
    ), '[]'::jsonb)
  )
  from public.pos_processing_orders o
  where o.id = p_order_id;
$$;

create or replace function pos_private.list_processing_orders(
  p_status text default null,
  p_limit integer default 50,
  p_offset integer default 0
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
begin
  perform pos_private.require_admin();

  select count(*) into v_total
  from public.pos_processing_orders o
  where p_status is null or btrim(p_status) = '' or o.status = upper(btrim(p_status));

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', o.id,
    'gcNo', o.gc_no,
    'status', o.status,
    'note', o.note,
    'totalOutQty', o.total_out_qty,
    'totalOutChi', o.total_out_chi,
    'totalReturnQty', o.total_return_qty,
    'totalReturnChi', o.total_return_chi,
    'lossChi', o.loss_chi,
    'actorEmail', o.actor_email,
    'createdAt', o.created_at,
    'closedAt', o.closed_at,
    'voidedAt', o.voided_at
  ) order by o.created_at desc), '[]'::jsonb)
  into v_items
  from (
    select *
    from public.pos_processing_orders o
    where p_status is null or btrim(p_status) = '' or o.status = upper(btrim(p_status))
    order by o.created_at desc
    limit v_limit offset v_offset
  ) o;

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
  v_id uuid;
begin
  perform pos_private.require_admin();
  select o.id into v_id
  from public.pos_processing_orders o
  where upper(o.gc_no) = upper(btrim(coalesce(p_gc_no, '')));
  if v_id is null then
    return null;
  end if;
  return pos_private.processing_order_json(v_id);
end;
$$;

create or replace function pos_private.create_processing_out(
  p_lines jsonb,
  p_note text
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_actor text;
  v_note text := btrim(coalesce(p_note, ''));
  v_gc_no text;
  v_order_id uuid;
  v_line jsonb;
  v_sku_id uuid;
  v_qty integer;
  v_sku record;
  v_before integer;
  v_after integer;
  v_line_chi numeric(14,4);
  v_total_qty integer := 0;
  v_total_chi numeric(14,4) := 0;
begin
  v_actor := pos_private.require_admin();

  if v_note = '' then
    raise exception 'Vui lòng nhập ghi chú cho phiếu xuất gia công' using errcode = 'P0001';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Phiếu xuất gia công phải có ít nhất 1 sản phẩm' using errcode = 'P0001';
  end if;

  v_gc_no := 'GC' || lpad(nextval('public.pos_processing_order_seq')::text, 6, '0');

  insert into public.pos_processing_orders (gc_no, status, note, actor_email)
  values (v_gc_no, 'OPEN', v_note, v_actor)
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

    select st.quantity into v_before
    from public.pos_inventory_stock st
    where st.sku_id = v_sku_id
    for update;

    if not found or coalesce(v_before, 0) < v_qty then
      raise exception 'Tồn bán được không đủ cho % (còn %, yêu cầu %)', v_sku.sku, coalesce(v_before, 0), v_qty using errcode = 'P0001';
    end if;

    v_after := v_before - v_qty;
    v_line_chi := round((v_qty::numeric * v_sku.weight_chi::numeric), 4);

    update public.pos_inventory_stock
    set quantity = v_after, updated_at = now()
    where sku_id = v_sku_id;

    insert into public.pos_inventory_transactions (
      sku_id, type, quantity, before_quantity, after_quantity,
      reason, reference_type, reference_id, actor_email,
      sku_snapshot, product_name_snapshot, brand_name_snapshot
    ) values (
      v_sku_id, 'GC_OUT', -v_qty, v_before, v_after,
      'Xuất đi gia công ' || v_gc_no || ': ' || v_note,
      'PROCESSING_ORDER', v_order_id, v_actor,
      v_sku.sku, v_sku.name, v_sku.brand_name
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

create or replace function pos_private.complete_processing_return(
  p_gc_no text,
  p_lines jsonb
)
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
  v_before integer;
  v_after integer;
  v_line_chi numeric(14,4);
  v_total_qty integer := 0;
  v_total_chi numeric(14,4) := 0;
  v_loss_chi numeric(14,4);
begin
  v_actor := pos_private.require_admin();

  select * into v_order
  from public.pos_processing_orders o
  where upper(o.gc_no) = upper(btrim(coalesce(p_gc_no, '')))
  for update;

  if not found then
    raise exception 'Không tìm thấy phiếu xuất gia công %', p_gc_no using errcode = 'P0001';
  end if;
  if v_order.status <> 'OPEN' then
    raise exception 'Phiếu gia công % đã đóng hoặc đã hủy (trạng thái: %)', v_order.gc_no, v_order.status using errcode = 'P0001';
  end if;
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

    insert into public.pos_inventory_stock (sku_id, quantity, updated_at, last_cost_dong)
    values (v_sku_id, 0, now(), case when v_cost > 0 then v_cost else null end)
    on conflict (sku_id) do nothing;

    select st.quantity into v_before
    from public.pos_inventory_stock st
    where st.sku_id = v_sku_id
    for update;

    v_after := coalesce(v_before, 0) + v_qty;

    update public.pos_inventory_stock
    set quantity = v_after,
        updated_at = now(),
        last_cost_dong = case when v_cost > 0 then v_cost else last_cost_dong end
    where sku_id = v_sku_id;

    insert into public.pos_inventory_transactions (
      sku_id, type, quantity, before_quantity, after_quantity,
      reason, reference_type, reference_id, actor_email, cost_price_dong,
      sku_snapshot, product_name_snapshot, brand_name_snapshot
    ) values (
      v_sku_id, 'GC_RETURN_IN', v_qty, coalesce(v_before, 0), v_after,
      'Nhập trả gia công ' || v_order.gc_no,
      'PROCESSING_ORDER', v_order.id, v_actor, v_cost,
      v_sku.sku, v_sku.name, v_sku.brand_name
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

create or replace function pos_private.void_processing_order(
  p_gc_no text,
  p_reason text
)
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
  v_before integer;
  v_after integer;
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
  if v_order.status <> 'OPEN' then
    raise exception 'Chỉ được hủy phiếu gia công đang mở (trạng thái hiện tại: %)', v_order.status using errcode = 'P0001';
  end if;

  for v_line in
    select * from public.pos_processing_out_lines l where l.order_id = v_order.id order by l.created_at asc
  loop
    select st.quantity into v_before
    from public.pos_inventory_stock st
    where st.sku_id = v_line.sku_id
    for update;

    v_after := coalesce(v_before, 0) + v_line.quantity;

    update public.pos_inventory_stock
    set quantity = v_after, updated_at = now()
    where sku_id = v_line.sku_id;

    insert into public.pos_inventory_transactions (
      sku_id, type, quantity, before_quantity, after_quantity,
      reason, reference_type, reference_id, actor_email,
      sku_snapshot, product_name_snapshot, brand_name_snapshot
    ) values (
      v_line.sku_id, 'GC_VOID_RELEASE', v_line.quantity, coalesce(v_before, 0), v_after,
      'Hủy phiếu gia công ' || v_order.gc_no || ': ' || v_reason,
      'PROCESSING_ORDER', v_order.id, v_actor,
      v_line.sku_snapshot, v_line.product_name_snapshot, v_line.brand_name_snapshot
    );
  end loop;

  update public.pos_processing_orders
  set status = 'VOIDED',
      voided_at = now(),
      voided_by = v_actor,
      void_reason = v_reason
  where id = v_order.id;

  return pos_private.processing_order_json(v_order.id);
end;
$$;

-- Public thin RPC wrappers
create or replace function public.pos_list_processing_orders(
  p_status text default null,
  p_limit integer default 50,
  p_offset integer default 0
)
returns jsonb language sql security definer set search_path to ''
as $$ select pos_private.list_processing_orders(p_status, p_limit, p_offset); $$;

create or replace function public.pos_get_processing_order(p_gc_no text)
returns jsonb language sql security definer set search_path to ''
as $$ select pos_private.get_processing_order(p_gc_no); $$;

create or replace function public.pos_create_processing_out(p_lines jsonb, p_note text)
returns jsonb language sql security definer set search_path to ''
as $$ select pos_private.create_processing_out(p_lines, p_note); $$;

create or replace function public.pos_complete_processing_return(p_gc_no text, p_lines jsonb)
returns jsonb language sql security definer set search_path to ''
as $$ select pos_private.complete_processing_return(p_gc_no, p_lines); $$;

create or replace function public.pos_void_processing_order(p_gc_no text, p_reason text)
returns jsonb language sql security definer set search_path to ''
as $$ select pos_private.void_processing_order(p_gc_no, p_reason); $$;

revoke all on function pos_private.processing_order_json(uuid) from public, anon, authenticated;
revoke all on function pos_private.list_processing_orders(text, integer, integer) from public, anon, authenticated;
revoke all on function pos_private.get_processing_order(text) from public, anon, authenticated;
revoke all on function pos_private.create_processing_out(jsonb, text) from public, anon, authenticated;
revoke all on function pos_private.complete_processing_return(text, jsonb) from public, anon, authenticated;
revoke all on function pos_private.void_processing_order(text, text) from public, anon, authenticated;

revoke all on function public.pos_list_processing_orders(text, integer, integer) from public, anon;
revoke all on function public.pos_get_processing_order(text) from public, anon;
revoke all on function public.pos_create_processing_out(jsonb, text) from public, anon;
revoke all on function public.pos_complete_processing_return(text, jsonb) from public, anon;
revoke all on function public.pos_void_processing_order(text, text) from public, anon;

grant execute on function public.pos_list_processing_orders(text, integer, integer) to authenticated, service_role;
grant execute on function public.pos_get_processing_order(text) to authenticated, service_role;
grant execute on function public.pos_create_processing_out(jsonb, text) to authenticated, service_role;
grant execute on function public.pos_complete_processing_return(text, jsonb) to authenticated, service_role;
grant execute on function public.pos_void_processing_order(text, text) to authenticated, service_role;
