-- P30 — Mua vào 4 tab, card trang sức, voucher mua lại.
-- Backup trước khi replace function / thêm cột.

create table if not exists tlkv_backup_20261110.pos_vouchers__p30 as
  table public.pos_vouchers;
create table if not exists tlkv_backup_20261110.pos_buys__p30 as
  table public.pos_buys;
create table if not exists tlkv_backup_20261110.pos_skus__p30 as
  table public.pos_skus;

insert into tlkv_backup_20261110._routines (schema_name, proname, args, definition)
select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid), pg_get_functiondef(p.oid)
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where (n.nspname, p.proname) in (
  ('pos_private', 'create_buy_intake'),
  ('public', 'pos_create_buy_intake'),
  ('public', 'pos_set_buy_melt_weights'),
  ('pos_private', 'validate_and_record_sale_vouchers')
)
and not exists (
  select 1
  from tlkv_backup_20261110._routines r
  where r.schema_name = n.nspname
    and r.proname = p.proname
    and r.args = pg_get_function_identity_arguments(p.oid)
    and r.definition = pg_get_functiondef(p.oid)
);

alter table public.pos_vouchers
  add column if not exists usage_scope text not null default 'SALE',
  add column if not exists invoice_window_months smallint;

alter table public.pos_vouchers
  drop constraint if exists pos_vouchers_usage_scope_check,
  drop constraint if exists pos_vouchers_invoice_window_check;

alter table public.pos_vouchers
  add constraint pos_vouchers_usage_scope_check
    check (usage_scope in ('SALE', 'BUY')),
  add constraint pos_vouchers_invoice_window_check
    check (
      (usage_scope = 'SALE' and invoice_window_months is null)
      or (usage_scope = 'BUY' and invoice_window_months in (1, 2, 3) and discount_type = 'PERCENT')
    );

alter table public.pos_skus
  add column if not exists jewelry_buy_class text;

alter table public.pos_skus
  drop constraint if exists pos_skus_jewelry_buy_class_check;

alter table public.pos_skus
  add constraint pos_skus_jewelry_buy_class_check
    check (jewelry_buy_class is null or jewelry_buy_class in ('9999', '999'));

alter table public.pos_buys
  add column if not exists buyback_invoice_id uuid references public.pos_invoices(id),
  add column if not exists buyback_invoice_no text,
  add column if not exists buyback_voucher_id uuid references public.pos_vouchers(id),
  add column if not exists buyback_base_dong bigint,
  add column if not exists buyback_amount_dong bigint;

create table if not exists public.pos_buy_voucher_snapshots (
  id uuid primary key default gen_random_uuid(),
  buy_id uuid not null references public.pos_buys(id),
  voucher_id uuid not null references public.pos_vouchers(id),
  voucher_code text not null,
  voucher_name text not null,
  discount_value numeric not null,
  invoice_id uuid not null references public.pos_invoices(id),
  invoice_no text not null,
  invoice_issued_at timestamptz not null,
  invoice_window_months smallint not null,
  base_amount_dong bigint not null,
  buyback_amount_dong bigint not null,
  applied_at timestamptz not null default now(),
  unique (buy_id)
);

grant select on public.pos_buy_voucher_snapshots to authenticated;
grant select, insert, update, delete on public.pos_buy_voucher_snapshots to service_role;
alter table public.pos_buy_voucher_snapshots enable row level security;

drop policy if exists pos_buy_voucher_snapshots_read on public.pos_buy_voucher_snapshots;
create policy pos_buy_voucher_snapshots_read
  on public.pos_buy_voucher_snapshots
  for select
  to authenticated
  using (true);

create or replace function pos_private.jewelry_card_buy_dong(p_class text)
returns bigint
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_buy numeric;
  v_id text;
  v_purity text;
begin
  if p_class = '9999' then
    v_id := 'r-1775875831069';
    v_purity := '999,9';
  elsif p_class = '999' then
    v_id := 'r-1775875789839';
    v_purity := '99,9';
  else
    return 0;
  end if;

  select buy into v_buy from public.gold_price_rows where id = v_id;
  if v_buy is null then
    select buy into v_buy
    from public.gold_price_rows
    where product = 'Trang Sức Vàng Ta'
      and purity = v_purity
      and brand = 'THĂNG LONG KIM VIỆT'
    order by updated_at desc
    limit 1;
  end if;
  if v_buy is null or v_buy <= 0 then
    return 0;
  end if;
  return round(v_buy)::bigint;
end;
$$;

create or replace function pos_private.jewelry_card_unit_dong(p_class text, p_gold_age text)
returns bigint
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_card bigint;
  v_age int;
  v_canonical int;
  v_digits int;
  v_factor numeric;
begin
  v_card := pos_private.jewelry_card_buy_dong(p_class);
  if v_card <= 0 then
    raise exception 'Card vàng trang sức chưa có giá mua trên bảng giá' using errcode = '22023';
  end if;
  if p_gold_age is null or p_gold_age !~ '^\d{1,4}$' then
    raise exception 'Tuổi vàng là số nguyên 1–4 chữ số' using errcode = '22023';
  end if;
  v_age := p_gold_age::int;
  v_canonical := case when p_class = '9999' then 9999 else 999 end;
  if v_age = v_canonical then
    return v_card;
  end if;
  v_digits := length(p_gold_age);
  v_factor := v_age::numeric / (10 ^ v_digits);
  return round(v_card * v_factor)::bigint;
end;
$$;

create or replace function pos_private.ensure_jewelry_buy_sku(
  p_name text,
  p_gold_age text,
  p_weight_chi numeric,
  p_class text
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
  v_name text;
  v_sku text;
begin
  if p_class not in ('9999', '999') then
    raise exception 'Nhóm card vàng trang sức không hợp lệ' using errcode = '22023';
  end if;
  v_name := nullif(trim(coalesce(p_name, '')), '');
  if v_name is null then
    v_name := case when p_class = '9999' then 'Vàng trang sức 999.9' else 'Vàng trang sức 999' end;
  end if;
  v_sku := 'GJ-' || upper(substr(md5(clock_timestamp()::text || random()::text), 1, 12));
  insert into public.pos_skus (
    sku, name, catalog_product_id, price_row_id,
    weight_chi, board_unit_chi, labor_fee_dong,
    is_active, is_market_gold, jewelry_buy_class
  ) values (
    v_sku, v_name, null, null,
    p_weight_chi, 1, 0,
    false, false, p_class
  )
  returning id into v_id;

  insert into public.pos_inventory_stock (branch_id, sku_id, quantity, updated_at)
  values (pos_private.require_current_branch_id(), v_id, 0, now())
  on conflict (branch_id, sku_id) do nothing;

  return v_id;
end;
$$;

create or replace function pos_private.buyback_invoice_base(p_invoice_no text)
returns table (
  invoice_id uuid,
  invoice_no text,
  issued_at timestamptz,
  sale_id uuid,
  base_dong bigint,
  invoice_status text,
  sale_status text
)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  return query
  select
    i.id,
    i.invoice_no,
    i.issued_at,
    i.sale_id,
    coalesce(s.subtotal_before_discount_dong, i.total_dong)::bigint,
    i.status,
    s.status
  from public.pos_invoices i
  join public.pos_sales s on s.id = i.sale_id
  where i.branch_id = pos_private.require_current_branch_id()
    and i.invoice_no = trim(p_invoice_no)
  limit 1;
end;
$$;

create or replace function pos_private.invoice_within_buyback_window(
  p_issued_at timestamptz,
  p_months int
)
returns boolean
language sql
stable
as $$
  select
    ((p_issued_at at time zone 'Asia/Ho_Chi_Minh')::date
      + make_interval(months => p_months))::date
    >= (now() at time zone 'Asia/Ho_Chi_Minh')::date;
$$;

create or replace function public.pos_list_jewelry_buy_card_prices()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  perform pos_private.require_pos_user();
  return jsonb_build_object(
    '9999', jsonb_build_object(
      'priceRowId', 'r-1775875831069',
      'buyDong', pos_private.jewelry_card_buy_dong('9999')
    ),
    '999', jsonb_build_object(
      'priceRowId', 'r-1775875789839',
      'buyDong', pos_private.jewelry_card_buy_dong('999')
    )
  );
end;
$$;

create or replace function public.pos_check_buyback_invoice(p_invoice_no text)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_inv record;
  v_vouchers jsonb;
begin
  perform pos_private.require_pos_user();
  if nullif(trim(coalesce(p_invoice_no, '')), '') is null then
    raise exception 'Nhập mã hóa đơn' using errcode = '22023';
  end if;

  select * into v_inv from pos_private.buyback_invoice_base(p_invoice_no);
  if not found then
    return jsonb_build_object('ok', false, 'reason', 'Không tìm thấy hóa đơn.');
  end if;
  if v_inv.invoice_status is distinct from 'ISSUED' or v_inv.sale_status is distinct from 'COMPLETED' then
    return jsonb_build_object('ok', false, 'reason', 'Hóa đơn không còn hiệu lực.');
  end if;
  if v_inv.base_dong is null or v_inv.base_dong <= 0 then
    return jsonb_build_object('ok', false, 'reason', 'Hóa đơn không có tổng tiền gốc.');
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'id', v.id,
    'code', v.code,
    'name', v.name,
    'discountValue', v.discount_value,
    'invoiceWindowMonths', v.invoice_window_months,
    'buybackAmountDong', round(v_inv.base_dong::numeric * v.discount_value / 100.0)::bigint
  ) order by v.code), '[]'::jsonb)
  into v_vouchers
  from public.pos_vouchers v
  where v.branch_id = pos_private.require_current_branch_id()
    and v.usage_scope = 'BUY'
    and v.is_active
    and v.discount_type = 'PERCENT'
    and v.starts_at <= now()
    and v.ends_at >= now()
    and pos_private.invoice_within_buyback_window(v_inv.issued_at, v.invoice_window_months);

  if v_vouchers = '[]'::jsonb then
    return jsonb_build_object(
      'ok', false,
      'reason', 'Hóa đơn không nằm trong thời hạn voucher mua hàng.',
      'invoiceNo', v_inv.invoice_no,
      'issuedAt', v_inv.issued_at,
      'baseDong', v_inv.base_dong
    );
  end if;

  return jsonb_build_object(
    'ok', true,
    'invoiceId', v_inv.invoice_id,
    'invoiceNo', v_inv.invoice_no,
    'issuedAt', v_inv.issued_at,
    'baseDong', v_inv.base_dong,
    'vouchers', v_vouchers
  );
end;
$$;

-- Sale vouchers must stay SALE-only.
do $patch$
declare
  v_def text;
begin
  select pg_get_functiondef('pos_private.validate_and_record_sale_vouchers(uuid,bigint,jsonb)'::regprocedure)
    into v_def;
  if position('usage_scope' in v_def) = 0 then
    v_def := replace(
      v_def,
      'if not v_voucher.is_active then',
      'if coalesce(v_voucher.usage_scope, ''SALE'') <> ''SALE'' then
      raise exception ''Voucher % không dùng cho bán hàng.'', v_voucher.code using errcode = ''22023'';
    end if;
    if not v_voucher.is_active then'
    );
    execute v_def;
  end if;
end;
$patch$;

-- Keep buyback money locked when melt weight is entered.
create or replace function public.pos_set_buy_melt_weights(p_buy_id uuid, p_items jsonb, p_idempotency_key text)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_actor text;
  v_cached jsonb;
  v_buy public.pos_buys%rowtype;
  v_row record;
  v_total bigint := 0;
  v_gold bigint;
  v_line bigint;
  v_item public.pos_buy_items%rowtype;
  v_old_total bigint;
  v_old_intended bigint;
  v_new_intended bigint;
  v_lock_money boolean;
begin
  v_actor := pos_private.require_pos_user();
  v_cached := pos_private.begin_idempotency(p_idempotency_key, 'set_buy_melt_weights');
  if v_cached is not null then return v_cached; end if;

  begin
    if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
      raise exception 'Danh sách khối lượng sau nấu trống' using errcode = '22023';
    end if;

    select * into v_buy from public.pos_buys where id = p_buy_id for update;
    perform pos_private.assert_doc_branch(v_buy.branch_id);
    if not found then raise exception 'Phiếu mua không tồn tại' using errcode = 'P0001'; end if;
    if v_buy.status <> 'PROCESSING' then
      raise exception 'Giao dịch không còn đang xử lý' using errcode = 'P0001';
    end if;
    if v_buy.workflow_status not in ('MELTING', 'WEIGHT_ENTERED') then
      raise exception 'Chỉ nhập KL sau nấu khi đang nấu / đã nhập KL' using errcode = 'P0001';
    end if;

    v_lock_money := v_buy.buyback_voucher_id is not null;
    v_old_total := v_buy.total_dong;
    v_old_intended := v_buy.intended_paid_dong;

    for v_row in
      select * from jsonb_to_recordset(p_items) as x(
        item_id uuid,
        weight_after_chi numeric
      )
    loop
      if v_row.item_id is null then
        raise exception 'item_id bắt buộc' using errcode = '22023';
      end if;
      if v_row.weight_after_chi is null or v_row.weight_after_chi <= 0 then
        raise exception 'Khối lượng sau nấu phải > 0' using errcode = '22023';
      end if;

      select * into v_item from public.pos_buy_items where id = v_row.item_id and buy_id = v_buy.id for update;
      if not found then
        raise exception 'Dòng hàng không thuộc giao dịch' using errcode = 'P0001';
      end if;

      if v_lock_money then
        update public.pos_buy_items
        set weight_after_chi = v_row.weight_after_chi,
            weight_chi = v_row.weight_after_chi
        where id = v_item.id;
      else
        v_gold := (v_item.unit_price_dong::numeric * v_row.weight_after_chi * v_item.quantity)::bigint;
        v_line := v_gold + coalesce(v_item.stone_price_dong, 0) * v_item.quantity;
        update public.pos_buy_items
        set weight_after_chi = v_row.weight_after_chi,
            weight_chi = v_row.weight_after_chi,
            gold_amount_dong = v_gold,
            total_price_dong = v_line
        where id = v_item.id;
      end if;

      if v_item.is_market_gold and v_item.sku_id is not null then
        update public.pos_skus
        set weight_chi = v_row.weight_after_chi
        where id = v_item.sku_id and is_market_gold;
      end if;

      if v_item.sku_id is not null then
        update public.pos_skus
        set weight_chi = v_row.weight_after_chi
        where id = v_item.sku_id and jewelry_buy_class is not null;
      end if;
    end loop;

    select coalesce(sum(total_price_dong), 0) into v_total
    from public.pos_buy_items where buy_id = v_buy.id;

    if v_old_intended is null or v_old_intended = v_old_total then
      v_new_intended := v_total;
    else
      v_new_intended := least(v_old_intended, v_total);
    end if;

    update public.pos_buys
    set total_dong = v_total,
        remaining_dong = v_total - paid_dong,
        intended_paid_dong = v_new_intended,
        workflow_status = 'WEIGHT_ENTERED'
    where id = v_buy.id;

    insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
    values (v_actor, 'BUY_MELT_WEIGHT', 'buy', v_buy.id, 'Nhập KL sau nấu ' || v_buy.buy_no,
      jsonb_build_object('total_dong', v_total, 'intended_paid_dong', v_new_intended));

    return pos_private.finish_idempotency(p_idempotency_key, jsonb_build_object(
      'ok', true, 'buyId', v_buy.id, 'totalDong', v_total, 'workflowStatus', 'WEIGHT_ENTERED'
    ));
  exception when others then
    perform pos_private.clear_pending_idempotency(p_idempotency_key);
    raise;
  end;
end;
$function$;

create or replace function pos_private.p30_resolve_buyback(p_buyback jsonb)
returns table (
  invoice_id uuid,
  invoice_no text,
  issued_at timestamptz,
  voucher_id uuid,
  voucher_code text,
  voucher_name text,
  discount_value numeric,
  invoice_window_months smallint,
  base_dong bigint,
  amount_dong bigint
)
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_invoice_no text;
  v_voucher_id uuid;
  v_inv record;
  v_voucher public.pos_vouchers%rowtype;
  v_base bigint;
  v_amount bigint;
begin
  if p_buyback is null or jsonb_typeof(p_buyback) <> 'object' then
    return;
  end if;
  v_invoice_no := nullif(trim(coalesce(p_buyback->>'invoice_no', p_buyback->>'invoiceNo', '')), '');
  begin
    v_voucher_id := nullif(trim(coalesce(p_buyback->>'voucher_id', p_buyback->>'voucherId', '')), '')::uuid;
  exception when invalid_text_representation then
    raise exception 'Voucher mua lại không hợp lệ' using errcode = '22023';
  end;
  if v_invoice_no is null or v_voucher_id is null then
    raise exception 'Mua lại cần mã hóa đơn và voucher' using errcode = '22023';
  end if;

  select * into v_inv from pos_private.buyback_invoice_base(v_invoice_no);
  if not found then
    raise exception 'Không tìm thấy hóa đơn.' using errcode = 'P0001';
  end if;
  if v_inv.invoice_status is distinct from 'ISSUED' or v_inv.sale_status is distinct from 'COMPLETED' then
    raise exception 'Hóa đơn không còn hiệu lực.' using errcode = '22023';
  end if;

  select * into v_voucher
  from public.pos_vouchers
  where id = v_voucher_id
    and branch_id = pos_private.require_current_branch_id();
  if not found then
    raise exception 'Voucher mua hàng không tồn tại.' using errcode = 'P0001';
  end if;
  if v_voucher.usage_scope is distinct from 'BUY' then
    raise exception 'Voucher % không dùng cho mua hàng.', v_voucher.code using errcode = '22023';
  end if;
  if not v_voucher.is_active or v_voucher.starts_at > now() or v_voucher.ends_at < now() then
    raise exception 'Voucher % không còn hiệu lực.', v_voucher.code using errcode = '22023';
  end if;
  if v_voucher.discount_type is distinct from 'PERCENT'
     or v_voucher.invoice_window_months not in (1, 2, 3) then
    raise exception 'Voucher mua hàng phải là phần trăm và có thời hạn hóa đơn.' using errcode = '22023';
  end if;
  if not pos_private.invoice_within_buyback_window(v_inv.issued_at, v_voucher.invoice_window_months) then
    raise exception 'Hóa đơn không nằm trong thời hạn voucher mua hàng.' using errcode = '22023';
  end if;
  if exists (
    select 1
    from public.pos_buys b
    where b.buyback_invoice_id = v_inv.invoice_id
      and b.status not in ('CANCELLED', 'VOIDED', 'FAILED')
  ) then
    raise exception 'Hóa đơn này đã được dùng cho phiếu mua lại.' using errcode = '22023';
  end if;

  v_base := v_inv.base_dong;
  if v_base is null or v_base <= 0 then
    raise exception 'Hóa đơn không có tổng tiền gốc.' using errcode = '22023';
  end if;
  v_amount := round(v_base::numeric * v_voucher.discount_value / 100.0)::bigint;
  if v_amount <= 0 then
    raise exception 'Tiền mua lại không hợp lệ.' using errcode = '22023';
  end if;

  invoice_id := v_inv.invoice_id;
  invoice_no := v_inv.invoice_no;
  issued_at := v_inv.issued_at;
  voucher_id := v_voucher.id;
  voucher_code := v_voucher.code;
  voucher_name := v_voucher.name;
  discount_value := v_voucher.discount_value;
  invoice_window_months := v_voucher.invoice_window_months;
  base_dong := v_base;
  amount_dong := v_amount;
  return next;
end;
$$;

drop function if exists public.pos_create_buy_intake(
  text, uuid, text, jsonb, text, bigint, date, boolean, text, text, text, text, text, jsonb
);
drop function if exists pos_private.create_buy_intake(
  text, uuid, text, jsonb, text, bigint, date, boolean, text, text, text, jsonb
);

create or replace function pos_private.create_buy_intake(
  p_idempotency_key text,
  p_customer_id uuid,
  p_payment_method text,
  p_items jsonb,
  p_note text default null,
  p_paid_dong bigint default null,
  p_due_date date default null,
  p_approve_price_exception boolean default false,
  p_price_exception_reason text default null,
  p_bank_account text default null,
  p_bank_account_holder text default null,
  p_charges jsonb default '[]'::jsonb,
  p_buyback jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $function$
declare
  v_actor text;
  v_is_admin boolean;
  v_cached jsonb;
  v_customer public.pos_customers%rowtype;
  v_buy_id uuid;
  v_buy_no text;
  v_item record;
  v_sku_id uuid;
  v_total bigint := 0;
  v_line_total bigint;
  v_gold_total bigint;
  v_stone_w numeric;
  v_stone_p bigint;
  v_stone_q integer;
  v_stone_u bigint;
  v_per_chi bigint;
  v_ref bigint;
  v_diff bigint;
  v_exception boolean;
  v_is_market boolean;
  v_jewelry_class text;
  v_intended bigint;
  v_due date := p_due_date;
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_result jsonb;
  v_name text;
  v_brand_id uuid;
  v_brand_name text;
  v_bank text;
  v_holder text;
  v_charge record;
  v_charges_total bigint := 0;
  v_has_market boolean := false;
  v_charge_name text;
  v_charge_amt bigint;
  v_buyback record;
  v_has_buyback boolean := false;
  v_metal text;
begin
  v_actor := pos_private.require_pos_user();
  v_is_admin := public.tlkv_is_admin();
  v_cached := pos_private.begin_idempotency(p_idempotency_key, 'create_buy_intake');
  if v_cached is not null then
    return v_cached;
  end if;

  begin
    if p_payment_method not in ('CASH', 'TRANSFER', 'CARD') then
      raise exception 'Phương thức thanh toán không hợp lệ' using errcode = '22023';
    end if;
    if p_customer_id is null then
      raise exception 'Phải chọn khách hàng khi mua vào' using errcode = '22023';
    end if;
    if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
      raise exception 'Danh sách hàng mua trống' using errcode = '22023';
    end if;

    select * into v_customer from public.pos_customers where id = p_customer_id for share;
    if not found then
      raise exception 'Khách hàng không tồn tại' using errcode = 'P0001';
    end if;
    if v_customer.is_walk_in then
      raise exception 'Không dùng khách lẻ cho giao dịch mua vào' using errcode = '22023';
    end if;

    v_bank := nullif(trim(coalesce(p_bank_account, v_customer.bank_account, '')), '');
    v_holder := nullif(trim(coalesce(p_bank_account_holder, v_customer.bank_account_holder, '')), '');

    if p_buyback is not null and jsonb_typeof(p_buyback) = 'object' then
      select * into v_buyback from pos_private.p30_resolve_buyback(p_buyback);
      if not found then
        raise exception 'Không kiểm tra được hóa đơn mua lại' using errcode = '22023';
      end if;
      v_has_buyback := true;
      if jsonb_array_length(p_items) <> 1 then
        raise exception 'Mua lại chỉ nhận đúng 1 dòng vàng trang sức' using errcode = '22023';
      end if;
    end if;

    for v_item in
      select *
      from jsonb_to_recordset(p_items) as x(
        sku_id uuid,
        is_market_gold boolean,
        product_name text,
        gold_type text,
        gold_age text,
        quantity integer,
        weight_chi numeric,
        unit_price_dong bigint,
        reference_price_dong_per_chi bigint,
        price_row_id text,
        stone_weight_chi numeric,
        stone_price_dong bigint,
        stone_quantity integer,
        stone_unit_price_dong bigint,
        metal_class text,
        jewelry_buy_class text
      )
    loop
      if v_item.quantity is null or v_item.quantity <= 0 then
        raise exception 'Số lượng mua phải > 0' using errcode = '22023';
      end if;
      if v_item.weight_chi is null or v_item.weight_chi <= 0 then
        raise exception 'Trọng lượng phải > 0' using errcode = '22023';
      end if;
      v_jewelry_class := nullif(trim(coalesce(v_item.jewelry_buy_class, '')), '');
      if v_jewelry_class is not null and v_jewelry_class not in ('9999', '999') then
        raise exception 'Nhóm card vàng trang sức không hợp lệ' using errcode = '22023';
      end if;
      if v_jewelry_class is not null and v_item.sku_id is not null then
        raise exception 'Card trang sức không gắn SKU catalog' using errcode = '22023';
      end if;
      if v_jewelry_class is not null then
        v_per_chi := pos_private.jewelry_card_unit_dong(v_jewelry_class, nullif(trim(coalesce(v_item.gold_age, '')), ''));
      else
        if v_item.unit_price_dong is null or v_item.unit_price_dong < 0 then
          raise exception 'Giá mua không hợp lệ' using errcode = '22023';
        end if;
        v_per_chi := v_item.unit_price_dong;
      end if;
      v_stone_w := coalesce(v_item.stone_weight_chi, 0);
      v_stone_q := coalesce(v_item.stone_quantity, 0);
      v_stone_u := coalesce(v_item.stone_unit_price_dong, 0);
      if v_stone_w < 0 then
        raise exception 'Trọng lượng đá không hợp lệ' using errcode = '22023';
      end if;
      if v_stone_q < 0 then
        raise exception 'Số lượng đá không hợp lệ' using errcode = '22023';
      end if;
      if v_stone_u < 0 then
        raise exception 'Đơn giá đá không hợp lệ' using errcode = '22023';
      end if;
      if v_item.stone_quantity is null and v_item.stone_unit_price_dong is null then
        v_stone_p := coalesce(v_item.stone_price_dong, 0);
      else
        v_stone_p := v_stone_u * v_stone_q;
      end if;
      if v_stone_p < 0 then
        raise exception 'Giá tiền đá không hợp lệ' using errcode = '22023';
      end if;

      v_is_market := coalesce(v_item.is_market_gold, false);
      if v_is_market then
        v_has_market := true;
      end if;
      if v_jewelry_class is not null and v_is_market then
        raise exception 'Card trang sức không phải vàng thị trường' using errcode = '22023';
      end if;

      if v_has_buyback then
        if v_is_market then
          raise exception 'Mua lại không kèm dòng thị trường' using errcode = '22023';
        end if;
        if v_item.quantity <> 1 then
          raise exception 'Mua lại chỉ nhận đúng 1 dòng vàng trang sức' using errcode = '22023';
        end if;
        v_metal := nullif(trim(coalesce(v_item.metal_class, '')), '');
        if v_jewelry_class is null then
          if v_item.sku_id is null then
            raise exception 'Mua lại chỉ nhận vàng trang sức' using errcode = '22023';
          end if;
          if v_metal is null then
            select p.metal_class into v_metal
            from public.pos_skus s
            left join public.products p on p.id = s.catalog_product_id
            where s.id = v_item.sku_id;
          end if;
          if v_metal is distinct from 'GOLD_JEWELRY' then
            raise exception 'Mua lại chỉ nhận vàng trang sức' using errcode = '22023';
          end if;
        end if;
      elsif not v_is_market and v_jewelry_class is null then
        if v_item.sku_id is null then
          raise exception 'SKU bắt buộc với hàng catalog' using errcode = '22023';
        end if;
        v_ref := v_item.reference_price_dong_per_chi;
        if v_ref is null then
          raise exception 'Thiếu giá tham chiếu cho sản phẩm catalog' using errcode = '22023';
        end if;
        perform pos_private.assert_price_within_or_exception(
          v_per_chi, v_ref, p_approve_price_exception, v_is_admin, p_price_exception_reason
        );
      end if;

      if v_has_buyback then
        v_gold_total := v_buyback.amount_dong;
        v_line_total := v_buyback.amount_dong;
      else
        v_gold_total := (v_per_chi::numeric * v_item.weight_chi * v_item.quantity)::bigint;
        v_line_total := v_gold_total + v_stone_p * v_item.quantity;
      end if;
      v_total := v_total + v_line_total;
    end loop;

    if p_charges is not null and jsonb_typeof(p_charges) = 'array' and jsonb_array_length(p_charges) > 0 then
      if v_has_buyback then
        raise exception 'Mua lại không dùng khoản thu thêm' using errcode = '22023';
      end if;
      if not v_has_market then
        raise exception 'Khoản thu thêm chỉ dùng khi mua vàng/bạc thị trường' using errcode = '22023';
      end if;
      for v_charge in
        select * from jsonb_to_recordset(p_charges) as x(name text, amount_dong bigint, reason text)
      loop
        v_charge_name := nullif(trim(coalesce(v_charge.name, '')), '');
        v_charge_amt := v_charge.amount_dong;
        if v_charge_name is null then
          raise exception 'Khoản thu thêm phải có tên' using errcode = '22023';
        end if;
        if v_charge_amt is null or v_charge_amt <= 0 then
          raise exception 'Khoản thu thêm phải lớn hơn 0. Không dùng khoản âm để giảm giá.' using errcode = '22023';
        end if;
        v_charges_total := v_charges_total + v_charge_amt;
      end loop;
      v_total := v_total + v_charges_total;
    end if;

    if p_paid_dong is null then
      v_intended := v_total;
    else
      v_intended := p_paid_dong;
    end if;
    if v_intended < 0 or v_intended > v_total then
      raise exception 'Số tiền dự kiến trả không hợp lệ' using errcode = '22023';
    end if;
    if v_intended < v_total and v_due is null then
      raise exception 'Phải có ngày hẹn trả khi chưa trả đủ' using errcode = '22023';
    end if;
    if v_intended = v_total then
      v_due := null;
    end if;

    v_buy_no := pos_private.next_doc_no('BUY');

    insert into public.pos_buys (
      buy_no, customer_id, status, workflow_status, payment_method,
      total_dong, paid_dong, remaining_dong, payment_status, due_date,
      intended_paid_dong, note, idempotency_key, actor_email, completed_at, created_at,
      customer_name_snapshot, customer_phone_snapshot, customer_citizen_id_snapshot,
      customer_address_snapshot, customer_bank_account_snapshot, customer_bank_holder_snapshot,
      buyback_invoice_id, buyback_invoice_no, buyback_voucher_id, buyback_base_dong, buyback_amount_dong
    ) values (
      v_buy_no, p_customer_id, 'PROCESSING', 'INTAKE', p_payment_method,
      v_total, 0, v_total, 'UNPAID', v_due,
      v_intended, v_note, trim(p_idempotency_key), v_actor, null, now(),
      v_customer.name, v_customer.phone, v_customer.citizen_id,
      v_customer.address, v_bank, v_holder,
      case when v_has_buyback then v_buyback.invoice_id else null end,
      case when v_has_buyback then v_buyback.invoice_no else null end,
      case when v_has_buyback then v_buyback.voucher_id else null end,
      case when v_has_buyback then v_buyback.base_dong else null end,
      case when v_has_buyback then v_buyback.amount_dong else null end
    )
    returning id into v_buy_id;

    for v_item in
      select *
      from jsonb_to_recordset(p_items) as x(
        sku_id uuid,
        is_market_gold boolean,
        product_name text,
        gold_type text,
        gold_age text,
        quantity integer,
        weight_chi numeric,
        unit_price_dong bigint,
        reference_price_dong_per_chi bigint,
        price_row_id text,
        stone_weight_chi numeric,
        stone_price_dong bigint,
        stone_quantity integer,
        stone_unit_price_dong bigint,
        metal_class text,
        jewelry_buy_class text
      )
    loop
      v_is_market := coalesce(v_item.is_market_gold, false);
      v_jewelry_class := nullif(trim(coalesce(v_item.jewelry_buy_class, '')), '');
      if v_jewelry_class is not null then
        v_per_chi := pos_private.jewelry_card_unit_dong(v_jewelry_class, nullif(trim(coalesce(v_item.gold_age, '')), ''));
      else
        v_per_chi := v_item.unit_price_dong;
      end if;
      v_stone_w := coalesce(v_item.stone_weight_chi, 0);
      v_stone_q := coalesce(v_item.stone_quantity, 0);
      v_stone_u := coalesce(v_item.stone_unit_price_dong, 0);
      if v_item.stone_quantity is null and v_item.stone_unit_price_dong is null then
        v_stone_p := coalesce(v_item.stone_price_dong, 0);
      else
        v_stone_p := v_stone_u * v_stone_q;
      end if;
      if v_has_buyback then
        v_gold_total := v_buyback.amount_dong;
        v_line_total := v_buyback.amount_dong;
      else
        v_gold_total := (v_per_chi::numeric * v_item.weight_chi * v_item.quantity)::bigint;
        v_line_total := v_gold_total + v_stone_p * v_item.quantity;
      end if;
      v_name := nullif(trim(coalesce(v_item.product_name, '')), '');

      if v_is_market then
        v_ref := null;
        v_diff := null;
        v_exception := false;
        v_sku_id := pos_private.ensure_market_gold_sku(
          v_name, v_item.gold_type, v_item.gold_age, v_item.weight_chi, v_item.price_row_id
        );
        if v_stone_w > 0 or v_stone_p > 0 or v_stone_q > 0 then
          update public.pos_skus
          set stone_weight_chi = v_stone_w,
              stone_price_dong = v_stone_p,
              stone_quantity = v_stone_q,
              stone_unit_price_dong = v_stone_u
          where id = v_sku_id;
        end if;
        if v_name is null then
          select name into v_name from public.pos_skus where id = v_sku_id;
        end if;
      elsif v_jewelry_class is not null then
        v_ref := pos_private.jewelry_card_buy_dong(v_jewelry_class);
        v_diff := null;
        v_exception := false;
        v_sku_id := pos_private.ensure_jewelry_buy_sku(
          v_name, v_item.gold_age, v_item.weight_chi, v_jewelry_class
        );
        if v_stone_w > 0 or v_stone_p > 0 or v_stone_q > 0 then
          update public.pos_skus
          set stone_weight_chi = v_stone_w,
              stone_price_dong = v_stone_p,
              stone_quantity = v_stone_q,
              stone_unit_price_dong = v_stone_u
          where id = v_sku_id;
        end if;
        if v_name is null then
          select name into v_name from public.pos_skus where id = v_sku_id;
        end if;
      else
        v_sku_id := v_item.sku_id;
        v_ref := v_item.reference_price_dong_per_chi;
        v_diff := case when v_has_buyback then null else v_per_chi - v_ref end;
        v_exception := (not v_has_buyback) and v_ref is not null and abs(v_per_chi - v_ref) > 300000;
        select name into v_name from public.pos_skus where id = v_sku_id and is_active;
        if v_name is null then
          raise exception 'SKU không tồn tại hoặc đã ngừng' using errcode = 'P0001';
        end if;
        insert into public.pos_inventory_stock (branch_id, sku_id, quantity, updated_at)
        values (pos_private.require_current_branch_id(), v_sku_id, 0, now())
        on conflict (branch_id, sku_id) do nothing;
        perform pos_private.p29_apply_catalog_metal_class(
          v_sku_id,
          nullif(trim(coalesce(v_item.metal_class, '')), '')
        );
      end if;

      select s.brand_id, b.name into v_brand_id, v_brand_name
      from public.pos_skus s
      left join public.brands b on b.id = s.brand_id
      where s.id = v_sku_id;

      if v_brand_name is null and v_is_market then
        v_brand_name := 'Vàng thị trường';
      end if;
      if v_brand_name is null and v_jewelry_class is not null then
        v_brand_name := 'Vàng trang sức';
      end if;

      insert into public.pos_buy_items (
        buy_id, sku_id, product_name_snapshot, gold_type, gold_age,
        quantity, weight_chi, weight_before_chi, weight_after_chi,
        unit_price_dong, total_price_dong,
        reference_price_dong_per_chi, price_row_id, is_market_gold,
        price_exception, difference_per_chi, brand_id, brand_name,
        stone_weight_chi, stone_price_dong, gold_amount_dong,
        stone_quantity, stone_unit_price_dong
      ) values (
        v_buy_id, v_sku_id, v_name, nullif(trim(coalesce(v_item.gold_type, '')), ''),
        nullif(trim(coalesce(v_item.gold_age, '')), ''),
        v_item.quantity, v_item.weight_chi, v_item.weight_chi, null,
        v_per_chi, v_line_total,
        v_ref, nullif(trim(coalesce(v_item.price_row_id, '')), ''),
        v_is_market, v_exception, v_diff, v_brand_id, v_brand_name,
        v_stone_w, v_stone_p, v_gold_total,
        v_stone_q, v_stone_u
      );

      if v_exception then
        insert into public.pos_price_exceptions (
          transaction_type, transaction_id, reference_price_dong_per_chi,
          actual_price_dong_per_chi, difference_per_chi, weight_chi,
          reason, created_by, approved_by, approved_at
        ) values (
          'BUY', v_buy_id, v_ref, v_per_chi, v_diff, v_item.weight_chi,
          nullif(trim(coalesce(p_price_exception_reason, '')), ''),
          v_actor, v_actor, now()
        );
      end if;
    end loop;

    if v_charges_total > 0 then
      insert into public.pos_buy_charges (buy_id, name, amount_dong, reason, created_by)
      select
        v_buy_id,
        nullif(trim(coalesce(x.name, '')), ''),
        x.amount_dong,
        nullif(trim(coalesce(x.reason, '')), ''),
        v_actor
      from jsonb_to_recordset(p_charges) as x(name text, amount_dong bigint, reason text)
      where nullif(trim(coalesce(x.name, '')), '') is not null
        and x.amount_dong is not null
        and x.amount_dong > 0;
    end if;

    if v_has_buyback then
      insert into public.pos_buy_voucher_snapshots (
        buy_id, voucher_id, voucher_code, voucher_name, discount_value,
        invoice_id, invoice_no, invoice_issued_at, invoice_window_months,
        base_amount_dong, buyback_amount_dong
      ) values (
        v_buy_id, v_buyback.voucher_id, v_buyback.voucher_code, v_buyback.voucher_name, v_buyback.discount_value,
        v_buyback.invoice_id, v_buyback.invoice_no, v_buyback.issued_at, v_buyback.invoice_window_months,
        v_buyback.base_dong, v_buyback.amount_dong
      );
    end if;

    insert into public.pos_audit_log (actor_email, action, entity_type, entity_id, reason, payload)
    values (
      v_actor, 'BUY_INTAKE', 'buy', v_buy_id,
      'Tiếp nhận mua vàng ' || v_buy_no,
      jsonb_build_object(
        'buy_no', v_buy_no,
        'total_dong', v_total,
        'charges_dong', v_charges_total,
        'intended_paid_dong', v_intended,
        'workflow_status', 'INTAKE',
        'buyback_invoice_no', case when v_has_buyback then v_buyback.invoice_no else null end
      )
    );

    v_result := jsonb_build_object(
      'buyId', v_buy_id,
      'buyNo', v_buy_no,
      'totalDong', v_total,
      'paidDong', 0,
      'remainingDong', v_total,
      'paymentStatus', 'UNPAID',
      'dueDate', v_due,
      'customerId', p_customer_id,
      'status', 'PROCESSING',
      'workflowStatus', 'INTAKE'
    );
    return pos_private.finish_idempotency(p_idempotency_key, v_result);
  exception when others then
    perform pos_private.clear_pending_idempotency(p_idempotency_key);
    raise;
  end;
end;
$function$;

create or replace function public.pos_create_buy_intake(
  p_idempotency_key text,
  p_customer_id uuid,
  p_payment_method text,
  p_items jsonb,
  p_note text default null,
  p_paid_dong bigint default null,
  p_due_date date default null,
  p_approve_price_exception boolean default false,
  p_price_exception_reason text default null,
  p_bank_account text default null,
  p_bank_account_holder text default null,
  p_receive_account_kind text default null,
  p_receive_account_note text default null,
  p_charges jsonb default '[]'::jsonb,
  p_buyback jsonb default null
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_result jsonb;
  v_buy_id uuid;
  v_acc_kind text;
  v_acc_note text;
  v_require_note boolean;
begin
  v_require_note := nullif(trim(coalesce(p_bank_account, '')), '') is null
    and nullif(trim(coalesce(p_bank_account_holder, '')), '') is null;

  if p_payment_method = 'TRANSFER' then
    select m.kind, m.note into v_acc_kind, v_acc_note
    from pos_private.normalize_receive_account(
      p_payment_method, p_receive_account_kind, p_receive_account_note, v_require_note
    ) as m;
  else
    select m.kind, m.note into v_acc_kind, v_acc_note
    from pos_private.normalize_receive_account(
      p_payment_method, null, null, false
    ) as m;
  end if;

  v_result := pos_private.create_buy_intake(
    p_idempotency_key,
    p_customer_id,
    p_payment_method,
    p_items,
    p_note,
    p_paid_dong,
    p_due_date,
    p_approve_price_exception,
    p_price_exception_reason,
    p_bank_account,
    p_bank_account_holder,
    p_charges,
    p_buyback
  );

  v_buy_id := nullif(v_result->>'buyId', '')::uuid;
  if v_buy_id is null then
    v_buy_id := nullif(v_result->>'buy_id', '')::uuid;
  end if;

  if v_buy_id is not null then
    update public.pos_buys
    set
      receive_account_kind = v_acc_kind,
      receive_account_note = v_acc_note
    where id = v_buy_id;
  end if;

  return v_result || jsonb_build_object(
    'receiveAccountKind', v_acc_kind,
    'receiveAccountNote', v_acc_note
  );
end;
$function$;

revoke all on function public.pos_create_buy_intake(
  text, uuid, text, jsonb, text, bigint, date, boolean, text, text, text, text, text, jsonb, jsonb
) from public, anon;
grant execute on function public.pos_create_buy_intake(
  text, uuid, text, jsonb, text, bigint, date, boolean, text, text, text, text, text, jsonb, jsonb
) to authenticated, service_role;

revoke all on function public.pos_check_buyback_invoice(text) from public, anon;
grant execute on function public.pos_check_buyback_invoice(text) to authenticated, service_role;

revoke all on function public.pos_list_jewelry_buy_card_prices() from public, anon;
grant execute on function public.pos_list_jewelry_buy_card_prices() to authenticated, service_role;

revoke all on function public.pos_set_buy_melt_weights(uuid, jsonb, text) from public, anon;
grant execute on function public.pos_set_buy_melt_weights(uuid, jsonb, text) to authenticated, service_role;
