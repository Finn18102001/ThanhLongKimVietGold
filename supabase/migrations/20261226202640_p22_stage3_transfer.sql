-- P22 Giai đoạn 3 — luân chuyển vàng 2 bước, lệch nhận, ngừng cơ sở.
-- Sổ: docs/pos-big-update/P22-00-MULTI-BRANCH.md MB-8, MB-19, MB-21, MB-24, Q2, Q19, Q20.
-- Không bật multi_branch_ready(). Không tạo giao dịch Cơ sở 2.
-- Bảng mới: GRANT tường minh (§32.1). Không grant anon. Ghi chỉ qua RPC SECURITY DEFINER.
-- Backup: tlkv_backup_20261110._p22p_function_defs.

do $$
declare
  r record;
  v_cnt bigint;
begin
  for r in
    select c.table_name
    from information_schema.columns c
    join information_schema.tables t
      on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.column_name = 'branch_id' and c.table_name <> 'pos_staff'
  loop
    execute format('select count(*) from public.%I where branch_id <> pos_private.main_branch_id()', r.table_name)
      into v_cnt;
    if v_cnt <> 0 then
      raise exception 'P22 stage3 transfer: % có % dòng ngoài Cơ sở chính — dừng', r.table_name, v_cnt;
    end if;
  end loop;
  if pos_private.multi_branch_ready() then
    raise exception 'P22 stage3 transfer: multi_branch_ready() đã bật — dừng';
  end if;
end $$;

create table if not exists tlkv_backup_20261110._p22p_function_defs as
select n.nspname as schema_name, p.proname, pg_get_function_identity_arguments(p.oid) as args,
       pg_get_functiondef(p.oid) as definition
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where (n.nspname, p.proname) in (
  ('pos_private', 'apply_stock_change'),
  ('pos_private', 'next_doc_no')
);
alter table tlkv_backup_20261110._p22p_function_defs enable row level security;

alter table public.pos_inventory_transactions drop constraint if exists pos_inventory_tx_type_check;
alter table public.pos_inventory_transactions
  add constraint pos_inventory_tx_type_check check (type = any (array[
    'PURCHASE_RECEIVED', 'SALE', 'CUSTOMER_RETURN', 'SUPPLIER_RETURN',
    'STOCK_ADJUSTMENT_IN', 'STOCK_ADJUSTMENT_OUT', 'PREORDER_FULFILL',
    'SALE_VOID', 'PURCHASE_VOID', 'GC_OUT', 'GC_RETURN_IN', 'GC_VOID_RELEASE',
    'TRANSFER_OUT', 'TRANSFER_IN', 'TRANSFER_CANCEL', 'TRANSFER_WRITE_OFF'
  ]));

alter table public.pos_inventory_units drop constraint if exists pos_inventory_units_status_chk;
alter table public.pos_inventory_units
  add constraint pos_inventory_units_status_chk check (status = any (array[
    'IN_STOCK', 'SOLD', 'VOIDED_RECEIPT', 'ADJUSTED_OUT', 'IN_TRANSIT', 'DISCREPANCY'
  ]));

create sequence if not exists public.pos_branch_transfer_seq;
create sequence if not exists public.pos_branch_transfer_disc_seq;

create table if not exists public.pos_branch_transfers (
  id uuid primary key default gen_random_uuid(),
  doc_no text not null unique,
  from_branch_id uuid not null references public.pos_branches(id),
  to_branch_id uuid not null references public.pos_branches(id),
  status text not null check (status in ('IN_TRANSIT', 'RECEIVED', 'CANCELLED', 'DISCREPANCY')),
  note text,
  close_branch boolean not null default false,
  created_by text not null,
  created_at timestamptz not null default now(),
  received_by text,
  received_at timestamptz,
  cancelled_by text,
  cancelled_at timestamptz,
  branch_id uuid not null references public.pos_branches(id),
  constraint pos_branch_transfers_diff_chk check (from_branch_id <> to_branch_id)
);

create table if not exists public.pos_branch_transfer_items (
  id uuid primary key default gen_random_uuid(),
  transfer_id uuid not null references public.pos_branch_transfers(id),
  sku_id uuid not null references public.pos_skus(id),
  quantity integer not null check (quantity > 0),
  msp text,
  unit_id uuid references public.pos_inventory_units(id),
  piece_id uuid references public.pos_label_pieces(id),
  scan_status text not null default 'PENDING' check (scan_status in ('PENDING', 'SCANNED', 'MISSING', 'RESOLVED')),
  resolution text check (resolution is null or resolution in ('FOUND', 'RETURN_SENDER', 'WRITE_OFF')),
  resolution_reason text,
  resolved_by text,
  resolved_at timestamptz,
  branch_id uuid not null references public.pos_branches(id)
);

create table if not exists public.pos_branch_transfer_discrepancies (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  transfer_id uuid not null references public.pos_branch_transfers(id),
  item_id uuid not null unique references public.pos_branch_transfer_items(id),
  status text not null default 'OPEN' check (status in ('OPEN', 'RESOLVED')),
  resolution text check (resolution is null or resolution in ('FOUND', 'RETURN_SENDER', 'WRITE_OFF')),
  reason text,
  created_by text not null,
  created_at timestamptz not null default now(),
  resolved_by text,
  resolved_at timestamptz,
  branch_id uuid not null references public.pos_branches(id)
);

create index if not exists pos_branch_transfers_from_idx on public.pos_branch_transfers (from_branch_id, created_at desc);
create index if not exists pos_branch_transfers_to_idx on public.pos_branch_transfers (to_branch_id, status);
create index if not exists pos_branch_transfer_items_transfer_idx on public.pos_branch_transfer_items (transfer_id);
create index if not exists pos_branch_transfer_disc_open_idx on public.pos_branch_transfer_discrepancies (status, created_at desc);

grant select on public.pos_branch_transfers to authenticated;
grant select on public.pos_branch_transfer_items to authenticated;
grant select on public.pos_branch_transfer_discrepancies to authenticated;
grant select, insert, update, delete on public.pos_branch_transfers to service_role;
grant select, insert, update, delete on public.pos_branch_transfer_items to service_role;
grant select, insert, update, delete on public.pos_branch_transfer_discrepancies to service_role;
grant usage, select on sequence public.pos_branch_transfer_seq to service_role;
grant usage, select on sequence public.pos_branch_transfer_disc_seq to service_role;

alter table public.pos_branch_transfers enable row level security;
alter table public.pos_branch_transfer_items enable row level security;
alter table public.pos_branch_transfer_discrepancies enable row level security;

drop policy if exists pos_branch_transfers_select on public.pos_branch_transfers;
create policy pos_branch_transfers_select on public.pos_branch_transfers
  for select to authenticated
  using (public.tlkv_branch_visible(from_branch_id) or public.tlkv_branch_visible(to_branch_id));

drop policy if exists pos_branch_transfer_items_select on public.pos_branch_transfer_items;
create policy pos_branch_transfer_items_select on public.pos_branch_transfer_items
  for select to authenticated
  using (
    exists (
      select 1 from public.pos_branch_transfers t
      where t.id = transfer_id
        and (public.tlkv_branch_visible(t.from_branch_id) or public.tlkv_branch_visible(t.to_branch_id))
    )
  );

drop policy if exists pos_branch_transfer_disc_select on public.pos_branch_transfer_discrepancies;
create policy pos_branch_transfer_disc_select on public.pos_branch_transfer_discrepancies
  for select to authenticated
  using (public.tlkv_can_admin_read() and public.tlkv_has_pos_access());

create or replace function pos_private.apply_stock_change_at(
  p_branch_id uuid,
  p_sku_id uuid,
  p_delta integer,
  p_type text,
  p_reason text,
  p_reference_type text,
  p_reference_id uuid,
  p_actor_email text,
  p_cost_price_dong bigint default null,
  p_brand_name text default null
)
returns void
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_before integer;
  v_after integer;
  v_cost bigint;
  v_brand text;
  v_sku_code text;
  v_sku_name text;
begin
  if p_branch_id is null then
    raise exception 'Thiếu cơ sở ghi tồn' using errcode = '22023';
  end if;
  if p_cost_price_dong is not null and p_cost_price_dong < 0 then
    raise exception 'Giá vốn không được âm' using errcode = '22023';
  end if;
  if p_delta = 0 and p_type <> 'TRANSFER_WRITE_OFF' then
    raise exception 'Số lượng thay đổi không hợp lệ' using errcode = '22023';
  end if;

  select s.quantity into v_before
  from public.pos_inventory_stock s
  where s.sku_id = p_sku_id and s.branch_id = p_branch_id
  for update;

  if v_before is null then
    raise exception 'SKU chưa có sổ tồn kho' using errcode = 'P0001';
  end if;

  v_after := v_before + p_delta;
  if v_after < 0 then
    raise exception 'Không đủ tồn kho' using errcode = 'P0001';
  end if;

  v_cost := p_cost_price_dong;
  v_brand := nullif(trim(coalesce(p_brand_name, '')), '');

  select s.sku, s.name, coalesce(v_brand, b.name)
  into v_sku_code, v_sku_name, v_brand
  from public.pos_skus s
  left join public.brands b on b.id = s.brand_id
  where s.id = p_sku_id;

  insert into public.pos_inventory_transactions (
    sku_id, type, quantity, before_quantity, after_quantity,
    reason, reference_type, reference_id, actor_email, created_at,
    cost_price_dong, brand_name,
    sku_snapshot, product_name_snapshot, brand_name_snapshot, branch_id
  ) values (
    p_sku_id, p_type, p_delta, v_before, v_after,
    p_reason, p_reference_type, p_reference_id, p_actor_email, now(),
    v_cost, v_brand,
    v_sku_code, v_sku_name, v_brand,
    p_branch_id
  );

  update public.pos_inventory_stock
  set
    quantity = v_after,
    updated_at = now(),
    last_cost_dong = case
      when p_delta > 0 and v_cost is not null then v_cost
      else last_cost_dong
    end
  where sku_id = p_sku_id and branch_id = p_branch_id;
end;
$$;

create or replace function pos_private.apply_stock_change(
  p_sku_id uuid,
  p_delta integer,
  p_type text,
  p_reason text,
  p_reference_type text,
  p_reference_id uuid,
  p_actor_email text,
  p_cost_price_dong bigint default null,
  p_brand_name text default null
)
returns void
language plpgsql
security definer
set search_path to ''
as $$
begin
  perform pos_private.apply_stock_change_at(
    (select pos_private.require_current_branch_id()),
    p_sku_id, p_delta, p_type, p_reason, p_reference_type, p_reference_id,
    p_actor_email, p_cost_price_dong, p_brand_name
  );
end;
$$;

create or replace function pos_private.next_doc_no(p_kind text, p_branch_id uuid default null)
returns text
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_branch uuid := coalesce(p_branch_id, pos_private.require_current_branch_id());
  v_main boolean;
  v_prefix text;
  v_n bigint;
  v_seq text;
  v_head text;
  v_pad int;
  v_day text;
begin
  select b.is_main, b.doc_prefix
    into v_main, v_prefix
  from public.pos_branches b
  where b.id = v_branch;
  if not found then
    raise exception 'Không tìm thấy cơ sở' using errcode = 'P0001';
  end if;

  case upper(btrim(coalesce(p_kind, '')))
    when 'BUY' then v_seq := 'public.pos_buy_seq'; v_head := 'BUY-'; v_pad := 6;
    when 'SALE' then v_seq := 'public.pos_sale_seq'; v_head := 'SALE-'; v_pad := 6;
    when 'INVOICE' then v_seq := 'public.pos_invoice_seq'; v_head := 'HD'; v_pad := 6;
    when 'DEPOSIT_INVOICE' then v_seq := 'public.pos_invoice_seq'; v_head := 'DH'; v_pad := 6;
    when 'PREORDER' then v_seq := 'public.pos_preorder_seq'; v_head := 'PRE-'; v_pad := 6;
    when 'EXCHANGE' then v_seq := 'public.pos_exchange_seq'; v_head := 'DOI-'; v_pad := 6;
    when 'RETURN' then v_seq := 'public.pos_return_seq'; v_head := 'TH'; v_pad := 6;
    when 'PURCHASE' then v_seq := 'public.pos_purchase_seq'; v_head := 'PN'; v_pad := 6;
    when 'STOCK_COUNT' then v_seq := 'public.pos_stock_count_seq'; v_head := 'KK'; v_pad := 6;
    when 'PROCESSING' then v_seq := 'public.pos_processing_order_seq'; v_head := 'GC'; v_pad := 6;
    when 'HELD' then v_seq := 'public.pos_held_order_seq'; v_head := 'LD'; v_pad := 6;
    when 'YC_THU' then v_seq := 'public.pos_employee_cash_yc_thu_seq'; v_head := 'YC-THU-'; v_pad := 6;
    when 'YC_CHI' then v_seq := 'public.pos_employee_cash_yc_chi_seq'; v_head := 'YC-CHI-'; v_pad := 6;
    when 'CASH_DISC' then v_seq := 'public.pos_cash_fund_discrepancy_code_seq'; v_head := 'LT-'; v_pad := 6;
    when 'CASH_TRANSFER' then v_seq := 'public.pos_employee_cash_transfer_code_seq'; v_head := 'CTCT-'; v_pad := 6;
    when 'CASH_ACCOUNT' then v_seq := 'public.pos_employee_cash_account_code_seq'; v_head := 'QT-'; v_pad := 6;
    when 'GOLD_ACCOUNT' then v_seq := 'public.pos_employee_gold_account_code_seq'; v_head := 'QV-'; v_pad := 6;
    when 'GOLD_COUNT' then v_seq := 'public.pos_employee_gold_count_code_seq'; v_head := 'KKV-'; v_pad := 6;
    when 'GOLD_TRANSFER' then v_seq := 'public.pos_employee_gold_transfer_code_seq'; v_head := 'CTCV-'; v_pad := 6;
    when 'GOLD_DISC' then v_seq := 'public.pos_gold_fund_discrepancy_code_seq'; v_head := 'LV-'; v_pad := 6;
    when 'GOLD_FUND_TRANSFER' then v_seq := 'public.pos_gold_fund_transfer_code_seq'; v_head := 'CTQV-'; v_pad := 6;
    when 'DEPOSIT_SLIP' then v_seq := 'public.pos_deposit_slip_seq'; v_head := 'PDC-'; v_pad := 6;
    when 'MELT' then v_seq := 'public.pos_buy_doc_seq'; v_head := 'PCN'; v_pad := 3;
    when 'DEPOSIT_AGREEMENT' then v_seq := 'public.pos_deposit_agreement_seq'; v_head := 'TTĐC/'; v_pad := 4;
    when 'DELIVERY' then v_seq := 'public.pos_delivery_receipt_seq'; v_head := 'BBGN/'; v_pad := 4;
    when 'BRANCH_TRANSFER' then v_seq := 'public.pos_branch_transfer_seq'; v_head := 'LC'; v_pad := 6;
    when 'BRANCH_XFER_DISC' then v_seq := 'public.pos_branch_transfer_disc_seq'; v_head := 'LL'; v_pad := 6;
    else
      raise exception 'Loại số chứng từ không hợp lệ' using errcode = '22023';
  end case;

  if v_main then
    execute format('select nextval(%L)', v_seq) into v_n;
  else
    if v_prefix is null or btrim(v_prefix) = '' then
      raise exception 'Cơ sở phụ chưa có tiền tố chứng từ' using errcode = 'P0001';
    end if;
    insert into public.pos_branch_doc_counters (branch_id, kind, last_value)
    values (v_branch, upper(btrim(p_kind)), 1)
    on conflict (branch_id, kind)
    do update set last_value = public.pos_branch_doc_counters.last_value + 1
    returning last_value into v_n;
  end if;

  if upper(btrim(p_kind)) = 'MELT' then
    v_day := to_char((now() at time zone 'Asia/Ho_Chi_Minh'), 'YYYYMMDD');
    if v_main then
      return 'PCN' || v_day || '-' || lpad(v_n::text, 3, '0');
    end if;
    return v_prefix || 'PCN' || v_day || '-' || lpad(v_n::text, 3, '0');
  end if;

  if upper(btrim(p_kind)) in ('DEPOSIT_AGREEMENT', 'DELIVERY') then
    v_day := to_char(timezone('Asia/Ho_Chi_Minh', now()), 'YYYY');
    if v_main then
      return v_head || v_day || '-' || lpad(v_n::text, v_pad, '0');
    end if;
    return v_prefix || v_head || v_day || '-' || lpad(v_n::text, v_pad, '0');
  end if;

  if v_main then
    return v_head || lpad(v_n::text, v_pad, '0');
  end if;
  return v_prefix || v_head || lpad(v_n::text, v_pad, '0');
end;
$$;

create or replace function pos_private.require_transfer_actor()
returns text
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_email text := pos_private.require_pos_user();
  v_role text := coalesce(public.tlkv_staff_role(), '');
begin
  if v_role not in ('ADMIN', 'BRANCH_MANAGER') then
    raise exception 'Chỉ quản trị hoặc quản lý cơ sở được luân chuyển vàng' using errcode = '42501';
  end if;
  return v_email;
end;
$$;

create or replace function pos_private.assert_transfer_pair(p_from uuid, p_to uuid)
returns void
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_from public.pos_branches%rowtype;
  v_to public.pos_branches%rowtype;
begin
  select * into v_from from public.pos_branches where id = p_from;
  select * into v_to from public.pos_branches where id = p_to;
  if v_from.id is null or v_to.id is null then
    raise exception 'Không tìm thấy cơ sở' using errcode = 'P0002';
  end if;
  if not v_from.is_active or not v_to.is_active then
    raise exception 'Cơ sở đã ngừng hoạt động' using errcode = 'P0001';
  end if;
  if not (v_from.is_main or v_to.is_main) then
    raise exception 'Chỉ luân chuyển giữa cơ sở phụ và Cơ sở chính' using errcode = 'P0001';
  end if;
end;
$$;

create or replace function pos_private.ensure_stock_row(p_branch_id uuid, p_sku_id uuid)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
begin
  insert into public.pos_inventory_stock (sku_id, branch_id, quantity)
  values (p_sku_id, p_branch_id, 0)
  on conflict (branch_id, sku_id) do nothing;
end;
$$;

create or replace function pos_private.transfer_json(p_id uuid)
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $$
  select jsonb_build_object(
    'id', t.id,
    'doc_no', t.doc_no,
    'status', t.status,
    'note', t.note,
    'close_branch', t.close_branch,
    'from_branch_id', t.from_branch_id,
    'to_branch_id', t.to_branch_id,
    'from_branch_name', fb.name,
    'to_branch_name', tb.name,
    'created_by', t.created_by,
    'created_at', t.created_at,
    'received_by', t.received_by,
    'received_at', t.received_at,
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', i.id,
        'sku_id', i.sku_id,
        'sku', s.sku,
        'name', s.name,
        'quantity', i.quantity,
        'msp', i.msp,
        'scan_status', i.scan_status,
        'resolution', i.resolution,
        'resolution_reason', i.resolution_reason
      ) order by s.sku, i.msp)
      from public.pos_branch_transfer_items i
      join public.pos_skus s on s.id = i.sku_id
      where i.transfer_id = t.id
    ), '[]'::jsonb)
  )
  from public.pos_branch_transfers t
  join public.pos_branches fb on fb.id = t.from_branch_id
  join public.pos_branches tb on tb.id = t.to_branch_id
  where t.id = p_id;
$$;

create or replace function pos_private.create_branch_transfer(
  p_to_branch_id uuid,
  p_items jsonb,
  p_note text default null,
  p_from_branch_id uuid default null,
  p_close_branch boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_actor text;
  v_from uuid;
  v_to uuid := p_to_branch_id;
  v_id uuid;
  v_doc text;
  v_item jsonb;
  v_sku uuid;
  v_qty integer;
  v_msp text;
  v_piece public.pos_label_pieces%rowtype;
  v_unit public.pos_inventory_units%rowtype;
  v_need integer;
begin
  v_actor := pos_private.require_transfer_actor();
  v_from := coalesce(p_from_branch_id, pos_private.require_current_branch_id());
  if p_from_branch_id is not null and p_from_branch_id is distinct from pos_private.require_current_branch_id()
     and not p_close_branch then
    raise exception 'Chỉ xuất luân chuyển từ cơ sở đang làm việc' using errcode = '42501';
  end if;
  if coalesce(public.tlkv_staff_role(), '') = 'BRANCH_MANAGER'
     and v_from is distinct from pos_private.require_current_branch_id() then
    raise exception 'Quản lý cơ sở chỉ xuất từ cơ sở mình' using errcode = '42501';
  end if;
  perform pos_private.assert_transfer_pair(v_from, v_to);
  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Phiếu luân chuyển cần ít nhất một dòng' using errcode = 'P0001';
  end if;

  v_doc := pos_private.next_doc_no('BRANCH_TRANSFER', v_from);
  insert into public.pos_branch_transfers (
    doc_no, from_branch_id, to_branch_id, status, note, close_branch, created_by, branch_id
  ) values (
    v_doc, v_from, v_to, 'IN_TRANSIT', nullif(btrim(coalesce(p_note, '')), ''), coalesce(p_close_branch, false), v_actor, v_from
  ) returning id into v_id;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_sku := nullif(v_item->>'sku_id', '')::uuid;
    v_qty := coalesce((v_item->>'quantity')::integer, 0);
    v_msp := nullif(btrim(coalesce(v_item->>'msp', '')), '');
    if v_sku is null or v_qty <= 0 then
      raise exception 'Dòng luân chuyển không hợp lệ' using errcode = '22023';
    end if;

    if v_msp is not null then
      if v_qty <> 1 then
        raise exception 'Mỗi MSP chỉ luân chuyển 1 món' using errcode = 'P0001';
      end if;
      select * into v_piece from public.pos_label_pieces where msp = v_msp for update;
      if not found or v_piece.sku_id is distinct from v_sku then
        raise exception 'Không tìm thấy MSP % tại cơ sở gửi', v_msp using errcode = 'P0001';
      end if;
      if v_piece.branch_id is distinct from v_from then
        raise exception 'MSP % không thuộc cơ sở gửi', v_msp using errcode = 'P0001';
      end if;
      if v_piece.unit_id is null then
        raise exception 'MSP % chưa gắn món tồn' , v_msp using errcode = 'P0001';
      end if;
      select * into v_unit from public.pos_inventory_units where id = v_piece.unit_id for update;
      if not found or v_unit.status <> 'IN_STOCK' or v_unit.branch_id is distinct from v_from then
        raise exception 'MSP % không còn trong kho cơ sở gửi', v_msp using errcode = 'P0001';
      end if;
      update public.pos_inventory_units
      set status = 'IN_TRANSIT', updated_at = now()
      where id = v_unit.id;
    else
      select count(*) into v_need
      from public.pos_inventory_units u
      where u.sku_id = v_sku and u.branch_id = v_from and u.status = 'IN_STOCK';
      if v_need > 0 then
        raise exception 'Mã có MSP phải chọn từng món' using errcode = 'P0001';
      end if;
    end if;

    insert into public.pos_branch_transfer_items (
      transfer_id, sku_id, quantity, msp, unit_id, piece_id, scan_status, branch_id
    ) values (
      v_id, v_sku, v_qty, v_msp,
      case when v_msp is null then null else v_piece.unit_id end,
      case when v_msp is null then null else v_piece.id end,
      'PENDING', v_from
    );

    perform pos_private.apply_stock_change_at(
      v_from, v_sku, -v_qty, 'TRANSFER_OUT',
      'Xuất luân chuyển ' || v_doc, 'branch_transfer', v_id, v_actor, null, null
    );
  end loop;

  insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
  values (v_actor, 'BRANCH_TRANSFER_SEND', 'branch_transfer', v_id, 'Xuất luân chuyển',
    jsonb_build_object('doc_no', v_doc, 'from_branch_id', v_from, 'to_branch_id', v_to));

  return pos_private.transfer_json(v_id);
end;
$$;

create or replace function pos_private.cancel_branch_transfer(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_actor text;
  v_row public.pos_branch_transfers%rowtype;
  v_item public.pos_branch_transfer_items%rowtype;
begin
  v_actor := pos_private.require_transfer_actor();
  select * into v_row from public.pos_branch_transfers where id = p_id for update;
  if not found then raise exception 'Không tìm thấy phiếu luân chuyển' using errcode = 'P0002'; end if;
  if v_row.status <> 'IN_TRANSIT' then
    raise exception 'Chỉ hủy phiếu đang vận chuyển' using errcode = 'P0001';
  end if;
  if v_row.close_branch then
    raise exception 'Không hủy phiếu đóng cơ sở' using errcode = 'P0001';
  end if;
  if v_row.from_branch_id is distinct from pos_private.require_current_branch_id()
     and coalesce(public.tlkv_staff_role(), '') <> 'ADMIN' then
    raise exception 'Chỉ cơ sở gửi được hủy phiếu' using errcode = '42501';
  end if;
  if coalesce(public.tlkv_staff_role(), '') = 'ADMIN'
     and pos_private.require_current_branch_id() is distinct from v_row.from_branch_id
     and pos_private.require_current_branch_id() is distinct from pos_private.main_branch_id() then
    raise exception 'Hủy phiếu tại cơ sở gửi' using errcode = 'P0001';
  end if;
  if coalesce(public.tlkv_staff_role(), '') = 'BRANCH_MANAGER'
     and v_row.from_branch_id is distinct from pos_private.require_current_branch_id() then
    raise exception 'Chỉ cơ sở gửi được hủy phiếu' using errcode = '42501';
  end if;

  for v_item in
    select * from public.pos_branch_transfer_items where transfer_id = p_id for update
  loop
    perform pos_private.apply_stock_change_at(
      v_row.from_branch_id, v_item.sku_id, v_item.quantity, 'TRANSFER_CANCEL',
      'Hủy luân chuyển ' || v_row.doc_no, 'branch_transfer', v_row.id, v_actor, null, null
    );
    if v_item.unit_id is not null then
      update public.pos_inventory_units
      set status = 'IN_STOCK', branch_id = v_row.from_branch_id, updated_at = now()
      where id = v_item.unit_id;
    end if;
  end loop;

  update public.pos_branch_transfers
  set status = 'CANCELLED', cancelled_by = v_actor, cancelled_at = now()
  where id = p_id;

  insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
  values (v_actor, 'BRANCH_TRANSFER_CANCEL', 'branch_transfer', p_id, 'Hủy luân chuyển',
    jsonb_build_object('doc_no', v_row.doc_no));
  return pos_private.transfer_json(p_id);
end;
$$;

create or replace function pos_private.scan_branch_transfer(p_id uuid, p_msp text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_actor text;
  v_row public.pos_branch_transfers%rowtype;
  v_item public.pos_branch_transfer_items%rowtype;
  v_msp text := btrim(coalesce(p_msp, ''));
begin
  v_actor := pos_private.require_transfer_actor();
  select * into v_row from public.pos_branch_transfers where id = p_id for update;
  if not found then raise exception 'Không tìm thấy phiếu luân chuyển' using errcode = 'P0002'; end if;
  if v_row.status <> 'IN_TRANSIT' then
    raise exception 'Phiếu không còn chờ nhận' using errcode = 'P0001';
  end if;
  if v_row.to_branch_id is distinct from pos_private.require_current_branch_id() then
    raise exception 'Nhận hàng tại cơ sở nhận' using errcode = 'P0001';
  end if;
  if v_msp = '' then
    raise exception 'Nhập MSP' using errcode = '22023';
  end if;
  select * into v_item
  from public.pos_branch_transfer_items
  where transfer_id = p_id and msp = v_msp
  for update;
  if not found then
    raise exception 'MSP không thuộc phiếu này' using errcode = 'P0001';
  end if;
  if v_item.scan_status = 'SCANNED' then
    raise exception 'MSP đã quét' using errcode = 'P0001';
  end if;
  update public.pos_branch_transfer_items set scan_status = 'SCANNED' where id = v_item.id;
  return pos_private.transfer_json(p_id);
end;
$$;

create or replace function pos_private.receive_qty_branch_transfer(p_item_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_item public.pos_branch_transfer_items%rowtype;
  v_row public.pos_branch_transfers%rowtype;
begin
  perform pos_private.require_transfer_actor();
  select * into v_item from public.pos_branch_transfer_items where id = p_item_id for update;
  if not found then raise exception 'Không tìm thấy dòng luân chuyển' using errcode = 'P0002'; end if;
  select * into v_row from public.pos_branch_transfers where id = v_item.transfer_id for update;
  if v_row.status <> 'IN_TRANSIT' then
    raise exception 'Phiếu không còn chờ nhận' using errcode = 'P0001';
  end if;
  if v_row.to_branch_id is distinct from pos_private.require_current_branch_id() then
    raise exception 'Nhận hàng tại cơ sở nhận' using errcode = 'P0001';
  end if;
  if v_item.msp is not null then
    raise exception 'Dòng MSP phải quét mã' using errcode = 'P0001';
  end if;
  update public.pos_branch_transfer_items set scan_status = 'SCANNED' where id = v_item.id;
  return pos_private.transfer_json(v_row.id);
end;
$$;

create or replace function pos_private.confirm_branch_transfer(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_actor text;
  v_row public.pos_branch_transfers%rowtype;
  v_item public.pos_branch_transfer_items%rowtype;
  v_missing integer := 0;
  v_code text;
begin
  v_actor := pos_private.require_transfer_actor();
  select * into v_row from public.pos_branch_transfers where id = p_id for update;
  if not found then raise exception 'Không tìm thấy phiếu luân chuyển' using errcode = 'P0002'; end if;
  if v_row.status <> 'IN_TRANSIT' then
    raise exception 'Phiếu không còn chờ nhận' using errcode = 'P0001';
  end if;
  if v_row.to_branch_id is distinct from pos_private.require_current_branch_id() then
    raise exception 'Nhận hàng tại cơ sở nhận' using errcode = 'P0001';
  end if;

  for v_item in
    select * from public.pos_branch_transfer_items where transfer_id = p_id for update
  loop
    if v_item.scan_status = 'SCANNED' then
      perform pos_private.ensure_stock_row(v_row.to_branch_id, v_item.sku_id);
      perform pos_private.apply_stock_change_at(
        v_row.to_branch_id, v_item.sku_id, v_item.quantity, 'TRANSFER_IN',
        'Nhận luân chuyển ' || v_row.doc_no, 'branch_transfer', v_row.id, v_actor, null, null
      );
      if v_item.unit_id is not null then
        update public.pos_inventory_units
        set status = 'IN_STOCK', branch_id = v_row.to_branch_id, updated_at = now()
        where id = v_item.unit_id;
        update public.pos_label_pieces
        set branch_id = v_row.to_branch_id
        where id = v_item.piece_id;
      end if;
    else
      v_missing := v_missing + 1;
      update public.pos_branch_transfer_items set scan_status = 'MISSING' where id = v_item.id;
      if v_item.unit_id is not null then
        update public.pos_inventory_units set status = 'DISCREPANCY', updated_at = now() where id = v_item.unit_id;
      end if;
      v_code := pos_private.next_doc_no('BRANCH_XFER_DISC', v_row.to_branch_id);
      insert into public.pos_branch_transfer_discrepancies (
        code, transfer_id, item_id, status, created_by, branch_id
      ) values (
        v_code, v_row.id, v_item.id, 'OPEN', v_actor, v_row.to_branch_id
      );
    end if;
  end loop;

  update public.pos_branch_transfers
  set status = case when v_missing > 0 then 'DISCREPANCY' else 'RECEIVED' end,
      received_by = v_actor,
      received_at = now()
  where id = p_id;

  insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
  values (v_actor, 'BRANCH_TRANSFER_RECEIVE', 'branch_transfer', p_id, 'Nhận luân chuyển',
    jsonb_build_object('doc_no', v_row.doc_no, 'missing', v_missing));
  return pos_private.transfer_json(p_id);
end;
$$;

create or replace function pos_private.resolve_branch_transfer_discrepancy(
  p_id uuid,
  p_resolution text,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_actor text;
  v_disc public.pos_branch_transfer_discrepancies%rowtype;
  v_item public.pos_branch_transfer_items%rowtype;
  v_row public.pos_branch_transfers%rowtype;
  v_resolution text := upper(btrim(coalesce(p_resolution, '')));
  v_reason text := nullif(btrim(coalesce(p_reason, '')), '');
  v_open integer;
begin
  v_actor := pos_private.require_admin();
  select * into v_disc from public.pos_branch_transfer_discrepancies where id = p_id for update;
  if not found then raise exception 'Không tìm thấy phiếu lệch' using errcode = 'P0002'; end if;
  if v_disc.status <> 'OPEN' then
    raise exception 'Phiếu lệch đã giải quyết' using errcode = 'P0001';
  end if;
  if v_resolution not in ('FOUND', 'RETURN_SENDER', 'WRITE_OFF') then
    raise exception 'Cách giải quyết không hợp lệ' using errcode = '22023';
  end if;
  if v_resolution in ('RETURN_SENDER', 'WRITE_OFF') and v_reason is null then
    raise exception 'Bắt buộc nhập lý do' using errcode = 'P0001';
  end if;

  select * into v_item from public.pos_branch_transfer_items where id = v_disc.item_id for update;
  select * into v_row from public.pos_branch_transfers where id = v_disc.transfer_id for update;

  if v_resolution = 'FOUND' then
    perform pos_private.ensure_stock_row(v_row.to_branch_id, v_item.sku_id);
    perform pos_private.apply_stock_change_at(
      v_row.to_branch_id, v_item.sku_id, v_item.quantity, 'TRANSFER_IN',
      'Đã tìm thấy ' || v_disc.code, 'branch_transfer_discrepancy', v_disc.id, v_actor, null, null
    );
    if v_item.unit_id is not null then
      update public.pos_inventory_units
      set status = 'IN_STOCK', branch_id = v_row.to_branch_id, updated_at = now()
      where id = v_item.unit_id;
      update public.pos_label_pieces set branch_id = v_row.to_branch_id where id = v_item.piece_id;
    end if;
  elsif v_resolution = 'RETURN_SENDER' then
    perform pos_private.apply_stock_change_at(
      v_row.from_branch_id, v_item.sku_id, v_item.quantity, 'TRANSFER_IN',
      'Hoàn cơ sở gửi ' || v_disc.code || ': ' || v_reason, 'branch_transfer_discrepancy', v_disc.id, v_actor, null, null
    );
    if v_item.unit_id is not null then
      update public.pos_inventory_units
      set status = 'IN_STOCK', branch_id = v_row.from_branch_id, updated_at = now()
      where id = v_item.unit_id;
      update public.pos_label_pieces set branch_id = v_row.from_branch_id where id = v_item.piece_id;
    end if;
  else
    perform pos_private.apply_stock_change_at(
      v_row.from_branch_id, v_item.sku_id, 0, 'TRANSFER_WRITE_OFF',
      'Xuất hủy ' || v_disc.code || ': ' || v_reason, 'branch_transfer_discrepancy', v_disc.id, v_actor, null, null
    );
    if v_item.unit_id is not null then
      update public.pos_inventory_units
      set status = 'ADJUSTED_OUT', updated_at = now()
      where id = v_item.unit_id;
    end if;
  end if;

  update public.pos_branch_transfer_items
  set scan_status = 'RESOLVED', resolution = v_resolution, resolution_reason = v_reason,
      resolved_by = v_actor, resolved_at = now()
  where id = v_item.id;

  update public.pos_branch_transfer_discrepancies
  set status = 'RESOLVED', resolution = v_resolution, reason = v_reason,
      resolved_by = v_actor, resolved_at = now()
  where id = v_disc.id;

  select count(*) into v_open
  from public.pos_branch_transfer_discrepancies
  where transfer_id = v_row.id and status = 'OPEN';
  if v_open = 0 then
    update public.pos_branch_transfers set status = 'RECEIVED' where id = v_row.id;
  end if;

  insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
  values (v_actor, 'BRANCH_TRANSFER_RESOLVE', 'branch_transfer_discrepancy', v_disc.id, 'Giải quyết lệch luân chuyển',
    jsonb_build_object('code', v_disc.code, 'resolution', v_resolution, 'reason', v_reason));

  return jsonb_build_object('ok', true, 'id', v_disc.id, 'status', 'RESOLVED');
end;
$$;

create or replace function pos_private.move_branch_cash_on_close(p_branch_id uuid, p_actor text)
returns void
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_src public.pos_cash_accounts%rowtype;
  v_dst public.pos_cash_accounts%rowtype;
  v_main uuid := pos_private.main_branch_id();
  v_amt bigint;
  v_group uuid;
begin
  for v_src in
    select * from public.pos_cash_accounts
    where branch_id = p_branch_id and balance_dong > 0
    for update
  loop
    select * into v_dst
    from public.pos_cash_accounts
    where branch_id = v_main and account_type = v_src.account_type and code in ('CASH-001', 'BANK-001')
    for update;
    if not found then
      raise exception 'Cơ sở chính chưa có quỹ % để nhận số dư', v_src.account_type using errcode = 'P0001';
    end if;
    v_amt := v_src.balance_dong;
    v_group := gen_random_uuid();
    insert into public.pos_cash_ledger (
      account_id, txn_type, direction, amount_dong, balance_before_dong, balance_after_dong,
      content, reference_type, reference_id, actor_email, occurred_at, branch_id, transfer_group_id
    ) values (
      v_src.id, 'TRANSFER', 'OUT', v_amt, v_src.balance_dong, v_src.balance_dong - v_amt,
      'Ngừng cơ sở chuyển quỹ về Cơ sở chính', 'branch_close', p_branch_id, p_actor, now(), p_branch_id, v_group
    );
    update public.pos_cash_accounts set balance_dong = balance_dong - v_amt, updated_at = now() where id = v_src.id;
    insert into public.pos_cash_ledger (
      account_id, txn_type, direction, amount_dong, balance_before_dong, balance_after_dong,
      content, reference_type, reference_id, actor_email, occurred_at, branch_id, transfer_group_id
    ) values (
      v_dst.id, 'TRANSFER', 'IN', v_amt, v_dst.balance_dong, v_dst.balance_dong + v_amt,
      'Nhận quỹ từ cơ sở ngừng', 'branch_close', p_branch_id, p_actor, now(), v_main, v_group
    );
    update public.pos_cash_accounts set balance_dong = balance_dong + v_amt, updated_at = now() where id = v_dst.id;
  end loop;
end;
$$;

create or replace function pos_private.close_branch(p_branch_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_actor text;
  v_branch public.pos_branches%rowtype;
  v_main uuid := pos_private.main_branch_id();
  v_items jsonb;
  v_transfer jsonb;
  v_gold record;
  v_cash record;
begin
  v_actor := pos_private.require_admin();
  select * into v_branch from public.pos_branches where id = p_branch_id for update;
  if not found then raise exception 'Không tìm thấy cơ sở' using errcode = 'P0002'; end if;
  if v_branch.is_main then
    raise exception 'Không ngừng Cơ sở chính' using errcode = 'P0001';
  end if;
  if not v_branch.is_active then
    raise exception 'Cơ sở đã ngừng hoạt động' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.pos_work_shifts s
    where s.branch_id = p_branch_id and s.status = 'active'
  ) then
    raise exception 'Còn ca đang mở tại cơ sở' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.pos_branch_transfers t
    where t.status in ('IN_TRANSIT', 'DISCREPANCY')
      and (t.from_branch_id = p_branch_id or t.to_branch_id = p_branch_id)
  ) then
    raise exception 'Còn phiếu luân chuyển đang đi hoặc lệch chưa xử lý' using errcode = 'P0001';
  end if;

  -- Quỹ vàng NV còn tồn: hoàn về kho cơ sở trước khi xuất toàn bộ về Cơ sở chính.
  for v_gold in
    select gs.account_id, gs.sku_id, gs.quantity
    from public.pos_employee_gold_stock gs
    where gs.branch_id = p_branch_id and gs.quantity > 0
    for update
  loop
    perform pos_private.ensure_stock_row(p_branch_id, v_gold.sku_id);
    perform pos_private.apply_stock_change_at(
      p_branch_id, v_gold.sku_id, v_gold.quantity, 'TRANSFER_IN',
      'Hoàn quỹ vàng NV khi ngừng cơ sở', 'branch_close', p_branch_id, v_actor, null, null
    );
    insert into public.pos_employee_gold_ledger (
      account_id, sku_id, txn_type, direction, quantity, qty_before, qty_after,
      content, actor_email, occurred_at, branch_id
    ) values (
      v_gold.account_id, v_gold.sku_id, 'TRANSFER', 'OUT', v_gold.quantity, v_gold.quantity, 0,
      'Ngừng cơ sở hoàn vàng về kho', v_actor, now(), p_branch_id
    );
    update public.pos_employee_gold_stock
    set quantity = 0, updated_at = now()
    where account_id = v_gold.account_id and sku_id = v_gold.sku_id;
  end loop;

  for v_cash in
    select * from public.pos_employee_cash_accounts
    where branch_id = p_branch_id and (cash_balance_dong > 0 or bank_balance_dong > 0)
    for update
  loop
    raise exception 'Còn số dư quỹ tiền NV tại cơ sở, quyết toán trước khi ngừng' using errcode = 'P0001';
  end loop;

  perform pos_private.move_branch_cash_on_close(p_branch_id, v_actor);

  select coalesce(jsonb_agg(jsonb_build_object('sku_id', s.sku_id, 'quantity', s.quantity)), '[]'::jsonb)
    into v_items
  from public.pos_inventory_stock s
  where s.branch_id = p_branch_id and s.quantity > 0;

  if jsonb_array_length(v_items) > 0 then
    -- Piece-tracked SKUs must be expanded to MSP lines.
    if exists (
      select 1
      from public.pos_inventory_stock s
      join public.pos_inventory_units u on u.sku_id = s.sku_id and u.branch_id = s.branch_id and u.status = 'IN_STOCK'
      where s.branch_id = p_branch_id and s.quantity > 0
    ) then
      select coalesce(jsonb_agg(line), '[]'::jsonb) into v_items
      from (
        select jsonb_build_object('sku_id', s.sku_id, 'quantity', s.quantity) as line
        from public.pos_inventory_stock s
        where s.branch_id = p_branch_id and s.quantity > 0
          and not exists (
            select 1 from public.pos_inventory_units u
            where u.sku_id = s.sku_id and u.branch_id = p_branch_id and u.status = 'IN_STOCK'
          )
        union all
        select jsonb_build_object('sku_id', p.sku_id, 'quantity', 1, 'msp', p.msp)
        from public.pos_label_pieces p
        join public.pos_inventory_units u on u.id = p.unit_id
        where p.branch_id = p_branch_id and u.status = 'IN_STOCK'
      ) x;
    end if;
    v_transfer := pos_private.create_branch_transfer(v_main, v_items, 'Đóng cơ sở', p_branch_id, true);
  end if;

  update public.pos_staff
  set branch_id = v_main, working_branch_id = null, updated_at = now()
  where branch_id = p_branch_id;

  update public.pos_branches
  set is_active = false, updated_at = now()
  where id = p_branch_id;

  insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
  values (v_actor, 'BRANCH_CLOSE', 'branch', p_branch_id, 'Ngừng cơ sở',
    jsonb_build_object('transfer', v_transfer));

  return jsonb_build_object('ok', true, 'branch_id', p_branch_id, 'transfer', v_transfer);
end;
$$;

create or replace function public.pos_list_branch_transfers(p_limit integer default 50, p_offset integer default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 50), 200));
  v_offset integer := greatest(0, coalesce(p_offset, 0));
  v_current uuid;
begin
  perform pos_private.require_pos_user();
  v_current := pos_private.require_current_branch_id();
  return jsonb_build_object(
    'items', coalesce((
      select jsonb_agg(pos_private.transfer_json(x.id) order by x.created_at desc)
      from (
        select t.id, t.created_at
        from public.pos_branch_transfers t
        where public.tlkv_branch_visible(t.from_branch_id) or public.tlkv_branch_visible(t.to_branch_id)
        order by t.created_at desc
        limit v_limit offset v_offset
      ) x
    ), '[]'::jsonb),
    'current_branch_id', v_current
  );
end;
$$;

create or replace function public.pos_create_branch_transfer(p_to_branch_id uuid, p_items jsonb, p_note text default null)
returns jsonb
language sql
security definer
set search_path to 'public'
as $$
  select pos_private.create_branch_transfer(p_to_branch_id, p_items, p_note, null, false);
$$;

create or replace function public.pos_cancel_branch_transfer(p_id uuid)
returns jsonb
language sql
security definer
set search_path to 'public'
as $$ select pos_private.cancel_branch_transfer(p_id); $$;

create or replace function public.pos_scan_branch_transfer(p_id uuid, p_msp text)
returns jsonb
language sql
security definer
set search_path to 'public'
as $$ select pos_private.scan_branch_transfer(p_id, p_msp); $$;

create or replace function public.pos_receive_qty_branch_transfer(p_item_id uuid)
returns jsonb
language sql
security definer
set search_path to 'public'
as $$ select pos_private.receive_qty_branch_transfer(p_item_id); $$;

create or replace function public.pos_confirm_branch_transfer(p_id uuid)
returns jsonb
language sql
security definer
set search_path to 'public'
as $$ select pos_private.confirm_branch_transfer(p_id); $$;

create or replace function public.pos_list_branch_transfer_discrepancies(
  p_from date default null,
  p_to date default null,
  p_limit integer default 20,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 20), 100));
  v_offset integer := greatest(0, coalesce(p_offset, 0));
begin
  perform pos_private.require_admin_reader();
  if coalesce(public.tlkv_staff_role(), '') = 'BRANCH_MANAGER' then
    raise exception 'Không đủ quyền thực hiện.' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'open_count', (select count(*) from public.pos_branch_transfer_discrepancies where status = 'OPEN'),
    'items', coalesce((
      select jsonb_agg(jsonb_build_object(
        'id', d.id,
        'code', d.code,
        'status', d.status,
        'resolution', d.resolution,
        'reason', d.reason,
        'created_at', d.created_at,
        'doc_no', t.doc_no,
        'msp', i.msp,
        'sku_id', i.sku_id,
        'quantity', i.quantity,
        'from_branch_name', fb.name,
        'to_branch_name', tb.name
      ) order by d.created_at desc)
      from (
        select *
        from public.pos_branch_transfer_discrepancies d
        where (p_from is null or (d.created_at at time zone 'Asia/Ho_Chi_Minh')::date >= p_from)
          and (p_to is null or (d.created_at at time zone 'Asia/Ho_Chi_Minh')::date <= p_to)
        order by d.created_at desc
        limit v_limit offset v_offset
      ) d
      join public.pos_branch_transfers t on t.id = d.transfer_id
      join public.pos_branch_transfer_items i on i.id = d.item_id
      join public.pos_branches fb on fb.id = t.from_branch_id
      join public.pos_branches tb on tb.id = t.to_branch_id
    ), '[]'::jsonb)
  );
end;
$$;

create or replace function public.pos_resolve_branch_transfer_discrepancy(p_id uuid, p_resolution text, p_reason text default null)
returns jsonb
language sql
security definer
set search_path to 'public'
as $$ select pos_private.resolve_branch_transfer_discrepancy(p_id, p_resolution, p_reason); $$;

create or replace function public.pos_close_branch(p_branch_id uuid)
returns jsonb
language sql
security definer
set search_path to 'public'
as $$ select pos_private.close_branch(p_branch_id); $$;

create or replace function public.pos_branch_transfer_open_discrepancy_count()
returns integer
language sql
stable
security definer
set search_path to 'public'
as $$
  select case
    when public.tlkv_is_admin() or coalesce(public.tlkv_staff_role(), '') = 'ADMIN_VIEWER'
      then (select count(*)::integer from public.pos_branch_transfer_discrepancies where status = 'OPEN')
    else 0
  end;
$$;

grant execute on function public.pos_list_branch_transfers(integer, integer) to authenticated;
grant execute on function public.pos_create_branch_transfer(uuid, jsonb, text) to authenticated;
grant execute on function public.pos_cancel_branch_transfer(uuid) to authenticated;
grant execute on function public.pos_scan_branch_transfer(uuid, text) to authenticated;
grant execute on function public.pos_receive_qty_branch_transfer(uuid) to authenticated;
grant execute on function public.pos_confirm_branch_transfer(uuid) to authenticated;
grant execute on function public.pos_list_branch_transfer_discrepancies(date, date, integer, integer) to authenticated;
grant execute on function public.pos_resolve_branch_transfer_discrepancy(uuid, text, text) to authenticated;
grant execute on function public.pos_close_branch(uuid) to authenticated;
grant execute on function public.pos_branch_transfer_open_discrepancy_count() to authenticated;

