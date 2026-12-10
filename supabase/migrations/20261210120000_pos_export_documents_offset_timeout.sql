-- Invoice CSV «Tất cả (tối đa 5000)» timed out (statement_timeout) on one RPC call.
-- 1) LOCAL statement_timeout 120s per call (chunk-safe)
-- 2) p_offset so app can page export in ~400-doc chunks

do $patch$
declare
  def text;
begin
  select pg_get_functiondef(p.oid) into def
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public'
    and p.proname = 'pos_export_documents'
    and pg_get_function_identity_arguments(p.oid) =
      'p_document_type text, p_payment_status text, p_from date, p_to date, p_q text, p_limit integer, p_payment_method text, p_receive_account_kind text';

  if def is null then
    raise exception 'pos_export_documents (8-arg) not found';
  end if;

  -- Widen signature with p_offset
  def := replace(
    def,
    'CREATE OR REPLACE FUNCTION public.pos_export_documents(p_document_type text DEFAULT NULL::text, p_payment_status text DEFAULT NULL::text, p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date, p_q text DEFAULT NULL::text, p_limit integer DEFAULT 50, p_payment_method text DEFAULT NULL::text, p_receive_account_kind text DEFAULT NULL::text)',
    'CREATE OR REPLACE FUNCTION public.pos_export_documents(p_document_type text DEFAULT NULL::text, p_payment_status text DEFAULT NULL::text, p_from date DEFAULT NULL::date, p_to date DEFAULT NULL::date, p_q text DEFAULT NULL::text, p_limit integer DEFAULT 50, p_payment_method text DEFAULT NULL::text, p_receive_account_kind text DEFAULT NULL::text, p_offset integer DEFAULT 0)'
  );

  -- Cap positive limits at 5000 (match UI); keep 0/null => 5000
  def := replace(
    def,
    $d$
  v_doc_limit int := case
    when p_limit is null or p_limit <= 0 then 5000
    else least(greatest(p_limit, 1), 2000)
  end;
  v_result jsonb;
  v_method text := nullif(upper(trim(coalesce(p_payment_method, ''))), '');
  v_kind text := nullif(upper(trim(coalesce(p_receive_account_kind, ''))), '');
begin
  perform pos_private.require_pos_user();
$d$,
    $d$
  v_doc_limit int := case
    when p_limit is null or p_limit <= 0 then 5000
    else least(greatest(p_limit, 1), 5000)
  end;
  v_offset int := greatest(coalesce(p_offset, 0), 0);
  v_result jsonb;
  v_method text := nullif(upper(trim(coalesce(p_payment_method, ''))), '');
  v_kind text := nullif(upper(trim(coalesce(p_receive_account_kind, ''))), '');
begin
  -- Heavy CSV export: allow up to 120s for this statement only
  perform set_config('statement_timeout', '120s', true);
  perform pos_private.require_pos_user();
$d$
  );

  if position('v_offset int :=' in def) = 0 then
    raise exception 'pos_export_documents patch failed: declare/begin block not matched';
  end if;

  def := replace(
    def,
    'order by d.issued_at desc, d.document_no
    limit v_doc_limit',
    'order by d.issued_at desc, d.document_no
    limit v_doc_limit offset v_offset'
  );

  def := replace(
    def,
    '''offset'', 0',
    '''offset'', v_offset'
  );

  -- Drop old 8-arg overload before creating 9-arg
  drop function if exists public.pos_export_documents(text, text, date, date, text, integer, text, text);

  execute def;

  revoke all on function public.pos_export_documents(text, text, date, date, text, integer, text, text, integer) from public;
  grant execute on function public.pos_export_documents(text, text, date, date, text, integer, text, text, integer) to authenticated;
  grant execute on function public.pos_export_documents(text, text, date, date, text, integer, text, text, integer) to service_role;
end;
$patch$;
