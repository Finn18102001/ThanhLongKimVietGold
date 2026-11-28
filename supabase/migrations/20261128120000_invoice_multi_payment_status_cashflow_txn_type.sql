-- Multi-select Trạng thái TT (comma-separated) on list/export + txn type on deposit/withdraw.
-- Snapshot note: routines before change live in tlkv_backup_20261110._routines (baseline).

-- 1) Matcher: null/blank = all; supports "PAID,VOIDED" etc.
create or replace function pos_private.document_payment_status_matches(
  p_filter text,
  p_payment_status text,
  p_is_voided boolean
)
returns boolean
language sql
immutable
as $$
  select case
    when p_filter is null or btrim(p_filter) = '' then true
    else exists (
      select 1
      from unnest(
        string_to_array(replace(upper(btrim(p_filter)), ' ', ''), ',')
      ) as s(code)
      where code in ('UNPAID', 'PARTIALLY_PAID', 'PAID', 'OVERDUE', 'VOIDED')
        and (
          (code = 'VOIDED' and coalesce(p_is_voided, false))
          or (
            code <> 'VOIDED'
            and not coalesce(p_is_voided, false)
            and p_payment_status = code
          )
        )
    )
  end;
$$;

revoke all on function pos_private.document_payment_status_matches(text, text, boolean) from public;
grant execute on function pos_private.document_payment_status_matches(text, text, boolean) to authenticated, service_role;

-- 2) Patch pos_list_documents + pos_export_documents via replace on validation + CASE blocks
do $migrate$
declare
  def text;
  old_validate text := $v$
  if p_payment_status is not null and p_payment_status not in (
    'UNPAID', 'PARTIALLY_PAID', 'PAID', 'OVERDUE', 'VOIDED'
  ) then
    raise exception 'Trang thai thanh toan khong hop le' using errcode = '22023';
  end if;
$v$;
  new_validate text := $v$
  if p_payment_status is not null and btrim(p_payment_status) <> '' then
    if exists (
      select 1
      from unnest(string_to_array(replace(upper(btrim(p_payment_status)), ' ', ''), ',')) as s(code)
      where code is distinct from ''
        and code not in ('UNPAID', 'PARTIALLY_PAID', 'PAID', 'OVERDUE', 'VOIDED')
    ) then
      raise exception 'Trang thai thanh toan khong hop le' using errcode = '22023';
    end if;
  end if;
$v$;
  sale_old text := $c$
        case
          when p_payment_status = 'VOIDED' then
            (i.status = 'VOIDED' or i.voided_at is not null or s.status = 'VOIDED')
          when p_payment_status is null then true
          else
            s.payment_status = p_payment_status
            and i.status is distinct from 'VOIDED'
            and i.voided_at is null
            and s.status is distinct from 'VOIDED'
        end
$c$;
  sale_new text := $c$
        pos_private.document_payment_status_matches(
          p_payment_status,
          s.payment_status,
          (i.status = 'VOIDED' or i.voided_at is not null or s.status = 'VOIDED')
        )
$c$;
  buy_old text := $c$
        case
          when p_payment_status = 'VOIDED' then
            (b.status = 'VOIDED' or b.voided_at is not null)
          when p_payment_status is null then true
          else
            b.payment_status = p_payment_status
            and b.status is distinct from 'VOIDED'
            and b.voided_at is null
        end
$c$;
  buy_new text := $c$
        pos_private.document_payment_status_matches(
          p_payment_status,
          b.payment_status,
          (b.status = 'VOIDED' or b.voided_at is not null)
        )
$c$;
  receipt_old text := $c$
        case
          when p_payment_status = 'VOIDED' then
            (
              r.document_status = 'CANCELLED'
              or coalesce(r.status, '') = 'CANCELLED'
              or r.voided_at is not null
            )
          when p_payment_status is null then true
          else
            r.payment_status = p_payment_status
            and r.document_status is distinct from 'CANCELLED'
            and coalesce(r.status, '') is distinct from 'CANCELLED'
            and r.voided_at is null
        end
$c$;
  receipt_new text := $c$
        pos_private.document_payment_status_matches(
          p_payment_status,
          r.payment_status,
          (
            r.document_status = 'CANCELLED'
            or coalesce(r.status, '') = 'CANCELLED'
            or r.voided_at is not null
          )
        )
$c$;
begin
  -- list
  select pg_get_functiondef(p.oid) into def
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'pos_list_documents'
    and pg_get_function_identity_arguments(p.oid) =
      'p_document_type text, p_payment_status text, p_from date, p_to date, p_q text, p_limit integer, p_offset integer, p_payment_method text, p_receive_account_kind text';
  if def is null then
    raise exception 'pos_list_documents (kind filter signature) not found';
  end if;
  if position(old_validate in def) = 0 then
    raise exception 'pos_list_documents: payment_status validate block not found';
  end if;
  def := replace(def, old_validate, new_validate);
  if position(sale_old in def) = 0 then
    raise exception 'pos_list_documents: sale payment CASE not found';
  end if;
  def := replace(def, sale_old, sale_new);
  if position(buy_old in def) = 0 then
    raise exception 'pos_list_documents: buy payment CASE not found';
  end if;
  def := replace(def, buy_old, buy_new);
  if position(receipt_old in def) = 0 then
    raise exception 'pos_list_documents: receipt payment CASE not found';
  end if;
  def := replace(def, receipt_old, receipt_new);
  execute def;

  -- export
  def := null;
  select pg_get_functiondef(p.oid) into def
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'pos_export_documents'
    and pg_get_function_identity_arguments(p.oid) =
      'p_document_type text, p_payment_status text, p_from date, p_to date, p_q text, p_limit integer, p_payment_method text, p_receive_account_kind text';
  if def is null then
    raise exception 'pos_export_documents (kind filter signature) not found';
  end if;
  if position(old_validate in def) = 0 then
    raise exception 'pos_export_documents: payment_status validate block not found';
  end if;
  def := replace(def, old_validate, new_validate);
  if position(sale_old in def) = 0 then
    raise exception 'pos_export_documents: sale payment CASE not found';
  end if;
  def := replace(def, sale_old, sale_new);
  if position(buy_old in def) = 0 then
    raise exception 'pos_export_documents: buy payment CASE not found';
  end if;
  def := replace(def, buy_old, buy_new);
  if position(receipt_old in def) = 0 then
    raise exception 'pos_export_documents: receipt payment CASE not found';
  end if;
  def := replace(def, receipt_old, receipt_new);
  execute def;
end;
$migrate$;

-- 3) Deposit / withdraw: optional txn type (defaults preserve AS-IS)
drop function if exists public.pos_cashflow_deposit(text, uuid, bigint, text);
create or replace function public.pos_cashflow_deposit(
  p_idempotency_key text,
  p_account_id uuid,
  p_amount_dong bigint,
  p_content text,
  p_txn_type text default 'OTHER_INCOME'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor text;
  v_id uuid;
  v_source uuid;
  v_txn text := upper(trim(coalesce(p_txn_type, 'OTHER_INCOME')));
begin
  perform pos_private.require_admin();
  v_actor := coalesce(auth.jwt() ->> 'email', 'admin');

  if p_amount_dong is null or p_amount_dong <= 0 then
    raise exception 'CASHFLOW_AMOUNT_INVALID';
  end if;
  if v_txn not in ('OTHER_INCOME', 'RECEIVABLE_COLLECTION') then
    raise exception 'CASHFLOW_TXN_TYPE_INVALID' using errcode = '22023';
  end if;

  v_source := (
    '00000000-0000-4000-8000-' || substr(md5('deposit:' || coalesce(p_idempotency_key, gen_random_uuid()::text)), 1, 12)
  )::uuid;

  v_id := pos_private.cash_post(
    p_account_id, v_txn, 'IN', p_amount_dong,
    coalesce(nullif(trim(p_content), ''), case when v_txn = 'RECEIVABLE_COLLECTION' then 'Thu công nợ' else 'Thu khác' end),
    v_actor, now(), 'manual', null, null,
    'manual_deposit', v_source, null
  );

  return jsonb_build_object('ok', true, 'ledgerId', v_id, 'txnType', v_txn);
end;
$$;

drop function if exists public.pos_cashflow_withdraw(text, uuid, bigint, text);
create or replace function public.pos_cashflow_withdraw(
  p_idempotency_key text,
  p_account_id uuid,
  p_amount_dong bigint,
  p_content text,
  p_txn_type text default 'OTHER_EXPENSE'
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_actor text;
  v_id uuid;
  v_source uuid;
  v_txn text := upper(trim(coalesce(p_txn_type, 'OTHER_EXPENSE')));
begin
  perform pos_private.require_admin();
  v_actor := coalesce(auth.jwt() ->> 'email', 'admin');

  if p_amount_dong is null or p_amount_dong <= 0 then
    raise exception 'CASHFLOW_AMOUNT_INVALID';
  end if;
  if v_txn not in ('OTHER_EXPENSE', 'PAYABLE_PAYMENT') then
    raise exception 'CASHFLOW_TXN_TYPE_INVALID' using errcode = '22023';
  end if;

  v_source := (
    '00000000-0000-4000-8000-' || substr(md5('withdraw:' || coalesce(p_idempotency_key, gen_random_uuid()::text)), 1, 12)
  )::uuid;

  v_id := pos_private.cash_post(
    p_account_id, v_txn, 'OUT', p_amount_dong,
    coalesce(nullif(trim(p_content), ''), case when v_txn = 'PAYABLE_PAYMENT' then 'Chi trả nợ' else 'Chi khác' end),
    v_actor, now(), 'manual', null, null,
    'manual_withdraw', v_source, null
  );

  return jsonb_build_object('ok', true, 'ledgerId', v_id, 'txnType', v_txn);
end;
$$;

revoke all on function public.pos_cashflow_deposit(text, uuid, bigint, text, text) from public, anon;
revoke all on function public.pos_cashflow_withdraw(text, uuid, bigint, text, text) from public, anon;
grant execute on function public.pos_cashflow_deposit(text, uuid, bigint, text, text) to authenticated, service_role;
grant execute on function public.pos_cashflow_withdraw(text, uuid, bigint, text, text) to authenticated, service_role;
