-- P12: dual pay TM/CK + NCC theo dòng trên phiếu nhập.
-- NOT applied to production in design/local phase until PO approves migration.
-- Backup before apply: docs/pos-big-update/00-BACKUP-ROLLBACK.md → tlkv_backup_20261110
-- §32.1: ALTER existing tables only (no new GRANT required).
--
-- Debt ledger remains receipt-level (unique index on transaction_type,reference_type,reference_id).
-- Line supplier_name is SoT for UI/Import; receipt.supplier_name derived (1 NCC or 'Nhiều NCC').
-- Dual pay → 0–2 rows in pos_purchase_payments; void already loops payments for cash reclaim.

-- ---------------------------------------------------------------------------
-- 0) Snapshot note
-- ---------------------------------------------------------------------------
do $$
begin
  create schema if not exists tlkv_backup_20261110;
  create table if not exists tlkv_backup_20261110._p12_dual_pay_note (
    applied_at timestamptz not null default now(),
    note text not null
  );
  insert into tlkv_backup_20261110._p12_dual_pay_note (note)
  values ('20261204160000_p12_receive_dual_pay_line_supplier');
exception when others then
  raise notice 'P12 backup note skipped: %', sqlerrm;
end $$;

-- ---------------------------------------------------------------------------
-- 1) Columns
-- ---------------------------------------------------------------------------
alter table public.pos_purchase_items
  add column if not exists supplier_name text;

comment on column public.pos_purchase_items.supplier_name is
  'NCC theo dòng (P12 Q-B). Null/empty = kế thừa phiếu.';

alter table public.pos_purchase_receipts
  add column if not exists paid_cash_dong bigint not null default 0,
  add column if not exists paid_transfer_dong bigint not null default 0;

comment on column public.pos_purchase_receipts.paid_cash_dong is
  'Phần đã trả tiền mặt (P12 Q-A). paid_dong = paid_cash_dong + paid_transfer_dong.';
comment on column public.pos_purchase_receipts.paid_transfer_dong is
  'Phần đã trả chuyển khoản (P12 Q-A).';

do $$
declare r record;
begin
  for r in
    select c.conname
    from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any (c.conkey)
    where c.conrelid = 'public.pos_purchase_receipts'::regclass
      and c.contype = 'c'
      and a.attname = 'payment_method'
  loop
    execute format('alter table public.pos_purchase_receipts drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.pos_purchase_receipts
  drop constraint if exists pos_purchase_receipts_payment_method_check;

alter table public.pos_purchase_receipts
  add constraint pos_purchase_receipts_payment_method_check
  check (
    payment_method is null
    or payment_method in ('CASH', 'TRANSFER', 'CARD', 'MIXED')
  );

-- Backfill split BEFORE paid_split_chk (existing rows: paid_dong>0 but split cols still 0).
update public.pos_purchase_receipts
set
  paid_cash_dong = case
    when coalesce(payment_method, 'CASH') in ('TRANSFER', 'CARD') then 0
    else paid_dong
  end,
  paid_transfer_dong = case
    when coalesce(payment_method, 'CASH') in ('TRANSFER', 'CARD') then paid_dong
    else 0
  end
where paid_cash_dong = 0
  and paid_transfer_dong = 0
  and paid_dong > 0;

-- MIXED / odd legacy: force split to match paid_dong if still inconsistent
update public.pos_purchase_receipts
set
  paid_cash_dong = paid_dong,
  paid_transfer_dong = 0
where paid_dong <> (paid_cash_dong + paid_transfer_dong);

alter table public.pos_purchase_receipts
  drop constraint if exists pos_purchase_receipts_paid_split_chk;

alter table public.pos_purchase_receipts
  add constraint pos_purchase_receipts_paid_split_chk
  check (
    paid_dong = paid_cash_dong + paid_transfer_dong
    and paid_cash_dong >= 0
    and paid_transfer_dong >= 0
  );

-- ---------------------------------------------------------------------------
-- 2) pos_private.receive_purchase — dual pay + line supplier
-- ---------------------------------------------------------------------------
drop function if exists public.pos_receive_purchase(text, text, text, jsonb, bigint, text, text, date, text);
drop function if exists public.pos_receive_order_purchase(text, text, text, jsonb, bigint, text, text, date, text);
drop function if exists pos_private.receive_purchase(text, text, text, jsonb, bigint, text, text, date, text);

create function pos_private.receive_purchase(
  p_idempotency_key text,
  p_supplier_name text,
  p_reason text,
  p_items jsonb,
  p_paid_dong bigint default null,
  p_payment_method text default 'CASH',
  p_goods_status text default 'RECEIVED',
  p_expected_receive_at date default null,
  p_note text default null,
  p_paid_cash_dong bigint default null,
  p_paid_transfer_dong bigint default null
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor text;
  v_receipt_id uuid;
  v_receipt_no text;
  v_item record;
  v_total bigint := 0;
  v_paid bigint := 0;
  v_paid_cash bigint := 0;
  v_paid_transfer bigint := 0;
  v_remaining bigint := 0;
  v_pay_status text;
  v_cost bigint;
  v_amount bigint;
  v_brand text;
  v_result jsonb;
  v_supplier_id uuid;
  v_goods text := coalesce(nullif(trim(p_goods_status), ''), 'RECEIVED');
  v_pay_method text := coalesce(nullif(trim(p_payment_method), ''), 'CASH');
  v_status text;
  v_payment_id uuid;
  v_existing uuid;
  v_receipt_supplier text;
  v_line_supplier text;
  v_distinct text[];
begin
  v_actor := pos_private.require_admin();

  if p_idempotency_key is null or length(trim(p_idempotency_key)) = 0 then
    raise exception 'idempotency_key bắt buộc' using errcode = '22023';
  end if;

  v_result := pos_private.begin_idempotency(p_idempotency_key, 'receive_purchase');
  if v_result is not null then
    return v_result;
  end if;

  begin
    if v_goods not in ('NOT_RECEIVED', 'RECEIVED') then
      raise exception 'Trạng thái nhận hàng khi tạo phiếu chỉ hỗ trợ Chưa nhận / Đã nhận' using errcode = '22023';
    end if;
    if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
      raise exception 'Danh sách hàng trống' using errcode = '22023';
    end if;

    select array_agg(distinct s order by s)
    into v_distinct
    from (
      select nullif(trim(coalesce(x.supplier_name, '')), '') as s
      from jsonb_to_recordset(p_items) as x(supplier_name text)
    ) q
    where s is not null;

    if v_distinct is null or coalesce(array_length(v_distinct, 1), 0) = 0 then
      v_receipt_supplier := coalesce(nullif(trim(p_supplier_name), ''), 'Nguồn hàng');
    elsif array_length(v_distinct, 1) = 1 then
      v_receipt_supplier := v_distinct[1];
    else
      v_receipt_supplier := 'Nhiều NCC';
    end if;

    v_supplier_id := pos_private.ensure_supplier(v_receipt_supplier);

    for v_item in
      select * from jsonb_to_recordset(p_items) as x(
        sku_id uuid,
        expected_qty integer,
        received_qty integer,
        cost_price_dong bigint,
        weight_chi numeric,
        unit_cost_dong_per_chi bigint,
        supplier_name text
      )
    loop
      if v_item.sku_id is null then
        raise exception 'sku_id bắt buộc' using errcode = '22023';
      end if;
      if v_item.received_qty is null or v_item.received_qty <= 0 then
        raise exception 'Số lượng nhận phải > 0' using errcode = '22023';
      end if;
      if v_item.cost_price_dong is null or v_item.cost_price_dong < 0 then
        raise exception 'Giá vốn phải là số nguyên VND không âm' using errcode = '22023';
      end if;
      perform 1 from public.pos_skus where id = v_item.sku_id for update;
      if not found then
        raise exception 'SKU không tồn tại' using errcode = 'P0001';
      end if;
      v_total := v_total + (v_item.cost_price_dong * v_item.received_qty);
    end loop;

    -- Dual pay (Q-A) with legacy fallback
    if p_paid_cash_dong is null and p_paid_transfer_dong is null then
      v_paid := coalesce(p_paid_dong, 0);
      if v_paid < 0 or v_paid > v_total then
        raise exception 'Số tiền đã trả không hợp lệ' using errcode = '22023';
      end if;
      if v_pay_method not in ('CASH', 'TRANSFER', 'CARD') then
        raise exception 'Hình thức thanh toán không hợp lệ' using errcode = '22023';
      end if;
      if v_paid > 0 and v_pay_method in ('TRANSFER', 'CARD') then
        v_paid_transfer := v_paid;
        v_paid_cash := 0;
      elsif v_paid > 0 then
        v_paid_cash := v_paid;
        v_paid_transfer := 0;
      else
        v_paid_cash := 0;
        v_paid_transfer := 0;
      end if;
    else
      v_paid_cash := coalesce(p_paid_cash_dong, 0);
      v_paid_transfer := coalesce(p_paid_transfer_dong, 0);
      if v_paid_cash < 0 or v_paid_transfer < 0 then
        raise exception 'Số tiền đã trả không hợp lệ' using errcode = '22023';
      end if;
      v_paid := v_paid_cash + v_paid_transfer;
      if v_paid > v_total then
        raise exception 'Số tiền đã trả không hợp lệ' using errcode = '22023';
      end if;
      if v_paid_cash > 0 and v_paid_transfer > 0 then
        v_pay_method := 'MIXED';
      elsif v_paid_transfer > 0 then
        v_pay_method := 'TRANSFER';
      elsif v_paid_cash > 0 then
        v_pay_method := 'CASH';
      else
        v_pay_method := coalesce(nullif(trim(p_payment_method), ''), 'CASH');
      end if;
    end if;

    v_remaining := v_total - v_paid;
    v_pay_status := pos_private.derive_sale_payment_status(v_paid, v_total, null);

    v_status := case when v_goods = 'RECEIVED' then 'RECEIVED' else 'ORDERED' end;
    v_receipt_no := 'PN' || lpad(nextval('public.pos_purchase_seq')::text, 6, '0');

    insert into public.pos_purchase_receipts (
      receipt_no, status, document_status, goods_status,
      supplier_id, supplier_name, reason, idempotency_key, actor_email,
      received_at, stock_applied_at, completed_at,
      total_dong, paid_dong, remaining_dong, payment_status, payment_method,
      paid_cash_dong, paid_transfer_dong,
      expected_receive_at, note
    ) values (
      v_receipt_no, v_status, 'COMPLETED', v_goods,
      v_supplier_id, v_receipt_supplier,
      coalesce(nullif(trim(p_reason), ''), 'Nhập hàng'),
      trim(p_idempotency_key), v_actor,
      case when v_goods = 'RECEIVED' then now() else null end,
      case when v_goods = 'RECEIVED' then now() else null end,
      now(),
      v_total, v_paid, v_remaining, v_pay_status, v_pay_method,
      v_paid_cash, v_paid_transfer,
      p_expected_receive_at, nullif(trim(coalesce(p_note, '')), '')
    )
    returning id into v_receipt_id;

    for v_item in
      select * from jsonb_to_recordset(p_items) as x(
        sku_id uuid,
        expected_qty integer,
        received_qty integer,
        cost_price_dong bigint,
        weight_chi numeric,
        unit_cost_dong_per_chi bigint,
        supplier_name text
      )
    loop
      v_cost := v_item.cost_price_dong;
      v_amount := v_cost * v_item.received_qty;
      v_line_supplier := coalesce(
        nullif(trim(coalesce(v_item.supplier_name, '')), ''),
        case when v_receipt_supplier = 'Nhiều NCC' then null else v_receipt_supplier end
      );

      insert into public.pos_purchase_items(
        receipt_id, sku_id, expected_qty, received_qty,
        cost_price_dong, cost_amount_dong, weight_chi, unit_cost_dong_per_chi,
        supplier_name
      ) values (
        v_receipt_id, v_item.sku_id,
        coalesce(v_item.expected_qty, v_item.received_qty),
        v_item.received_qty,
        v_cost, v_amount, v_item.weight_chi, v_item.unit_cost_dong_per_chi,
        v_line_supplier
      );

      if v_goods = 'RECEIVED' then
        select b.name into v_brand
        from public.pos_skus s
        left join public.brands b on b.id = s.brand_id
        where s.id = v_item.sku_id;

        select t.id into v_existing
        from public.pos_inventory_transactions t
        where t.reference_type = 'PURCHASE'
          and t.reference_id = v_receipt_id
          and t.sku_id = v_item.sku_id
          and t.type = 'PURCHASE_RECEIVED'
        limit 1;

        if v_existing is null then
          perform pos_private.apply_stock_change(
            v_item.sku_id,
            v_item.received_qty,
            'PURCHASE_RECEIVED',
            coalesce(nullif(trim(p_reason), ''), 'Nhập hàng'),
            'PURCHASE',
            v_receipt_id,
            v_actor,
            v_cost,
            v_brand
          );
        end if;
      end if;
    end loop;

    -- Receipt-level debt (unique index prevents multi PURCHASE_DEBT per receipt_id)
    if v_goods = 'RECEIVED' and v_total > 0 then
      perform pos_private.apply_supplier_debt_change(
        v_supplier_id, v_receipt_supplier,
        'PURCHASE_DEBT', v_total,
        'purchase_receipt', v_receipt_id,
        'Phát sinh công nợ nguồn hàng ' || v_receipt_no,
        v_actor
      );
    end if;

    if v_paid_cash > 0 then
      insert into public.pos_purchase_payments (
        receipt_id, amount_dong, payment_method, actor_email, note
      ) values (
        v_receipt_id, v_paid_cash, 'CASH', v_actor, 'Thanh toán kèm phiếu nhập (tiền mặt)'
      )
      returning id into v_payment_id;

      perform pos_private.apply_supplier_debt_change(
        v_supplier_id, v_receipt_supplier,
        'PURCHASE_PAYMENT', -v_paid_cash,
        'purchase_payment', v_payment_id,
        'Thanh toán nguồn hàng ' || v_receipt_no || ' (TM)',
        v_actor
      );
    end if;

    if v_paid_transfer > 0 then
      insert into public.pos_purchase_payments (
        receipt_id, amount_dong, payment_method, actor_email, note
      ) values (
        v_receipt_id, v_paid_transfer, 'TRANSFER', v_actor, 'Thanh toán kèm phiếu nhập (chuyển khoản)'
      )
      returning id into v_payment_id;

      perform pos_private.apply_supplier_debt_change(
        v_supplier_id, v_receipt_supplier,
        'PURCHASE_PAYMENT', -v_paid_transfer,
        'purchase_payment', v_payment_id,
        'Thanh toán nguồn hàng ' || v_receipt_no || ' (CK)',
        v_actor
      );
    end if;

    insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
    values (
      v_actor, 'PURCHASE', 'purchase_receipt', v_receipt_id,
      coalesce(nullif(trim(p_reason), ''), 'Nhập hàng'),
      jsonb_build_object(
        'receipt_no', v_receipt_no,
        'total_dong', v_total,
        'paid_dong', v_paid,
        'paid_cash_dong', v_paid_cash,
        'paid_transfer_dong', v_paid_transfer,
        'payment_status', v_pay_status,
        'goods_status', v_goods,
        'document_status', 'COMPLETED',
        'supplier_name', v_receipt_supplier
      )
    );

    v_result := jsonb_build_object(
      'ok', true,
      'receipt_id', v_receipt_id,
      'receipt_no', v_receipt_no,
      'totalDong', v_total,
      'paidDong', v_paid,
      'paidCashDong', v_paid_cash,
      'paidTransferDong', v_paid_transfer,
      'remainingDong', v_remaining,
      'paymentStatus', v_pay_status,
      'goodsStatus', v_goods,
      'documentStatus', 'COMPLETED'
    );
    return pos_private.finish_idempotency(p_idempotency_key, v_result);
  exception when others then
    perform pos_private.clear_pending_idempotency(p_idempotency_key);
    raise;
  end;
end;
$$;

create function public.pos_receive_purchase(
  p_idempotency_key text,
  p_supplier_name text,
  p_reason text,
  p_items jsonb,
  p_paid_dong bigint default null,
  p_payment_method text default 'CASH',
  p_goods_status text default 'RECEIVED',
  p_expected_receive_at date default null,
  p_note text default null,
  p_paid_cash_dong bigint default null,
  p_paid_transfer_dong bigint default null
)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select pos_private.receive_purchase(
    p_idempotency_key, p_supplier_name, p_reason, p_items, p_paid_dong,
    p_payment_method, p_goods_status, p_expected_receive_at, p_note,
    p_paid_cash_dong, p_paid_transfer_dong
  );
$$;

revoke all on function public.pos_receive_purchase(text, text, text, jsonb, bigint, text, text, date, text, bigint, bigint)
  from public, anon;
grant execute on function public.pos_receive_purchase(text, text, text, jsonb, bigint, text, text, date, text, bigint, bigint)
  to authenticated, service_role;

create function public.pos_receive_order_purchase(
  p_idempotency_key text,
  p_supplier_name text,
  p_reason text,
  p_items jsonb,
  p_paid_dong bigint default null,
  p_payment_method text default 'CASH',
  p_goods_status text default 'RECEIVED',
  p_expected_receive_at date default null,
  p_note text default null,
  p_paid_cash_dong bigint default null,
  p_paid_transfer_dong bigint default null
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
as $$
declare
  v_existing jsonb;
  v_item jsonb;
  v_order jsonb;
  v_out jsonb := '[]'::jsonb;
  v_codes jsonb := '[]'::jsonb;
  v_sku uuid;
  v_code text;
  v_weight numeric;
  v_result jsonb;
begin
  perform pos_private.require_admin();

  select k.response into v_existing
  from public.pos_idempotency_keys k
  where k.key = trim(p_idempotency_key);

  if v_existing is not null
     and coalesce(v_existing ->> 'status', '') <> 'pending'
     and v_existing ? 'receipt_id' then
    return v_existing;
  end if;

  if p_items is null or jsonb_typeof(p_items) <> 'array' or jsonb_array_length(p_items) = 0 then
    raise exception 'Danh sách hàng trống' using errcode = '22023';
  end if;

  for v_item in select value from jsonb_array_elements(p_items)
  loop
    v_order := v_item -> 'order_product';
    if v_order is not null and jsonb_typeof(v_order) = 'object' then
      v_weight := nullif(v_item ->> 'weight_chi', '')::numeric;
      select created.sku_id, created.sku_code
      into v_sku, v_code
      from pos_private.create_order_jewelry_sku(
        v_order ->> 'name',
        nullif(v_order ->> 'brand_id', '')::uuid,
        nullif(v_order ->> 'category_id', '')::uuid,
        nullif(v_order ->> 'price_row_id', ''),
        v_order ->> 'price_note',
        coalesce(nullif(v_order ->> 'weight_chi', '')::numeric, v_weight),
        v_order ->> 'sku_prefix',
        coalesce((v_order ->> 'visible')::boolean, false),
        nullif(v_order ->> 'product_type_id', '')::uuid,
        nullif(v_order ->> 'metal_class', '')
      ) as created;

      v_item := (v_item - 'order_product') || jsonb_build_object('sku_id', v_sku);
      v_codes := v_codes || jsonb_build_array(v_code);
    end if;
    v_out := v_out || jsonb_build_array(v_item);
  end loop;

  v_result := pos_private.receive_purchase(
    p_idempotency_key,
    p_supplier_name,
    p_reason,
    v_out,
    p_paid_dong,
    p_payment_method,
    p_goods_status,
    p_expected_receive_at,
    p_note,
    p_paid_cash_dong,
    p_paid_transfer_dong
  );

  return v_result || jsonb_build_object('orderSkus', v_codes);
end;
$$;

revoke all on function public.pos_receive_order_purchase(text, text, text, jsonb, bigint, text, text, date, text, bigint, bigint)
  from public, anon;
grant execute on function public.pos_receive_order_purchase(text, text, text, jsonb, bigint, text, text, date, text, bigint, bigint)
  to authenticated, service_role;

-- Void: payment loop already refunds every pos_purchase_payments row (dual-pay safe).
-- Debt remains receipt-level → existing void ADJUSTMENT path unchanged.
