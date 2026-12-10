-- P10: QV option «Dùng tồn kho của cửa hàng» at create time.
-- When true: sell like Flag-OFF staff — gate/out on store stock only (no custody allocate required).
-- Default false = AS-IS custody hard-gate (P10-04).

-- Snapshot routines (backup schema)
insert into tlkv_backup_20261110._routines (schema_name, proname, args, definition)
select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid), pg_get_functiondef(p.oid)
from pg_proc p
join pg_namespace n on n.oid = p.pronamespace
where (n.nspname, p.proname) in (
  ('public', 'pos_employee_gold_create_staff_account'),
  ('public', 'pos_employee_gold_list_accounts'),
  ('public', 'pos_employee_gold_my_access'),
  ('pos_private', 'employee_sale_confirm_gold')
);

alter table public.pos_employee_gold_accounts
  add column if not exists use_store_inventory boolean not null default false;

comment on column public.pos_employee_gold_accounts.use_store_inventory is
  'P10: true = QV bán theo tồn Kho CH (như NV khi Flag OFF); false = chỉ custody đã cấp.';

create or replace function pos_private.employee_gold_uses_store_inventory(p_account_id uuid)
returns boolean
language sql
stable
security definer
set search_path to 'public'
set row_security to 'off'
as $$
  select coalesce(
    (
      select a.use_store_inventory
      from public.pos_employee_gold_accounts a
      where a.id = p_account_id
    ),
    false
  );
$$;

revoke all on function pos_private.employee_gold_uses_store_inventory(uuid) from public;
grant execute on function pos_private.employee_gold_uses_store_inventory(uuid) to authenticated;
grant execute on function pos_private.employee_gold_uses_store_inventory(uuid) to service_role;

create or replace function public.pos_employee_gold_create_staff_account(
  p_staff_id uuid,
  p_name text default null,
  p_use_store_inventory boolean default false
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $function$
declare
  v_actor text;
  v_staff public.pos_staff%rowtype;
  v_code text;
  v_name text;
  v_id uuid;
  v_use_store boolean := coalesce(p_use_store_inventory, false);
begin
  v_actor := pos_private.require_admin();
  if p_staff_id is null then raise exception 'EMP_GOLD_STAFF_REQUIRED'; end if;
  select * into v_staff from public.pos_staff where id = p_staff_id;
  if not found then raise exception 'EMP_GOLD_STAFF_NOT_FOUND'; end if;
  if not v_staff.is_active then raise exception 'EMP_GOLD_STAFF_INACTIVE'; end if;
  if exists (select 1 from public.pos_employee_gold_accounts where kind = 'STAFF' and staff_id = p_staff_id) then
    raise exception 'EMP_GOLD_STAFF_ALREADY_HAS_ACCOUNT';
  end if;
  v_code := 'QV-' || lpad(nextval('public.pos_employee_gold_account_code_seq')::text, 6, '0');
  v_name := coalesce(nullif(trim(p_name), ''), 'Quỹ vàng ' || v_staff.full_name);
  insert into public.pos_employee_gold_accounts (
    code, name, kind, staff_id, created_by, use_store_inventory
  )
  values (v_code, v_name, 'STAFF', p_staff_id, v_actor, v_use_store)
  returning id into v_id;
  return jsonb_build_object(
    'ok', true,
    'id', v_id,
    'code', v_code,
    'name', v_name,
    'staffId', p_staff_id,
    'useStoreInventory', v_use_store
  );
end;
$function$;

revoke all on function public.pos_employee_gold_create_staff_account(uuid, text, boolean) from public;
grant execute on function public.pos_employee_gold_create_staff_account(uuid, text, boolean) to authenticated;
grant execute on function public.pos_employee_gold_create_staff_account(uuid, text, boolean) to service_role;

-- Keep 2-arg overload for older callers → default false
create or replace function public.pos_employee_gold_create_staff_account(
  p_staff_id uuid,
  p_name text default null
)
returns jsonb
language sql
security definer
set search_path to 'public'
as $$
  select public.pos_employee_gold_create_staff_account(p_staff_id, p_name, false);
$$;

revoke all on function public.pos_employee_gold_create_staff_account(uuid, text) from public;
grant execute on function public.pos_employee_gold_create_staff_account(uuid, text) to authenticated;
grant execute on function public.pos_employee_gold_create_staff_account(uuid, text) to service_role;

create or replace function public.pos_employee_gold_list_accounts()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
set row_security to 'off'
as $function$
declare
  v_email text := public.tlkv_current_email();
  v_is_admin boolean := public.tlkv_is_admin();
  v_staff_id uuid;
  v_items jsonb;
begin
  perform pos_private.require_pos_user();
  if not v_is_admin then
    select s.id into v_staff_id from public.pos_staff s
    where lower(s.email) = lower(v_email) and s.is_active limit 1;
  end if;

  select coalesce(jsonb_agg(row_to_json(t)::jsonb order by t.sort_key, t.code), '[]'::jsonb)
  into v_items
  from (
    select
      a.id, a.code, a.name, a.kind,
      a.staff_id as "staffId",
      s.full_name as "staffName",
      s.email as "staffEmail",
      a.is_active as "isActive",
      a.use_store_inventory as "useStoreInventory",
      a.updated_at as "updatedAt",
      case when a.kind = 'ADMIN_POOL' then 0 else 1 end as sort_key
    from public.pos_employee_gold_accounts a
    left join public.pos_staff s on s.id = a.staff_id
    where a.is_active
      and (v_is_admin or (a.kind = 'STAFF' and a.staff_id = v_staff_id))
  ) t;

  return jsonb_build_object('items', v_items);
end;
$function$;

create or replace function public.pos_employee_gold_my_access()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
set row_security to 'off'
as $function$
declare
  v_email text := public.tlkv_current_email();
  v_is_admin boolean := public.tlkv_is_admin();
  v_staff_id uuid;
  v_account_id uuid;
  v_use_store boolean := false;
begin
  perform pos_private.require_pos_user();
  if v_is_admin then
    return jsonb_build_object(
      'canAccess', true,
      'isAdmin', true,
      'staffAccountId', null,
      'useStoreInventory', false
    );
  end if;
  select s.id into v_staff_id from public.pos_staff s
  where lower(s.email) = lower(v_email) and s.is_active limit 1;
  select a.id, a.use_store_inventory into v_account_id, v_use_store
  from public.pos_employee_gold_accounts a
  where a.kind = 'STAFF' and a.staff_id = v_staff_id and a.is_active
  limit 1;
  return jsonb_build_object(
    'canAccess', v_account_id is not null,
    'isAdmin', false,
    'staffAccountId', v_account_id,
    'useStoreInventory', coalesce(v_use_store, false)
  );
end;
$function$;

create or replace function pos_private.employee_sale_confirm_gold(p_sale_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_actor text;
  v_sale public.pos_sales%rowtype;
  v_inv_no text;
  v_operator uuid;
  v_related_gold uuid;
  v_apply_custody boolean := false;
  v_pending int;
  v_confirmed int;
  v_item record;
  v_gold_stock integer;
  v_is_admin boolean;
  v_my_gold uuid;
begin
  v_actor := pos_private.require_pos_user();
  if not pos_private.employee_fund_flag_on() then
    raise exception 'EMP_FUND_FLAG_OFF' using errcode = '22023';
  end if;

  select * into v_sale from public.pos_sales where id = p_sale_id for update;
  if v_sale.id is null then
    raise exception 'Khong tim thay don ban' using errcode = 'P0002';
  end if;
  if v_sale.status <> 'COMPLETED' then
    raise exception 'Chi xac nhan tra vang tren don da luu' using errcode = '22023';
  end if;
  if v_sale.fulfillment_status = 'DELIVERED' then
    select invoice_no into v_inv_no from public.pos_invoices where sale_id = p_sale_id order by issued_at desc limit 1;
    return jsonb_build_object('ok', true, 'alreadyConfirmed', true, 'saleId', p_sale_id, 'invoiceNo', v_inv_no);
  end if;
  if v_sale.fulfillment_status = 'CANCELLED' then
    raise exception 'Don da huy' using errcode = '22023';
  end if;
  if v_sale.transaction_type <> 'SALE' then
    raise exception 'Xac nhan tra vang P10-03 hien chi ap dung ban ngay (SALE)' using errcode = '22023';
  end if;

  v_is_admin := public.tlkv_is_admin();
  v_my_gold := null;
  begin
    select a.id into v_my_gold
    from public.pos_employee_gold_accounts a
    join public.pos_staff s on s.id = a.staff_id
    where a.kind = 'STAFF' and a.is_active
      and lower(s.email) = lower(v_actor)
    limit 1;
  exception when others then
    v_my_gold := null;
  end;
  if not v_is_admin and v_my_gold is null then
    raise exception 'Chi Quy vang hoac Admin duoc xac nhan tra vang' using errcode = '42501';
  end if;

  select count(*)::int into v_pending
  from public.pos_employee_cash_requests r
  where r.source_type = 'sale' and r.source_id = p_sale_id and r.kind = 'THU' and r.status = 'PENDING';
  if v_pending > 0 then
    raise exception 'Quy tien chua xac nhan du khoan thu (con % YC cho)', v_pending using errcode = '22023';
  end if;

  select count(*)::int into v_confirmed
  from public.pos_employee_cash_requests r
  where r.source_type = 'sale' and r.source_id = p_sale_id and r.kind = 'THU' and r.status = 'CONFIRMED';
  if v_confirmed < 1 and coalesce(v_sale.paid_dong, 0) > 0 then
    raise exception 'Chua co YC thu da xac nhan tu Quy tien' using errcode = '22023';
  end if;

  select invoice_no into v_inv_no from public.pos_invoices where sale_id = p_sale_id order by issued_at desc limit 1;
  v_operator := v_sale.operator_staff_id;
  if v_operator is not null then
    select a.id into v_related_gold
    from public.pos_employee_gold_accounts a
    where a.kind = 'STAFF' and a.staff_id = v_operator and a.is_active
    limit 1;
  end if;

  if v_related_gold is null and v_my_gold is not null then
    v_related_gold := v_my_gold;
  end if;
  if v_my_gold is not null and v_related_gold is null then
    raise exception 'EMP_GOLD_NOT_ALLOCATED: Tai khoan Quỹ vàng chưa được Admin cấp vàng để bán'
      using errcode = '22023';
  end if;

  v_apply_custody := v_related_gold is not null
    and not pos_private.employee_gold_uses_store_inventory(v_related_gold);

  perform s.sku_id
  from public.pos_inventory_stock s
  where s.sku_id in (select si.sku_id from public.pos_sale_items si where si.sale_id = p_sale_id)
  order by s.sku_id
  for update;

  if v_apply_custody then
    perform gs.sku_id
    from public.pos_employee_gold_stock gs
    where gs.account_id = v_related_gold
      and gs.sku_id in (select si.sku_id from public.pos_sale_items si where si.sale_id = p_sale_id)
    for update;
  end if;

  for v_item in
    select si.id as sale_item_id, si.sku_id, si.quantity
    from public.pos_sale_items si
    where si.sale_id = p_sale_id
    order by si.id
  loop
    if v_apply_custody then
      select coalesce(gs.quantity, 0) into v_gold_stock
      from public.pos_employee_gold_stock gs
      where gs.account_id = v_related_gold and gs.sku_id = v_item.sku_id;
      if coalesce(v_gold_stock, 0) < v_item.quantity then
        raise exception
          'EMP_GOLD_INSUFFICIENT_QTY: SKU chưa được cấp đủ (cần %, có %)',
          v_item.quantity, coalesce(v_gold_stock, 0)
          using errcode = '22023';
      end if;
    end if;

    perform pos_private.apply_stock_change(
      v_item.sku_id, - v_item.quantity,
      'SALE', 'Ban hang (xac nhan tra vang)', 'SALE', p_sale_id, v_actor
    );

    if v_apply_custody then
      perform pos_private.employee_gold_post(
        v_related_gold, v_item.sku_id, 'SALE_CUSTODY', 'OUT', v_item.quantity,
        'Tra vang ' || coalesce(v_inv_no, v_sale.sale_no),
        v_actor, now(), null,
        'sale', p_sale_id, coalesce(v_inv_no, v_sale.sale_no),
        'pos_sale_items', v_item.sale_item_id, null
      );
    end if;
  end loop;

  update public.pos_sale_items
  set qty_delivered = quantity, item_status = 'DELIVERED'
  where sale_id = p_sale_id;

  update public.pos_sales
  set fulfillment_status = 'DELIVERED'
  where id = p_sale_id;

  insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
  values (
    v_actor, 'FUND_GOLD_CONFIRM', 'sale', p_sale_id, 'Quy vang xac nhan tra vang',
    jsonb_build_object(
      'sale_no', v_sale.sale_no,
      'invoice_no', v_inv_no,
      'operator_staff_id', v_operator,
      'use_store_inventory', not v_apply_custody and v_related_gold is not null
    )
  );

  return jsonb_build_object(
    'ok', true,
    'alreadyConfirmed', false,
    'saleId', p_sale_id,
    'saleNo', v_sale.sale_no,
    'invoiceNo', v_inv_no,
    'fulfillmentStatus', 'DELIVERED'
  );
end;
$function$;

-- Wrap complete_exchange custody gate + SALE_CUSTODY post with use_store_inventory skip
do $patch$
declare
  def text;
  before_len int;
begin
  select pg_get_functiondef(p.oid) into def
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'pos_private' and p.proname = 'complete_exchange'
  limit 1;
  if def is null then
    raise notice 'complete_exchange missing — skip';
    return;
  end if;
  before_len := length(def);

  def := replace(
    def,
    $old1$if v_related_gold is not null then
      select coalesce(gs.quantity, 0) into v_gold_stock$old1$,
    $new1$if v_related_gold is not null and not pos_private.employee_gold_uses_store_inventory(v_related_gold) then
      select coalesce(gs.quantity, 0) into v_gold_stock$new1$
  );
  def := replace(
    def,
    $old2$if v_related_gold is not null then
    perform gs.sku_id
    from public.pos_employee_gold_stock gs
    where gs.account_id = v_related_gold$old2$,
    $new2$if v_related_gold is not null and not pos_private.employee_gold_uses_store_inventory(v_related_gold) then
    perform gs.sku_id
    from public.pos_employee_gold_stock gs
    where gs.account_id = v_related_gold$new2$
  );
  def := replace(
    def,
    $old3$if v_related_gold is not null then
      perform pos_private.employee_gold_post(
        v_related_gold, v_sku.id, 'SALE_CUSTODY', 'OUT', v_qty,$old3$,
    $new3$if v_related_gold is not null and not pos_private.employee_gold_uses_store_inventory(v_related_gold) then
      perform pos_private.employee_gold_post(
        v_related_gold, v_sku.id, 'SALE_CUSTODY', 'OUT', v_qty,$new3$
  );

  if length(def) = before_len then
    raise notice 'complete_exchange: no custody pattern replaced — review manually';
    return;
  end if;

  insert into tlkv_backup_20261110._routines (schema_name, proname, args, definition)
  select 'pos_private', 'complete_exchange', pg_get_function_identity_arguments(p.oid), pg_get_functiondef(p.oid)
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'pos_private' and p.proname = 'complete_exchange'
  limit 1;

  execute def;
end;
$patch$;
