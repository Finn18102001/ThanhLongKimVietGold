-- TEMPORARY: melt confirm does not require PURITY_TEST upload (customer: re-enable later).
-- Snapshot: tlkv_backup_20261110._routines pos_confirm_buy_melt before this change.
-- UI already says optional; BE still raised — align BE.

CREATE OR REPLACE FUNCTION public.pos_confirm_buy_melt(p_buy_id uuid, p_agree boolean, p_idempotency_key text, p_payment_method text DEFAULT NULL::text, p_paid_dong bigint DEFAULT NULL::bigint, p_due_date date DEFAULT NULL::date)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare
  v_actor text;
  v_cached jsonb;
  v_buy public.pos_buys%rowtype;
  v_paid bigint;
  v_remaining bigint;
  v_due date;
  v_method text;
  v_total bigint;
  v_old_total bigint;
  v_old_intended bigint;
begin
  v_actor := pos_private.require_pos_user();
  v_cached := pos_private.begin_idempotency(p_idempotency_key, 'confirm_buy_melt');
  if v_cached is not null then return v_cached; end if;

  begin
    select * into v_buy from public.pos_buys where id = p_buy_id for update;
    if not found then raise exception 'Phiếu mua không tồn tại' using errcode = 'P0001'; end if;
    if v_buy.status <> 'PROCESSING' then
      raise exception 'Giao dịch không còn đang xử lý' using errcode = 'P0001';
    end if;
    if v_buy.workflow_status not in ('AWAITING_CONFIRM', 'WEIGHT_ENTERED') then
      raise exception 'Chưa tới bước xác nhận khách' using errcode = 'P0001';
    end if;

    if not coalesce(p_agree, false) then
      update public.pos_buys
      set status = 'CANCELLED', workflow_status = 'CANCELLED'
      where id = v_buy.id;

      insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
      values (v_actor, 'BUY_MELT_CANCEL', 'buy', v_buy.id,
        'Khách không đồng ý — hủy ' || v_buy.buy_no, '{}'::jsonb);

      return pos_private.finish_idempotency(p_idempotency_key, jsonb_build_object(
        'ok', true, 'buyId', v_buy.id, 'status', 'CANCELLED', 'workflowStatus', 'CANCELLED'
      ));
    end if;

    if exists (
      select 1 from public.pos_buy_items
      where buy_id = v_buy.id and (weight_after_chi is null or weight_after_chi <= 0)
    ) then
      raise exception 'Thiếu khối lượng sau nấu trên một hoặc nhiều dòng' using errcode = '22023';
    end if;

    -- TEMPORARY 2026-11-29: purity upload NOT required before agree; re-enable later.
    -- Original: raise if missing PURITY_TEST when not skip_melt.
    null;

    v_old_total := v_buy.total_dong;
    v_old_intended := v_buy.intended_paid_dong;

    select coalesce(sum(total_price_dong), 0) into v_total
    from public.pos_buy_items where buy_id = v_buy.id;

    if v_total <> v_buy.total_dong then
      update public.pos_buys
      set total_dong = v_total,
          remaining_dong = v_total - paid_dong,
          intended_paid_dong = case
            when v_old_intended is null or v_old_intended = v_old_total then v_total
            else least(coalesce(v_old_intended, v_total), v_total)
          end
      where id = v_buy.id
      returning * into v_buy;
    elsif v_old_intended is not null
      and v_old_intended < v_buy.total_dong
      and v_old_intended > 0
      and p_paid_dong is null
      and p_due_date is null
      and v_buy.due_date is null
    then
      if exists (
        select 1 from public.pos_audit_log a
        where a.entity_id = v_buy.id and a.action = 'BUY_MELT_WEIGHT'
      ) then
        update public.pos_buys
        set intended_paid_dong = total_dong
        where id = v_buy.id
        returning * into v_buy;
      end if;
    end if;

    v_method := coalesce(nullif(trim(p_payment_method), ''), v_buy.payment_method);
    if v_method not in ('CASH', 'TRANSFER', 'CARD') then
      raise exception 'Phương thức thanh toán không hợp lệ' using errcode = '22023';
    end if;

    if p_paid_dong is not null then
      v_paid := p_paid_dong;
    else
      v_paid := coalesce(v_buy.intended_paid_dong, v_buy.total_dong);
    end if;

    if v_paid < 0 or v_paid > v_buy.total_dong then
      raise exception 'Số tiền đã trả không hợp lệ' using errcode = '22023';
    end if;
    v_remaining := v_buy.total_dong - v_paid;
    v_due := case when v_remaining = 0 then null else coalesce(p_due_date, v_buy.due_date) end;
    if v_remaining > 0 and v_due is null then
      raise exception 'Phải có ngày hẹn trả khi chưa trả đủ' using errcode = '22023';
    end if;

    update public.pos_buys
    set
      workflow_status = 'INVOICE_ISSUED',
      payment_method = v_method,
      intended_paid_dong = v_paid,
      remaining_dong = v_buy.total_dong - paid_dong,
      due_date = v_due
    where id = v_buy.id;

    insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
    values (
      v_actor, 'BUY_INVOICE_ISSUED', 'buy', v_buy.id,
      'Khách đồng ý — tạo hóa đơn mua ' || v_buy.buy_no,
      jsonb_build_object(
        'buy_no', v_buy.buy_no,
        'intended_paid_dong', v_paid,
        'payment_method', v_method,
        'skip_melt', coalesce(v_buy.skip_melt, false)
      )
    );

    return pos_private.finish_idempotency(p_idempotency_key, jsonb_build_object(
      'ok', true,
      'buyId', v_buy.id,
      'buyNo', v_buy.buy_no,
      'status', 'PROCESSING',
      'workflowStatus', 'INVOICE_ISSUED',
      'intendedPaidDong', v_paid
    ));
  exception when others then
    perform pos_private.clear_pending_idempotency(p_idempotency_key);
    raise;
  end;
end;
$function$;

comment on function public.pos_confirm_buy_melt(uuid, boolean, text, text, bigint, date) is
  'Confirm buy melt agree/reject. TEMP 2026-11-29: PURITY_TEST upload not required before agree.';
