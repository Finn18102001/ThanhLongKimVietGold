-- P24: chuyển giữa quỹ vàng chính/phụ phải qua CTQV (bên nhận xác nhận).
-- CTCV cũ vẫn dùng cho tài khoản quỹ vàng không thuộc chính/phụ.

create or replace function public.pos_employee_gold_transfer(
  p_from_account_id uuid,
  p_to_account_id uuid,
  p_sku_id uuid,
  p_quantity integer,
  p_content text
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $$
declare
  v_email text;
  v_from public.pos_employee_gold_accounts%rowtype;
  v_to public.pos_employee_gold_accounts%rowtype;
  v_code text;
  v_id uuid;
  v_group uuid := gen_random_uuid();
  v_content text;
  v_ledger_from uuid;
  v_ledger_to uuid;
  v_source_a uuid;
  v_source_b uuid;
begin
  perform pos_private.require_pos_user();
  v_email := public.tlkv_current_email();
  if p_quantity is null or p_quantity <= 0 then raise exception 'EMP_GOLD_QTY_INVALID'; end if;
  if p_from_account_id = p_to_account_id then raise exception 'EMP_GOLD_TRANSFER_SAME_ACCOUNT'; end if;
  v_content := nullif(trim(coalesce(p_content, '')), '');
  if v_content is null then raise exception 'EMP_GOLD_CONTENT_REQUIRED'; end if;

  select * into v_from from public.pos_employee_gold_accounts where id = p_from_account_id for update;
  select * into v_to from public.pos_employee_gold_accounts where id = p_to_account_id for update;
  if v_from.id is null or v_to.id is null or v_from.kind <> 'STAFF' or v_to.kind <> 'STAFF'
     or not v_from.is_active or not v_to.is_active then
    raise exception 'EMP_GOLD_TRANSFER_ACCOUNT_INVALID';
  end if;
  if v_from.fund_role is not null and v_to.fund_role is not null then
    raise exception 'Chuyển vàng giữa quỹ chính và quỹ phụ dùng phiếu CTQV, bên nhận xác nhận.'
      using errcode = 'P0001';
  end if;
  if not pos_private.employee_gold_owns_account(p_from_account_id) then
    raise exception 'Forbidden' using errcode = '42501';
  end if;

  v_code := 'CTCV-' || lpad(nextval('public.pos_employee_gold_transfer_code_seq')::text, 6, '0');
  v_source_a := ('00000000-0000-4000-8000-' || substr(md5('emp-gold-xfer-from:' || v_group::text), 1, 12))::uuid;
  v_source_b := ('00000000-0000-4000-8000-' || substr(md5('emp-gold-xfer-to:' || v_group::text), 1, 12))::uuid;

  v_ledger_from := pos_private.employee_gold_post(
    p_from_account_id, p_sku_id, 'TRANSFER', 'OUT', p_quantity,
    'Chuyển vàng ' || v_code || ' · ' || v_content, v_email, now(), null,
    'employee_gold_transfer', null, v_code, 'emp_gold_transfer', v_source_a, v_group
  );
  v_ledger_to := pos_private.employee_gold_post(
    p_to_account_id, p_sku_id, 'TRANSFER', 'IN', p_quantity,
    'Chuyển vàng ' || v_code || ' · ' || v_content, v_email, now(), null,
    'employee_gold_transfer', null, v_code, 'emp_gold_transfer', v_source_b, v_group
  );

  insert into public.pos_employee_gold_transfers (
    code, from_account_id, to_account_id, sku_id, quantity, content, transfer_group_id, created_by_email
  ) values (
    v_code, p_from_account_id, p_to_account_id, p_sku_id, p_quantity, v_content, v_group, v_email
  )
  returning id into v_id;

  update public.pos_employee_gold_ledger
  set reference_id = v_id
  where id in (v_ledger_from, v_ledger_to);

  return jsonb_build_object(
    'ok', true, 'id', v_id, 'code', v_code, 'transferGroupId', v_group,
    'fromLedgerId', v_ledger_from, 'toLedgerId', v_ledger_to
  );
end;
$$;

revoke all on function public.pos_employee_gold_transfer(uuid, uuid, uuid, integer, text) from public, anon;
grant execute on function public.pos_employee_gold_transfer(uuid, uuid, uuid, integer, text) to authenticated, service_role;
