-- Cursor - invoice-collect-wait-yc-confirm - 26/12/2026
-- P10 §5.4: Flag ON — payment_status / paid / remaining chỉ đổi khi QT/Admin xác nhận YC.
-- Thu tiền trên HĐ không được chốt PAID trước confirm (làm kẹt in HĐ và xác nhận quỹ).
-- Backup: tlkv_backup_20261110._routines__invoice_collect_yc + pos_sales__invoice_collect_yc

create table if not exists tlkv_backup_20261110._routines__invoice_collect_yc as
select n.nspname as schema_name,
       p.proname,
       pg_get_function_identity_arguments(p.oid) as identity_args,
       pg_get_functiondef(p.oid) as definition,
       now() as backed_up_at
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where (n.nspname = 'pos_private' and p.proname in ('collect_sale_payment', 'collect_buy_payment'))
    or (n.nspname = 'public' and p.proname in ('pos_collect_sale_payment', 'pos_collect_buy_payment'));
alter table tlkv_backup_20261110._routines__invoice_collect_yc enable row level security;
revoke all on tlkv_backup_20261110._routines__invoice_collect_yc from anon, authenticated;

create table if not exists tlkv_backup_20261110.pos_sales__invoice_collect_yc as
select s.*
  from public.pos_sales s
 where s.status <> 'VOIDED'
   and s.remaining_dong <= 0
   and s.paid_dong = s.total_dong
   and not exists (select 1 from public.pos_sale_payments p where p.sale_id = s.id)
   and exists (
     select 1 from public.pos_employee_cash_requests r
      where r.source_type = 'sale' and r.source_id = s.id and r.kind = 'THU' and r.status = 'PENDING'
   )
   and not exists (
     select 1 from public.pos_employee_cash_requests r
      where r.source_type = 'sale' and r.source_id = s.id and r.kind = 'THU' and r.status = 'CONFIRMED'
   );
alter table tlkv_backup_20261110.pos_sales__invoice_collect_yc enable row level security;
revoke all on tlkv_backup_20261110.pos_sales__invoice_collect_yc from anon, authenticated;

create or replace function pos_private.collect_sale_payment(
  p_sale_id uuid,
  p_amount_dong bigint,
  p_payment_method text,
  p_note text default null,
  p_idempotency_key text default null,
  p_due_date date default null,
  p_operator_staff_id uuid default null,
  p_receive_account_kind text default null,
  p_receive_account_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_actor text;
  v_cached jsonb;
  v_key text;
  v_sale public.pos_sales%rowtype;
  v_paid bigint;
  v_remaining bigint;
  v_pay_status text;
  v_due date;
  v_payment_id uuid;
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_result jsonb;
  v_receiver uuid;
  v_fund_on boolean := false;
  v_acc_kind text;
  v_acc_note text;
begin
  v_actor := pos_private.require_pos_user();
  v_receiver := pos_private.resolve_operator_staff_id(p_operator_staff_id);
  v_fund_on := pos_private.employee_fund_flag_on();
  v_key := nullif(trim(coalesce(p_idempotency_key, '')), '');
  if v_key is null then v_key := 'collect:' || p_sale_id::text || ':' || gen_random_uuid()::text; end if;
  v_cached := pos_private.begin_idempotency(v_key, 'collect_sale_payment');
  if v_cached is not null then return v_cached; end if;
  begin
    if v_fund_on then
      raise exception 'Khi bật quỹ nhân viên, tiền hóa đơn chỉ được ghi nhận sau khi Quỹ tiền xác nhận YC-THU.'
        using errcode = '22023';
    end if;
    if p_payment_method not in ('CASH', 'TRANSFER', 'CARD') then
      raise exception 'Phương thức thanh toán không hợp lệ' using errcode = '22023';
    end if;
    if p_amount_dong is null or p_amount_dong <= 0 then
      raise exception 'Số tiền thu phải > 0' using errcode = '22023';
    end if;
    select m.kind, m.note into v_acc_kind, v_acc_note
    from pos_private.normalize_receive_account(
      p_payment_method, p_receive_account_kind, p_receive_account_note, true
    ) as m;

    select * into v_sale from public.pos_sales where id = p_sale_id for update;
    perform pos_private.assert_doc_branch(v_sale.branch_id);
    if v_sale.id is null then raise exception 'Không tìm thấy đơn bán' using errcode = 'P0002'; end if;
    if v_sale.status <> 'COMPLETED' then raise exception 'Chỉ thu tiền trên đơn đã hoàn tất' using errcode = '22023'; end if;
    if v_sale.fulfillment_status = 'CANCELLED' then raise exception 'Đơn đã hủy, không thu thêm' using errcode = '22023'; end if;
    if coalesce(v_sale.remaining_dong, 0) <= 0 then raise exception 'Đơn đã thanh toán đủ' using errcode = '22023'; end if;
    if p_amount_dong > v_sale.remaining_dong then
      raise exception 'Số tiền thu vượt số còn lại (% đ)', v_sale.remaining_dong using errcode = '22023';
    end if;
    v_paid := v_sale.paid_dong + p_amount_dong;
    v_remaining := v_sale.total_dong - v_paid;
    v_due := case when v_remaining = 0 then null else coalesce(p_due_date, v_sale.due_date) end;
    if v_remaining > 0 and v_due is null then
      raise exception 'Đơn còn nợ phải có ngày hẹn trả' using errcode = '22023';
    end if;
    v_pay_status := pos_private.derive_sale_payment_status(v_paid, v_sale.total_dong, v_due);

    insert into public.pos_sale_payments (
      sale_id, amount_dong, payment_method, paid_at, actor_email, note,
      idempotency_key, received_by_staff_id, receive_account_kind, receive_account_note
    ) values (
      v_sale.id, p_amount_dong, p_payment_method, now(), v_actor, v_note, v_key, v_receiver,
      v_acc_kind, v_acc_note
    )
    returning id into v_payment_id;

    update public.pos_sales
    set paid_dong = v_paid, remaining_dong = v_remaining, payment_status = v_pay_status, due_date = v_due
    where id = v_sale.id;

    insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
    values (
      v_actor, 'PAYMENT_COLLECT', 'sale', v_sale.id, 'Thu tiền còn lại',
      jsonb_build_object(
        'sale_no', v_sale.sale_no, 'payment_id', v_payment_id, 'amount_dong', p_amount_dong,
        'paid_dong', v_paid, 'remaining_dong', v_remaining, 'payment_status', v_pay_status,
        'due_date', v_due, 'received_by_staff_id', v_receiver,
        'receive_account_kind', v_acc_kind, 'receive_account_note', v_acc_note,
        'fund_request_codes', '[]'::jsonb
      )
    );

    v_result := jsonb_build_object(
      'ok', true, 'sale_id', v_sale.id, 'sale_no', v_sale.sale_no, 'payment_id', v_payment_id,
      'amount_dong', p_amount_dong, 'paid_dong', v_paid, 'remaining_dong', v_remaining,
      'payment_status', v_pay_status, 'due_date', v_due, 'received_by_staff_id', v_receiver,
      'receive_account_kind', v_acc_kind, 'receive_account_note', v_acc_note,
      'fund_request_codes', '[]'::jsonb
    );
    return pos_private.finish_idempotency(v_key, v_result);
  exception when others then
    perform pos_private.clear_pending_idempotency(v_key);
    raise;
  end;
end;
$function$;

create or replace function pos_private.collect_sale_payment(
  p_sale_id uuid,
  p_amount_dong bigint,
  p_payment_method text,
  p_note text default null,
  p_idempotency_key text default null,
  p_due_date date default null
)
returns jsonb
language sql
security definer
set search_path to ''
as $function$
  select pos_private.collect_sale_payment(
    p_sale_id, p_amount_dong, p_payment_method, p_note, p_idempotency_key, p_due_date,
    null::uuid, null::text, null::text
  );
$function$;

create or replace function pos_private.collect_buy_payment(
  p_buy_id uuid,
  p_amount_dong bigint,
  p_payment_method text,
  p_note text default null,
  p_idempotency_key text default null,
  p_due_date date default null,
  p_receive_account_kind text default null,
  p_receive_account_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_actor text;
  v_cached jsonb;
  v_key text;
  v_buy public.pos_buys%rowtype;
  v_paid bigint;
  v_remaining bigint;
  v_pay_status text;
  v_due date;
  v_note text := nullif(trim(coalesce(p_note, '')), '');
  v_result jsonb;
  v_fund_on boolean := false;
  v_fund_codes text[] := array[]::text[];
  v_cust_name text;
  v_cust_cccd text;
  v_staff_id uuid;
  v_staff_name text;
  v_related_gold uuid;
  v_yc_lines jsonb;
  v_yc jsonb;
  v_acc_kind text;
  v_acc_note text;
  v_require_note boolean;
begin
  v_actor := pos_private.require_pos_user();
  v_fund_on := pos_private.employee_fund_flag_on();
  v_key := nullif(trim(coalesce(p_idempotency_key, '')), '');
  if v_key is null then
    v_key := 'buy-collect:' || p_buy_id::text || ':' || gen_random_uuid()::text;
  end if;

  v_cached := pos_private.begin_idempotency(v_key, 'collect_buy_payment');
  if v_cached is not null then return v_cached; end if;

  begin
    if p_payment_method not in ('CASH', 'TRANSFER', 'CARD') then
      raise exception 'Phương thức thanh toán không hợp lệ' using errcode = '22023';
    end if;
    if p_amount_dong is null or p_amount_dong <= 0 then
      raise exception 'Số tiền trả phải > 0' using errcode = '22023';
    end if;

    select * into v_buy from public.pos_buys where id = p_buy_id for update;
    if not found then raise exception 'Phiếu mua không tồn tại' using errcode = 'P0001'; end if;
    if v_buy.status <> 'COMPLETED' then
      raise exception 'Chỉ trả tiền trên phiếu mua đã hoàn tất' using errcode = 'P0001';
    end if;
    if v_buy.remaining_dong <= 0 then raise exception 'Phiếu mua đã trả đủ' using errcode = 'P0001'; end if;
    if p_amount_dong > v_buy.remaining_dong then
      raise exception 'Số tiền trả vượt số còn nợ khách' using errcode = '22023';
    end if;

    v_require_note := nullif(trim(coalesce(v_buy.customer_bank_account_snapshot, '')), '') is null
      and nullif(trim(coalesce(v_buy.customer_bank_holder_snapshot, '')), '') is null;
    select m.kind, m.note into v_acc_kind, v_acc_note
    from pos_private.normalize_receive_account(
      p_payment_method,
      coalesce(p_receive_account_kind, v_buy.receive_account_kind),
      coalesce(p_receive_account_note, v_buy.receive_account_note),
      v_require_note
    ) as m;

    v_paid := v_buy.paid_dong + p_amount_dong;
    v_remaining := v_buy.total_dong - v_paid;
    v_due := case when v_remaining = 0 then null else coalesce(p_due_date, v_buy.due_date) end;
    if v_remaining > 0 and v_due is null then
      raise exception 'Phải có ngày hẹn trả khi còn nợ khách' using errcode = '22023';
    end if;
    v_pay_status := pos_private.derive_sale_payment_status(v_paid, v_buy.total_dong, v_due);

    if v_fund_on then
      v_cust_name := v_buy.customer_name_snapshot;
      v_cust_cccd := v_buy.customer_citizen_id_snapshot;
      if v_buy.customer_id is not null then
        select coalesce(c.name, v_cust_name), coalesce(c.citizen_id, v_cust_cccd)
          into v_cust_name, v_cust_cccd
        from public.pos_customers c where c.id = v_buy.customer_id;
      end if;
      if nullif(trim(coalesce(v_buy.actor_email, '')), '') is not null then
        select s.id, s.full_name into v_staff_id, v_staff_name
        from public.pos_staff s
        where lower(s.email) = lower(v_buy.actor_email) and s.is_active
        limit 1;
        if v_staff_id is not null then
          select a.id into v_related_gold
          from public.pos_employee_gold_accounts a
          where a.kind = 'STAFF' and a.staff_id = v_staff_id and a.is_active
          limit 1;
        end if;
      end if;
      select coalesce(jsonb_agg(jsonb_build_object(
        'name', coalesce(bi.product_name_snapshot, 'Hàng mua'),
        'purity', bi.gold_age,
        'unit', 'chiếc',
        'weight', coalesce(bi.weight_after_chi, bi.weight_chi),
        'unitPriceDong', bi.unit_price_dong,
        'amountDong', bi.total_price_dong
      ) order by bi.id), '[]'::jsonb)
      into v_yc_lines
      from public.pos_buy_items bi
      where bi.buy_id = p_buy_id;

      v_yc := pos_private.employee_cash_request_create(
        'CHI', p_amount_dong, p_payment_method,
        'Chi tiền phiếu mua ' || coalesce(v_buy.buy_no, p_buy_id::text),
        'buy', p_buy_id, v_buy.buy_no,
        v_buy.customer_id, v_cust_name, v_cust_cccd,
        v_staff_id, v_staff_name, v_related_gold,
        coalesce(v_note, 'YC-CHI trả thêm (Flag ON) — không ghi CASH-001'),
        v_yc_lines, v_actor
      );
      if v_yc->>'code' is not null then
        v_fund_codes := array_append(v_fund_codes, v_yc->>'code');
      end if;

      v_result := jsonb_build_object(
        'ok', true,
        'buyId', p_buy_id,
        'buyNo', v_buy.buy_no,
        'paidDong', v_buy.paid_dong,
        'remainingDong', v_buy.remaining_dong,
        'paymentStatus', v_buy.payment_status,
        'dueDate', v_buy.due_date,
        'receiveAccountKind', v_acc_kind,
        'receiveAccountNote', v_acc_note,
        'fundRequestCodes', case when coalesce(array_length(v_fund_codes, 1), 0) > 0 then to_jsonb(v_fund_codes) else '[]'::jsonb end
      );
      return pos_private.finish_idempotency(v_key, v_result);
    end if;

    insert into public.pos_buy_payments (
      buy_id, amount_dong, payment_method, paid_at, actor_email, note, idempotency_key,
      receive_account_kind, receive_account_note
    ) values (
      p_buy_id, p_amount_dong, p_payment_method, now(), v_actor, v_note, v_key,
      v_acc_kind, v_acc_note
    );

    update public.pos_buys
    set
      paid_dong = v_paid,
      remaining_dong = v_remaining,
      payment_status = v_pay_status,
      due_date = v_due
    where id = p_buy_id;

    perform pos_private.upsert_payable_for_buy(p_buy_id);

    v_result := jsonb_build_object(
      'ok', true,
      'buyId', p_buy_id,
      'buyNo', v_buy.buy_no,
      'paidDong', v_paid,
      'remainingDong', v_remaining,
      'paymentStatus', v_pay_status,
      'dueDate', v_due,
      'receiveAccountKind', v_acc_kind,
      'receiveAccountNote', v_acc_note,
      'fundRequestCodes', case when coalesce(array_length(v_fund_codes, 1), 0) > 0 then to_jsonb(v_fund_codes) else '[]'::jsonb end
    );
    return pos_private.finish_idempotency(v_key, v_result);
  exception when others then
    perform pos_private.clear_pending_idempotency(v_key);
    raise;
  end;
end;
$function$;

-- Khôi phục HĐ bị chốt PAID khi YC-THU còn PENDING và chưa có dòng thu / confirm.
-- Tắt trigger công nợ trong lúc sửa: upsert receivable gọi pos_branch_default() và migration không có phiên POS.
alter table public.pos_sales disable trigger pos_sales_sync_receivable;

with stuck as (
  select s.id, s.sale_no, s.branch_id, s.paid_dong, s.remaining_dong, s.payment_status, s.total_dong, s.due_date
    from public.pos_sales s
   where s.status <> 'VOIDED'
     and s.remaining_dong <= 0
     and s.paid_dong = s.total_dong
     and not exists (select 1 from public.pos_sale_payments p where p.sale_id = s.id)
     and exists (
       select 1 from public.pos_employee_cash_requests r
        where r.source_type = 'sale' and r.source_id = s.id and r.kind = 'THU' and r.status = 'PENDING'
     )
     and not exists (
       select 1 from public.pos_employee_cash_requests r
        where r.source_type = 'sale' and r.source_id = s.id and r.kind = 'THU' and r.status = 'CONFIRMED'
     )
     and exists (
       select 1 from public.pos_invoices i
        where i.sale_id = s.id and coalesce(i.status, '') <> 'VOIDED'
     )
),
repaired as (
  update public.pos_sales s
     set paid_dong = 0,
         remaining_dong = s.total_dong,
         payment_status = 'UNPAID'
    from stuck
   where s.id = stuck.id
  returning s.id, s.sale_no, s.branch_id, s.total_dong, s.due_date
),
receivable_fix as (
  update public.pos_receivables r
     set paid_dong = 0,
         remaining_dong = repaired.total_dong,
         status = pos_private.derive_debt_entity_status(0, repaired.total_dong, repaired.due_date),
         closed_at = null,
         updated_at = now()
    from repaired
   where r.sale_id = repaired.id
  returning r.sale_id
)
insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload, branch_id)
select 'migration@tlkv.local',
       'PAYMENT_REPAIR_UNPAID',
       'sale',
       repaired.id,
       'Flag ON: trả HĐ về UNPAID vì YC-THU chưa xác nhận',
       jsonb_build_object(
         'sale_no', repaired.sale_no,
         'total_dong', repaired.total_dong,
         'paid_dong', 0,
         'remaining_dong', repaired.total_dong,
         'payment_status', 'UNPAID'
       ),
       repaired.branch_id
  from repaired;

alter table public.pos_sales enable trigger pos_sales_sync_receivable;
