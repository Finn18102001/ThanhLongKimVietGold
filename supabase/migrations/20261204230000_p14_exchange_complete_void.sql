-- P14: Mua đổi / Bán đổi — schema link + atomic complete/void
-- SRS: docs/pos-big-update/P14-00 / P14-01
-- Q3=A atomic; Q2=C YC |NET|; D4 store catalog only; D5 skip-melt; D2 stock at complete (not YC gate)
-- §32.1: GRANT tường minh trên bảng mới.

-- ---------------------------------------------------------------------------
-- A1 Snapshot columns/routines metadata (rollback reference)
-- ---------------------------------------------------------------------------
do $$
begin
  create schema if not exists tlkv_backup_20261110;
  create table if not exists tlkv_backup_20261110._routines_p14_exchange (
    schema_name text,
    proname text,
    identity_args text,
    definition text,
    snapshotted_at timestamptz default now()
  );
  -- New RPCs: snapshot empty row markers before create
  insert into tlkv_backup_20261110._routines_p14_exchange (schema_name, proname, identity_args, definition)
  values
    ('pos_private', 'complete_exchange', 'new', 'P14 pre-create'),
    ('public', 'pos_complete_exchange', 'new', 'P14 pre-create'),
    ('pos_private', 'void_exchange', 'new', 'P14 pre-create'),
    ('public', 'pos_void_exchange', 'new', 'P14 pre-create');
exception when others then
  raise notice 'P14 backup snapshot soft-fail: %', sqlerrm;
end $$;

-- ---------------------------------------------------------------------------
-- A2 pos_exchange_groups + link columns
-- ---------------------------------------------------------------------------
create table if not exists public.pos_exchange_groups (
  id uuid primary key default gen_random_uuid(),
  exchange_no text not null unique,
  status text not null default 'COMPLETED'
    check (status in ('COMPLETED', 'VOIDED')),
  customer_id uuid not null references public.pos_customers (id),
  buy_id uuid null,
  sale_id uuid null,
  invoice_id uuid null,
  buy_total_dong bigint not null default 0 check (buy_total_dong >= 0),
  sell_total_dong bigint not null default 0 check (sell_total_dong >= 0),
  net_dong bigint not null default 0,
  yc_kind text null check (yc_kind is null or yc_kind in ('THU', 'CHI')),
  yc_request_id uuid null,
  yc_code text null,
  payment_method text not null default 'CASH',
  note text null,
  idempotency_key text not null unique,
  actor_email text not null,
  completed_at timestamptz null,
  voided_at timestamptz null,
  voided_by text null,
  void_reason text null,
  created_at timestamptz not null default now()
);

create index if not exists pos_exchange_groups_customer_idx
  on public.pos_exchange_groups (customer_id, created_at desc);
create index if not exists pos_exchange_groups_buy_idx
  on public.pos_exchange_groups (buy_id) where buy_id is not null;
create index if not exists pos_exchange_groups_sale_idx
  on public.pos_exchange_groups (sale_id) where sale_id is not null;

comment on table public.pos_exchange_groups is
  'P14: nhóm đổi hàng 1 mua + 1 bán; NET=BUY-SELL; YC chỉ |NET| khi ≠0.';

-- §32.1 Data API GRANT (không grant anon)
grant select on public.pos_exchange_groups to authenticated;
grant select, insert, update, delete on public.pos_exchange_groups to service_role;
revoke all on public.pos_exchange_groups from anon;

alter table public.pos_exchange_groups enable row level security;

drop policy if exists pos_exchange_groups_select_authenticated on public.pos_exchange_groups;
create policy pos_exchange_groups_select_authenticated
  on public.pos_exchange_groups for select to authenticated
  using (true);

-- Writes go through SECURITY DEFINER RPCs; no direct insert/update policy for authenticated.

alter table public.pos_buys
  add column if not exists exchange_group_id uuid null;

alter table public.pos_sales
  add column if not exists exchange_group_id uuid null;

do $$
begin
  if not exists (
    select 1 from pg_constraint where conname = 'pos_buys_exchange_group_id_fkey'
  ) then
    alter table public.pos_buys
      add constraint pos_buys_exchange_group_id_fkey
      foreign key (exchange_group_id) references public.pos_exchange_groups (id);
  end if;
  if not exists (
    select 1 from pg_constraint where conname = 'pos_sales_exchange_group_id_fkey'
  ) then
    alter table public.pos_sales
      add constraint pos_sales_exchange_group_id_fkey
      foreign key (exchange_group_id) references public.pos_exchange_groups (id);
  end if;
end $$;

create index if not exists pos_buys_exchange_group_idx
  on public.pos_buys (exchange_group_id) where exchange_group_id is not null;
create index if not exists pos_sales_exchange_group_idx
  on public.pos_sales (exchange_group_id) where exchange_group_id is not null;

-- ---------------------------------------------------------------------------
-- Sequence for exchange_no
-- ---------------------------------------------------------------------------
create sequence if not exists public.pos_exchange_seq;

-- ---------------------------------------------------------------------------
-- B1 complete_exchange (private + public)
-- ---------------------------------------------------------------------------
create or replace function pos_private.complete_exchange(
  p_customer_id uuid,
  p_buy_items jsonb,
  p_sell_items jsonb,
  p_payment_method text default 'CASH',
  p_note text default null,
  p_idempotency_key text default null,
  p_approve_price_exception boolean default false,
  p_price_exception_reason text default null,
  p_receive_account_kind text default null,
  p_receive_account_note text default null,
  p_operator_staff_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_actor text;
  v_is_admin boolean;
  v_fund_on boolean;
  v_key text;
  v_existing public.pos_exchange_groups%rowtype;
  v_customer record;
  v_method text;
  v_note text;
  v_group_id uuid;
  v_exchange_no text;
  v_buy_id uuid;
  v_buy_no text;
  v_sale_id uuid;
  v_sale_no text;
  v_invoice_id uuid;
  v_invoice_no text;
  v_buy_total bigint := 0;
  v_sell_total bigint := 0;
  v_net bigint;
  v_buy_paid bigint;
  v_buy_remaining bigint;
  v_sale_paid bigint;
  v_sale_remaining bigint;
  v_buy_pay_status text;
  v_sale_pay_status text;
  v_yc jsonb := null;
  v_yc_kind text := null;
  v_yc_amount bigint := 0;
  v_staff_id uuid;
  v_staff_name text;
  v_related_gold uuid;
  v_operator uuid;
  v_item record;
  v_sku public.pos_skus%rowtype;
  v_qty int;
  v_weight numeric;
  v_unit bigint;
  v_ref bigint;
  v_line bigint;
  v_diff bigint;
  v_exception boolean;
  v_name text;
  v_brand_id uuid;
  v_brand_name text;
  v_cost_piece bigint;
  v_stock_qty int;
  v_gold_stock int;
  v_board_unit numeric;
  v_labor bigint;
  v_gold_sell bigint;
  v_price_row text;
  v_yc_lines jsonb;
begin
  v_actor := pos_private.require_pos_user();
  v_is_admin := public.tlkv_is_admin();
  v_fund_on := pos_private.employee_fund_flag_on();

  if not v_fund_on then
    raise exception 'P14_FLAG_OFF: Bật Quỹ NV mới dùng Mua đổi / Bán đổi' using errcode = '22023';
  end if;

  v_key := nullif(trim(coalesce(p_idempotency_key, '')), '');
  if v_key is null then
    raise exception 'Thiếu idempotency_key' using errcode = '22023';
  end if;

  select * into v_existing
  from public.pos_exchange_groups g
  where g.idempotency_key = v_key;
  if v_existing.id is not null then
    return jsonb_build_object(
      'ok', true,
      'alreadyExists', true,
      'exchangeGroupId', v_existing.id,
      'exchangeNo', v_existing.exchange_no,
      'buyId', v_existing.buy_id,
      'saleId', v_existing.sale_id,
      'invoiceId', v_existing.invoice_id,
      'buyTotalDong', v_existing.buy_total_dong,
      'sellTotalDong', v_existing.sell_total_dong,
      'netDong', v_existing.net_dong,
      'ycKind', v_existing.yc_kind,
      'ycCode', v_existing.yc_code
    );
  end if;

  if p_customer_id is null then
    raise exception 'Thiếu khách hàng' using errcode = '22023';
  end if;
  select c.id, c.name, c.phone, c.citizen_id, c.address, c.bank_account, c.bank_account_holder
  into v_customer
  from public.pos_customers c where c.id = p_customer_id;
  if v_customer.id is null then
    raise exception 'Khách hàng không tồn tại' using errcode = 'P0002';
  end if;

  if jsonb_typeof(p_buy_items) <> 'array' or jsonb_array_length(p_buy_items) < 1 then
    raise exception 'Đổi cần ít nhất 1 dòng mua (phía khách)' using errcode = '22023';
  end if;
  if jsonb_typeof(p_sell_items) <> 'array' or jsonb_array_length(p_sell_items) < 1 then
    raise exception 'Đổi cần ít nhất 1 dòng bán (phía cửa hàng)' using errcode = '22023';
  end if;

  v_method := upper(trim(coalesce(p_payment_method, 'CASH')));
  if v_method not in ('CASH', 'TRANSFER', 'CARD', 'MIXED') then
    v_method := 'CASH';
  end if;
  v_note := nullif(trim(coalesce(p_note, '')), '');

  v_operator := p_operator_staff_id;
  select s.id, s.full_name into v_staff_id, v_staff_name
  from public.pos_staff s
  where lower(s.email) = lower(v_actor) and s.is_active
  limit 1;
  if v_operator is null then
    v_operator := v_staff_id;
  end if;
  if v_operator is not null then
    select a.id into v_related_gold
    from public.pos_employee_gold_accounts a
    where a.kind = 'STAFF' and a.staff_id = v_operator and a.is_active
    limit 1;
  end if;

  -- ---- Pass 1: validate buy lines (catalog only, no market) + sum ----
  for v_item in
    select * from jsonb_to_recordset(p_buy_items) as x(
      sku_id uuid,
      quantity integer,
      weight_chi numeric,
      unit_price_dong bigint
    )
  loop
    if v_item.sku_id is null then
      raise exception 'P14_BUY_SKU_REQUIRED: Đổi chỉ nhận SKU cửa hàng (không vàng TT)' using errcode = '22023';
    end if;
    v_qty := coalesce(v_item.quantity, 0);
    if v_qty < 1 then
      raise exception 'SL mua phải ≥ 1' using errcode = '22023';
    end if;
    select * into v_sku from public.pos_skus where id = v_item.sku_id for share;
    if v_sku.id is null or not v_sku.is_active then
      raise exception 'SKU mua không tồn tại hoặc ngừng bán' using errcode = 'P0001';
    end if;
    if coalesce(v_sku.is_market_gold, false) then
      raise exception 'P14_NO_MARKET: Không đổi vàng/bạc thị trường' using errcode = '22023';
    end if;
    v_weight := coalesce(v_item.weight_chi, v_sku.weight_chi);
    if v_weight is null or v_weight <= 0 then
      raise exception 'KL mua phải > 0' using errcode = '22023';
    end if;
    v_unit := coalesce(v_item.unit_price_dong, 0);
    if v_unit < 0 then
      raise exception 'Đơn giá mua không hợp lệ' using errcode = '22023';
    end if;
    v_ref := null;
    if v_sku.price_row_id is not null then
      select r.buy into v_ref from public.gold_price_rows r where r.price_row_id = v_sku.price_row_id;
    end if;
    if v_ref is null then
      v_ref := v_unit;
    end if;
    perform pos_private.assert_price_within_or_exception(
      v_unit, v_ref, p_approve_price_exception, v_is_admin, p_price_exception_reason
    );
    v_line := (v_unit::numeric * v_weight * v_qty)::bigint;
    if v_line < 0 then
      raise exception 'Thành tiền mua không hợp lệ' using errcode = '22023';
    end if;
    v_buy_total := v_buy_total + v_line;
  end loop;

  -- ---- Pass 1b: validate sell lines + stock (+ custody if QV) ----
  for v_item in
    select * from jsonb_to_recordset(p_sell_items) as x(
      sku_id uuid,
      quantity integer,
      unit_price_dong bigint
    )
  loop
    if v_item.sku_id is null then
      raise exception 'SKU bán bắt buộc' using errcode = '22023';
    end if;
    v_qty := coalesce(v_item.quantity, 0);
    if v_qty < 1 then
      raise exception 'SL bán phải ≥ 1' using errcode = '22023';
    end if;
    select * into v_sku from public.pos_skus where id = v_item.sku_id for share;
    if v_sku.id is null or not v_sku.is_active then
      raise exception 'SKU bán không tồn tại hoặc ngừng bán' using errcode = 'P0001';
    end if;
    if coalesce(v_sku.is_market_gold, false) then
      raise exception 'P14_NO_MARKET: Không đổi vàng/bạc thị trường' using errcode = '22023';
    end if;
    select coalesce(s.quantity, 0) into v_stock_qty
    from public.pos_inventory_stock s where s.sku_id = v_item.sku_id;
    if coalesce(v_stock_qty, 0) < v_qty then
      raise exception 'Không đủ tồn kho cửa hàng (SKU %, cần %, có %)',
        v_sku.sku, v_qty, coalesce(v_stock_qty, 0) using errcode = 'P0001';
    end if;
    if v_related_gold is not null then
      select coalesce(gs.quantity, 0) into v_gold_stock
      from public.pos_employee_gold_stock gs
      where gs.account_id = v_related_gold and gs.sku_id = v_item.sku_id;
      if coalesce(v_gold_stock, 0) < v_qty then
        raise exception
          'EMP_GOLD_INSUFFICIENT_QTY: SKU chưa được cấp đủ (cần %, có %)',
          v_qty, coalesce(v_gold_stock, 0) using errcode = '22023';
      end if;
    end if;
    v_unit := coalesce(v_item.unit_price_dong, 0);
    if v_unit < 0 then
      raise exception 'Đơn giá bán không hợp lệ' using errcode = '22023';
    end if;
    v_line := (v_unit::numeric * v_qty)::bigint;
    v_sell_total := v_sell_total + v_line;
  end loop;

  v_net := v_buy_total - v_sell_total;

  -- Payment split on docs: offset by exchange; cash only |NET|
  if v_net > 0 then
    -- CH trả khách NET → YC-CHI trên buy; sale settled by offset
    v_buy_paid := v_sell_total;
    v_buy_remaining := v_net;
    v_sale_paid := v_sell_total;
    v_sale_remaining := 0;
    v_yc_kind := 'CHI';
    v_yc_amount := v_net;
  elsif v_net < 0 then
    v_buy_paid := v_buy_total;
    v_buy_remaining := 0;
    v_sale_paid := v_buy_total;
    v_sale_remaining := -v_net;
    v_yc_kind := 'THU';
    v_yc_amount := -v_net;
  else
    v_buy_paid := v_buy_total;
    v_buy_remaining := 0;
    v_sale_paid := v_sell_total;
    v_sale_remaining := 0;
  end if;

  v_buy_pay_status := pos_private.derive_sale_payment_status(v_buy_paid, v_buy_total, null);
  v_sale_pay_status := pos_private.derive_sale_payment_status(v_sale_paid, v_sell_total, null);

  v_exchange_no := 'DOI-' || lpad(nextval('public.pos_exchange_seq')::text, 6, '0');
  insert into public.pos_exchange_groups (
    exchange_no, status, customer_id,
    buy_total_dong, sell_total_dong, net_dong,
    yc_kind, payment_method, note, idempotency_key, actor_email, completed_at
  ) values (
    v_exchange_no, 'COMPLETED', p_customer_id,
    v_buy_total, v_sell_total, v_net,
    v_yc_kind, v_method, v_note, v_key, v_actor, now()
  ) returning id into v_group_id;

  -- ---- Create buy (COMPLETED, skip_melt) ----
  v_buy_no := 'BUY-' || lpad(nextval('public.pos_buy_seq')::text, 6, '0');
  insert into public.pos_buys (
    buy_no, customer_id, status, workflow_status, payment_method,
    total_dong, paid_dong, remaining_dong, payment_status, due_date,
    note, idempotency_key, actor_email, completed_at, created_at,
    customer_name_snapshot, customer_phone_snapshot, customer_citizen_id_snapshot,
    customer_address_snapshot, customer_bank_account_snapshot, customer_bank_holder_snapshot,
    skip_melt, intended_paid_dong, exchange_group_id,
    receive_account_kind, receive_account_note
  ) values (
    v_buy_no, p_customer_id, 'COMPLETED', 'COMPLETED', v_method,
    v_buy_total, v_buy_paid, v_buy_remaining, v_buy_pay_status, null,
    coalesce(v_note, '') || case when v_note is null then '' else ' | ' end || 'P14 đổi ' || v_exchange_no,
    v_key || ':buy', v_actor, now(), now(),
    v_customer.name, v_customer.phone, v_customer.citizen_id,
    v_customer.address, v_customer.bank_account, v_customer.bank_account_holder,
    true,
    case when v_yc_kind = 'CHI' then v_yc_amount else null end,
    v_group_id,
    nullif(trim(coalesce(p_receive_account_kind, '')), ''),
    nullif(trim(coalesce(p_receive_account_note, '')), '')
  ) returning id into v_buy_id;

  for v_item in
    select * from jsonb_to_recordset(p_buy_items) as x(
      sku_id uuid,
      quantity integer,
      weight_chi numeric,
      unit_price_dong bigint
    )
  loop
    select * into v_sku from public.pos_skus where id = v_item.sku_id;
    v_qty := v_item.quantity;
    v_weight := coalesce(v_item.weight_chi, v_sku.weight_chi);
    v_unit := v_item.unit_price_dong;
    v_line := (v_unit::numeric * v_weight * v_qty)::bigint;
    v_ref := null;
    if v_sku.price_row_id is not null then
      select r.buy into v_ref from public.gold_price_rows r where r.price_row_id = v_sku.price_row_id;
    end if;
    if v_ref is null then v_ref := v_unit; end if;
    v_diff := v_unit - v_ref;
    v_exception := abs(v_diff) > 300000;
    v_name := v_sku.name;
    v_cost_piece := (v_line::numeric / v_qty)::bigint;
    select s.brand_id, b.name into v_brand_id, v_brand_name
    from public.pos_skus s left join public.brands b on b.id = s.brand_id
    where s.id = v_sku.id;

    insert into public.pos_inventory_stock (sku_id, quantity, updated_at)
    values (v_sku.id, 0, now())
    on conflict (sku_id) do nothing;

    insert into public.pos_buy_items (
      buy_id, sku_id, product_name_snapshot, gold_type, gold_age,
      quantity, weight_chi, unit_price_dong, total_price_dong,
      reference_price_dong_per_chi, price_row_id, is_market_gold,
      price_exception, difference_per_chi, brand_id, brand_name,
      weight_before_chi, weight_after_chi, stone_weight_chi, stone_price_dong,
      stone_quantity, stone_unit_price_dong, gold_amount_dong
    ) values (
      v_buy_id, v_sku.id, v_name, null, null,
      v_qty, v_weight, v_unit, v_line,
      v_ref, v_sku.price_row_id, false,
      v_exception, v_diff, v_brand_id, v_brand_name,
      v_weight, v_weight, coalesce(v_sku.stone_weight_chi, 0), 0,
      coalesce(v_sku.stone_quantity, 0), coalesce(v_sku.stone_unit_price_dong, 0), v_line
    );

    perform pos_private.apply_stock_change(
      v_sku.id, v_qty, 'PURCHASE_RECEIVED',
      'Mua đổi ' || v_exchange_no || ' / ' || v_buy_no,
      'CUSTOMER_BUY', v_buy_id, v_actor, v_cost_piece, v_brand_name
    );

    if v_exception then
      insert into public.pos_price_exceptions (
        transaction_type, transaction_id, reference_price_dong_per_chi,
        actual_price_dong_per_chi, difference_per_chi, weight_chi,
        reason, created_by, approved_by, approved_at
      ) values (
        'BUY', v_buy_id, v_ref, v_unit, v_diff, v_weight,
        nullif(trim(coalesce(p_price_exception_reason, '')), ''),
        v_actor, v_actor, now()
      );
    end if;
  end loop;

  perform pos_private.upsert_payable_for_buy(v_buy_id);

  -- ---- Create sale + invoice; stock OUT immediately (D2) ----
  v_sale_no := 'SALE-' || lpad(nextval('public.pos_sale_seq')::text, 6, '0');
  v_invoice_no := 'HD' || lpad(nextval('public.pos_invoice_seq')::text, 6, '0');

  insert into public.pos_sales (
    sale_no, customer_id, status, payment_method,
    total_dong, paid_dong, remaining_dong, payment_status, due_date,
    idempotency_key, actor_email, completed_at, created_at, note,
    transaction_type, operator_staff_id, fulfillment_status,
    exchange_group_id
  ) values (
    v_sale_no, p_customer_id, 'COMPLETED', v_method,
    v_sell_total, v_sale_paid, v_sale_remaining, v_sale_pay_status, null,
    v_key || ':sale', v_actor, now(), now(),
    coalesce(v_note, '') || case when v_note is null then '' else ' | ' end || 'P14 đổi ' || v_exchange_no,
    'SALE', v_operator, 'DELIVERED',
    v_group_id
  ) returning id into v_sale_id;

  insert into public.pos_invoices (
    invoice_no, sale_id, customer_id, status, total_dong, issued_at, actor_email
  ) values (
    v_invoice_no, v_sale_id, p_customer_id, 'ISSUED', v_sell_total, now(), v_actor
  ) returning id into v_invoice_id;

  -- lock stock rows
  perform s.sku_id
  from public.pos_inventory_stock s
  where s.sku_id in (
    select (x.sku_id)::uuid from jsonb_to_recordset(p_sell_items) as x(sku_id uuid, quantity integer, unit_price_dong bigint)
  )
  order by s.sku_id
  for update;

  if v_related_gold is not null then
    perform gs.sku_id
    from public.pos_employee_gold_stock gs
    where gs.account_id = v_related_gold
      and gs.sku_id in (
        select (x.sku_id)::uuid from jsonb_to_recordset(p_sell_items) as x(sku_id uuid, quantity integer, unit_price_dong bigint)
      )
    for update;
  end if;

  for v_item in
    select * from jsonb_to_recordset(p_sell_items) as x(
      sku_id uuid,
      quantity integer,
      unit_price_dong bigint
    )
  loop
    select * into v_sku from public.pos_skus where id = v_item.sku_id;
    v_qty := v_item.quantity;
    v_unit := v_item.unit_price_dong;
    v_line := (v_unit::numeric * v_qty)::bigint;
    v_weight := coalesce(v_sku.weight_chi, 0);
    v_board_unit := coalesce(v_sku.board_unit_chi, v_weight);
    v_labor := coalesce(v_sku.labor_fee_dong, 0);
    v_price_row := coalesce(v_sku.price_row_id, '');
    v_gold_sell := greatest(v_line - (v_labor * v_qty), 0);

    insert into public.pos_sale_items (
      sale_id, sku_id, quantity, unit_price_dong, total_price_dong,
      gold_sell_dong, weight_chi, board_unit_chi, labor_fee_dong, price_row_id,
      product_name_snapshot, sku_snapshot, reference_unit_price_dong,
      price_adjustment_per_chi, qty_available_at_order, qty_delivered, item_status,
      gold_amount_dong, stone_weight_chi, stone_price_dong, stone_price_default_dong,
      labor_adjust_dong, labor_final_dong, stone_quantity, stone_unit_price_dong,
      invoice_show_labor_line
    ) values (
      v_sale_id, v_sku.id, v_qty, v_unit, v_line,
      v_gold_sell, v_weight, v_board_unit, v_labor, v_price_row,
      v_sku.name, v_sku.sku, v_unit,
      0, v_qty, v_qty, 'DELIVERED',
      v_gold_sell, coalesce(v_sku.stone_weight_chi, 0), 0, coalesce(v_sku.stone_price_dong, 0),
      0, v_labor, coalesce(v_sku.stone_quantity, 0), coalesce(v_sku.stone_unit_price_dong, 0),
      coalesce(v_sku.invoice_show_labor_line, false)
    );

    perform pos_private.apply_stock_change(
      v_sku.id, -v_qty, 'SALE',
      'Bán đổi ' || v_exchange_no || ' / ' || v_sale_no,
      'SALE', v_sale_id, v_actor
    );

    if v_related_gold is not null then
      perform pos_private.employee_gold_post(
        v_related_gold, v_sku.id, 'SALE_CUSTODY', 'OUT', v_qty,
        'Bán đổi ' || coalesce(v_invoice_no, v_sale_no),
        v_actor, now(), null,
        'sale', v_sale_id, coalesce(v_invoice_no, v_sale_no),
        'pos_sale_items', null, null
      );
    end if;
  end loop;

  perform pos_private.upsert_receivable_for_sale(v_sale_id);

  -- ---- YC net only ----
  if v_yc_kind is not null and v_yc_amount > 0 then
    if v_yc_kind = 'CHI' then
      select coalesce(jsonb_agg(jsonb_build_object(
        'name', coalesce(bi.product_name_snapshot, 'Hàng mua đổi'),
        'unit', 'chiếc',
        'weight', bi.weight_chi,
        'unitPriceDong', bi.unit_price_dong,
        'amountDong', bi.total_price_dong
      ) order by bi.id), '[]'::jsonb)
      into v_yc_lines
      from public.pos_buy_items bi where bi.buy_id = v_buy_id;

      v_yc := pos_private.employee_cash_request_create(
        'CHI', v_yc_amount, v_method,
        'Chi tiền đổi hàng ' || v_exchange_no || ' (NET)',
        'buy', v_buy_id, v_buy_no,
        p_customer_id, v_customer.name, v_customer.citizen_id,
        v_staff_id, v_staff_name, v_related_gold,
        'P14 YC-CHI NET đổi hàng',
        v_yc_lines, v_actor,
        p_receive_account_kind, p_receive_account_note
      );
    else
      select coalesce(jsonb_agg(jsonb_build_object(
        'name', coalesce(si.product_name_snapshot, 'Hàng bán đổi'),
        'unit', 'chiếc',
        'weight', si.weight_chi,
        'unitPriceDong', si.unit_price_dong,
        'amountDong', si.total_price_dong
      ) order by si.id), '[]'::jsonb)
      into v_yc_lines
      from public.pos_sale_items si where si.sale_id = v_sale_id;

      v_yc := pos_private.employee_cash_request_create(
        'THU', v_yc_amount, v_method,
        'Thu tiền đổi hàng ' || v_exchange_no || ' (NET)',
        'sale', v_sale_id, v_invoice_no,
        p_customer_id, v_customer.name, v_customer.citizen_id,
        v_staff_id, v_staff_name, v_related_gold,
        'P14 YC-THU NET đổi hàng',
        v_yc_lines, v_actor,
        p_receive_account_kind, p_receive_account_note
      );
    end if;
  end if;

  update public.pos_exchange_groups
  set
    buy_id = v_buy_id,
    sale_id = v_sale_id,
    invoice_id = v_invoice_id,
    yc_request_id = case when v_yc is not null then (v_yc->>'id')::uuid else null end,
    yc_code = case when v_yc is not null then v_yc->>'code' else null end
  where id = v_group_id;

  insert into public.pos_audit_log (actor_email, action, entity_type, entity_id, reason, payload)
  values (
    v_actor, 'EXCHANGE_COMPLETE', 'exchange', v_group_id,
    'Hoàn tất đổi hàng ' || v_exchange_no,
    jsonb_build_object(
      'exchange_no', v_exchange_no,
      'buy_id', v_buy_id,
      'buy_no', v_buy_no,
      'sale_id', v_sale_id,
      'sale_no', v_sale_no,
      'invoice_no', v_invoice_no,
      'buy_total_dong', v_buy_total,
      'sell_total_dong', v_sell_total,
      'net_dong', v_net,
      'yc_kind', v_yc_kind,
      'yc_code', case when v_yc is not null then v_yc->>'code' else null end
    )
  );

  return jsonb_build_object(
    'ok', true,
    'alreadyExists', false,
    'exchangeGroupId', v_group_id,
    'exchangeNo', v_exchange_no,
    'buyId', v_buy_id,
    'buyNo', v_buy_no,
    'saleId', v_sale_id,
    'saleNo', v_sale_no,
    'invoiceId', v_invoice_id,
    'invoiceNo', v_invoice_no,
    'buyTotalDong', v_buy_total,
    'sellTotalDong', v_sell_total,
    'netDong', v_net,
    'ycKind', v_yc_kind,
    'ycCode', case when v_yc is not null then v_yc->>'code' else null end,
    'ycRequestId', case when v_yc is not null then v_yc->>'id' else null end
  );
end;
$$;

create or replace function public.pos_complete_exchange(
  p_customer_id uuid,
  p_buy_items jsonb,
  p_sell_items jsonb,
  p_payment_method text default 'CASH',
  p_note text default null,
  p_idempotency_key text default null,
  p_approve_price_exception boolean default false,
  p_price_exception_reason text default null,
  p_receive_account_kind text default null,
  p_receive_account_note text default null,
  p_operator_staff_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
begin
  return pos_private.complete_exchange(
    p_customer_id,
    p_buy_items,
    p_sell_items,
    p_payment_method,
    p_note,
    p_idempotency_key,
    p_approve_price_exception,
    p_price_exception_reason,
    p_receive_account_kind,
    p_receive_account_note,
    p_operator_staff_id
  );
end;
$$;

revoke all on function public.pos_complete_exchange(
  uuid, jsonb, jsonb, text, text, text, boolean, text, text, text, uuid
) from public;
grant execute on function public.pos_complete_exchange(
  uuid, jsonb, jsonb, text, text, text, boolean, text, text, text, uuid
) to authenticated;
grant execute on function public.pos_complete_exchange(
  uuid, jsonb, jsonb, text, text, text, boolean, text, text, text, uuid
) to service_role;

-- ---------------------------------------------------------------------------
-- B5 void_exchange
-- ---------------------------------------------------------------------------
create or replace function pos_private.void_exchange(
  p_exchange_group_id uuid,
  p_reason text,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_actor text;
  v_group public.pos_exchange_groups%rowtype;
  v_reason text;
  v_key text;
  v_buy_res jsonb;
  v_sale_res jsonb;
  v_invoice_id uuid;
begin
  v_actor := pos_private.require_pos_user();
  v_reason := nullif(trim(coalesce(p_reason, '')), '');
  if v_reason is null then
    raise exception 'Nhập lý do hủy đổi hàng' using errcode = '22023';
  end if;
  v_key := coalesce(nullif(trim(coalesce(p_idempotency_key, '')), ''), gen_random_uuid()::text);

  select * into v_group
  from public.pos_exchange_groups
  where id = p_exchange_group_id
  for update;

  if v_group.id is null then
    raise exception 'Không tìm thấy phiếu đổi' using errcode = 'P0002';
  end if;
  if v_group.status = 'VOIDED' then
    return jsonb_build_object(
      'ok', true,
      'alreadyVoided', true,
      'exchangeGroupId', v_group.id,
      'exchangeNo', v_group.exchange_no
    );
  end if;

  -- Reject pending YC net first (status domain: PENDING|CONFIRMED|REJECTED|REVERSED)
  update public.pos_employee_cash_requests
  set status = 'REJECTED',
      updated_at = now(),
      note = coalesce(note, '') || ' | P14 void ' || v_group.exchange_no
  where id = v_group.yc_request_id
    and status = 'PENDING';

  update public.pos_employee_cash_requests
  set status = 'REJECTED',
      updated_at = now()
  where status = 'PENDING'
    and (
      (source_type = 'buy' and source_id = v_group.buy_id)
      or (source_type = 'sale' and source_id = v_group.sale_id)
    );

  if v_group.buy_id is not null then
    v_buy_res := pos_private.void_buy(v_group.buy_id, v_reason, v_key || ':buy');
  end if;

  v_invoice_id := v_group.invoice_id;
  if v_invoice_id is null and v_group.sale_id is not null then
    select i.id into v_invoice_id
    from public.pos_invoices i
    where i.sale_id = v_group.sale_id
    order by i.issued_at desc
    limit 1;
  end if;

  if v_invoice_id is not null then
    v_sale_res := pos_private.void_sale_invoice(v_invoice_id, v_reason, v_key || ':sale');
  end if;

  update public.pos_exchange_groups
  set
    status = 'VOIDED',
    voided_at = now(),
    voided_by = v_actor,
    void_reason = v_reason
  where id = v_group.id;

  insert into public.pos_audit_log (actor_email, action, entity_type, entity_id, reason, payload)
  values (
    v_actor, 'EXCHANGE_VOID', 'exchange', v_group.id,
    'Hủy đổi hàng ' || v_group.exchange_no,
    jsonb_build_object(
      'exchange_no', v_group.exchange_no,
      'buy_id', v_group.buy_id,
      'sale_id', v_group.sale_id,
      'invoice_id', v_invoice_id,
      'reason', v_reason
    )
  );

  return jsonb_build_object(
    'ok', true,
    'alreadyVoided', false,
    'exchangeGroupId', v_group.id,
    'exchangeNo', v_group.exchange_no,
    'buyVoid', v_buy_res,
    'saleVoid', v_sale_res
  );
end;
$$;

create or replace function public.pos_void_exchange(
  p_exchange_group_id uuid,
  p_reason text,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
begin
  return pos_private.void_exchange(p_exchange_group_id, p_reason, p_idempotency_key);
end;
$$;

revoke all on function public.pos_void_exchange(uuid, text, text) from public;
grant execute on function public.pos_void_exchange(uuid, text, text) to authenticated;
grant execute on function public.pos_void_exchange(uuid, text, text) to service_role;
