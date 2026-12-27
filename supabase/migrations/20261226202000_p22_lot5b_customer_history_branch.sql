-- P22 lô 5b: lịch sử khách dùng chung hiện tên cơ sở (MB-17).
-- pos_private.get_customer là SECURITY DEFINER nên không bị RLS lô 5 cắt lịch sử cơ sở khác.
-- Không bật multi_branch_ready().
-- Không CREATE TABLE public.

create table if not exists tlkv_backup_20261110._p22m2_function_defs (
  fn text primary key,
  def text not null,
  captured_at timestamptz not null default now()
);
alter table tlkv_backup_20261110._p22m2_function_defs enable row level security;
revoke all on table tlkv_backup_20261110._p22m2_function_defs from public, anon, authenticated;

insert into tlkv_backup_20261110._p22m2_function_defs (fn, def)
values (
  'pos_private.get_customer(uuid)',
  pg_get_functiondef('pos_private.get_customer(uuid)'::regprocedure)
)
on conflict (fn) do nothing;

create or replace function pos_private.get_customer(p_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $$
declare
  v_customer jsonb;
  v_history jsonb;
begin
  perform pos_private.require_pos_user();
  v_customer := pos_private.customer_json(p_id);
  if v_customer is null then
    raise exception 'Không tìm thấy khách hàng' using errcode = 'P0002';
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'activity_id', h.activity_id,
        'activity_kind', h.activity_kind,
        'doc_no', h.doc_no,
        'invoice_id', h.invoice_id,
        'invoice_no', h.doc_no,
        'sale_no', h.sale_no,
        'issued_at', h.issued_at,
        'total_dong', h.total_dong,
        'paid_dong', h.paid_dong,
        'remaining_dong', h.remaining_dong,
        'payment_status', h.payment_status,
        'status', h.status,
        'payment_method', h.payment_method,
        'transaction_type', h.transaction_type,
        'fulfillment_status', h.fulfillment_status,
        'branch_name', h.branch_name
      )
      order by h.issued_at desc
    ),
    '[]'::jsonb
  )
  into v_history
  from (
    select *
    from (
      select
        i.id::text as activity_id,
        'SALE'::text as activity_kind,
        i.invoice_no as doc_no,
        i.id as invoice_id,
        s.sale_no,
        i.issued_at,
        i.total_dong,
        s.paid_dong,
        s.remaining_dong,
        s.payment_status,
        s.status,
        s.payment_method,
        coalesce(s.transaction_type, 'SALE') as transaction_type,
        coalesce(s.fulfillment_status, 'DELIVERED') as fulfillment_status,
        br.name as branch_name
      from public.pos_invoices i
      join public.pos_sales s on s.id = i.sale_id
      left join public.pos_branches br on br.id = i.branch_id
      where i.customer_id = p_id
        and s.status = 'COMPLETED'

      union all

      select
        b.id::text as activity_id,
        'BUY'::text as activity_kind,
        b.buy_no as doc_no,
        null::uuid as invoice_id,
        b.buy_no as sale_no,
        coalesce(b.completed_at, b.created_at) as issued_at,
        b.total_dong,
        b.paid_dong,
        b.remaining_dong,
        b.payment_status,
        b.status,
        b.payment_method,
        'BUY'::text as transaction_type,
        'RECEIVED'::text as fulfillment_status,
        br.name as branch_name
      from public.pos_buys b
      left join public.pos_branches br on br.id = b.branch_id
      where b.customer_id = p_id
        and b.status = 'COMPLETED'
    ) u
    order by u.issued_at desc
    limit 40
  ) h;

  return jsonb_build_object(
    'ok', true,
    'customer', v_customer,
    'history', v_history
  );
end;
$$;
