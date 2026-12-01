-- P13 R3: Khoản thu thêm khi mua vàng/bạc thị trường (mirror pos_sale_charges)
-- Snapshot function before replace (tlkv_backup_20261110)

create table if not exists tlkv_backup_20261110._routines_p13_buy_charges (
  captured_at timestamptz not null default now(),
  schema_name text not null,
  proname text not null,
  identity_args text not null,
  definition text not null
);

insert into tlkv_backup_20261110._routines_p13_buy_charges (schema_name, proname, identity_args, definition)
select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid), pg_get_functiondef(p.oid)
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where (n.nspname, p.proname) in (
  ('pos_private', 'create_buy_intake'),
  ('public', 'pos_create_buy_intake')
);

create table if not exists public.pos_buy_charges (
  id uuid primary key default gen_random_uuid(),
  buy_id uuid not null references public.pos_buys (id) on delete restrict,
  name text not null,
  amount_dong bigint not null,
  reason text,
  created_by text not null,
  created_at timestamptz not null default now(),
  constraint pos_buy_charges_name_check check (length(trim(name)) > 0),
  constraint pos_buy_charges_amount_pos check (amount_dong > 0)
);

create index if not exists pos_buy_charges_buy_idx
  on public.pos_buy_charges (buy_id, created_at);

alter table public.pos_buy_charges enable row level security;

drop policy if exists pos_buy_charges_select on public.pos_buy_charges;
create policy pos_buy_charges_select on public.pos_buy_charges
  for select to authenticated using (true);

revoke all on table public.pos_buy_charges from public;
revoke all on table public.pos_buy_charges from anon;
grant select on table public.pos_buy_charges to authenticated;
grant select, insert, update, delete on table public.pos_buy_charges to service_role;

comment on table public.pos_buy_charges is
  'P13: Khoản thu thêm trên phiếu mua TT. Snapshot. Không dùng khoản âm.';

drop function if exists public.pos_create_buy_intake(
  text, uuid, text, jsonb, text, bigint, date, boolean, text, text, text, text, text
);

drop function if exists pos_private.create_buy_intake(
  text, uuid, text, jsonb, text, bigint, date, boolean, text, text, text
);

CREATE OR REPLACE FUNCTION pos_private.create_buy_intake(p_idempotency_key text, p_customer_id uuid, p_payment_method text, p_items jsonb, p_note text DEFAULT NULL::text, p_paid_dong bigint DEFAULT NULL::bigint, p_due_date date DEFAULT NULL::date, p_approve_price_exception boolean DEFAULT false, p_price_exception_reason text DEFAULT NULL::text, p_bank_account text DEFAULT NULL::text, p_bank_account_holder text DEFAULT NULL::text, p_charges jsonb DEFAULT '[]'::jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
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
        stone_unit_price_dong bigint
      )
    loop
      if v_item.quantity is null or v_item.quantity <= 0 then
        raise exception 'Số lượng mua phải > 0' using errcode = '22023';
      end if;
      if v_item.weight_chi is null or v_item.weight_chi <= 0 then
        raise exception 'Trọng lượng phải > 0' using errcode = '22023';
      end if;
      if v_item.unit_price_dong is null or v_item.unit_price_dong < 0 then
        raise exception 'Giá mua không hợp lệ' using errcode = '22023';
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
      -- BC-3: thành tiền đá = đơn giá đá × số lượng đá. Trọng lượng đá không tham gia tính tiền.
      -- Client cũ (chưa gửi số lượng / đơn giá) vẫn gửi tiền đá / chiếc nhập tay.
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
      v_per_chi := v_item.unit_price_dong;

      if not v_is_market then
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

      v_gold_total := (v_per_chi::numeric * v_item.weight_chi * v_item.quantity)::bigint;
      v_line_total := v_gold_total + v_stone_p * v_item.quantity;
      v_total := v_total + v_line_total;
    end loop;

    -- P13 R3: Khoản thu thêm chỉ khi phiếu có ≥1 dòng vàng/bạc thị trường
    if p_charges is not null and jsonb_typeof(p_charges) = 'array' and jsonb_array_length(p_charges) > 0 then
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

    v_buy_no := 'BUY-' || lpad(nextval('public.pos_buy_seq')::text, 6, '0');

    insert into public.pos_buys (
      buy_no, customer_id, status, workflow_status, payment_method,
      total_dong, paid_dong, remaining_dong, payment_status, due_date,
      intended_paid_dong, note, idempotency_key, actor_email, completed_at, created_at,
      customer_name_snapshot, customer_phone_snapshot, customer_citizen_id_snapshot,
      customer_address_snapshot, customer_bank_account_snapshot, customer_bank_holder_snapshot
    ) values (
      v_buy_no, p_customer_id, 'PROCESSING', 'INTAKE', p_payment_method,
      v_total, 0, v_total, 'UNPAID', v_due,
      v_intended, v_note, trim(p_idempotency_key), v_actor, null, now(),
      v_customer.name, v_customer.phone, v_customer.citizen_id,
      v_customer.address, v_bank, v_holder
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
        stone_unit_price_dong bigint
      )
    loop
      v_is_market := coalesce(v_item.is_market_gold, false);
      v_per_chi := v_item.unit_price_dong;
      v_stone_w := coalesce(v_item.stone_weight_chi, 0);
      v_stone_q := coalesce(v_item.stone_quantity, 0);
      v_stone_u := coalesce(v_item.stone_unit_price_dong, 0);
      if v_item.stone_quantity is null and v_item.stone_unit_price_dong is null then
        v_stone_p := coalesce(v_item.stone_price_dong, 0);
      else
        v_stone_p := v_stone_u * v_stone_q;
      end if;
      v_gold_total := (v_per_chi::numeric * v_item.weight_chi * v_item.quantity)::bigint;
      v_line_total := v_gold_total + v_stone_p * v_item.quantity;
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
      else
        v_sku_id := v_item.sku_id;
        v_ref := v_item.reference_price_dong_per_chi;
        v_diff := v_per_chi - v_ref;
        v_exception := abs(v_diff) > 300000;
        select name into v_name from public.pos_skus where id = v_sku_id and is_active;
        if v_name is null then
          raise exception 'SKU không tồn tại hoặc đã ngừng' using errcode = 'P0001';
        end if;
        insert into public.pos_inventory_stock (sku_id, quantity, updated_at)
        values (v_sku_id, 0, now())
        on conflict (sku_id) do nothing;
      end if;

      select s.brand_id, b.name into v_brand_id, v_brand_name
      from public.pos_skus s
      left join public.brands b on b.id = s.brand_id
      where s.id = v_sku_id;

      if v_brand_name is null and v_is_market then
        v_brand_name := 'Vàng thị trường';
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

    insert into public.pos_audit_log (actor_email, action, entity_type, entity_id, reason, payload)
    values (
      v_actor, 'BUY_INTAKE', 'buy', v_buy_id,
      'Tiếp nhận mua vàng ' || v_buy_no,
      jsonb_build_object(
        'buy_no', v_buy_no,
        'total_dong', v_total,
        'charges_dong', v_charges_total,
        'intended_paid_dong', v_intended,
        'workflow_status', 'INTAKE'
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
  p_charges jsonb default '[]'::jsonb
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $fn$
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
    p_charges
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
$fn$;

revoke all on function public.pos_create_buy_intake(
  text, uuid, text, jsonb, text, bigint, date, boolean, text, text, text, text, text, jsonb
) from public, anon;
grant execute on function public.pos_create_buy_intake(
  text, uuid, text, jsonb, text, bigint, date, boolean, text, text, text, text, text, jsonb
) to authenticated, service_role;
