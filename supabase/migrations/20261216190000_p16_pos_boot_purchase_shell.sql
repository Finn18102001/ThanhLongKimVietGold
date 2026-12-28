-- P16 plan A (purchase): one RPC for Mua-vào shell (market refs + prices + product types).
-- No new tables. Wraps existing public RPCs + product_types select (same shape as sell shell types).

create or replace function public.pos_boot_purchase_shell()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_types jsonb;
begin
  perform pos_private.require_pos_user();

  select coalesce(
    jsonb_agg(
      jsonb_build_object('id', t.id, 'name', t.name)
      order by t.sort_order nulls last, t.name
    ),
    '[]'::jsonb
  )
  into v_types
  from public.product_types t
  where t.is_active = true;

  return jsonb_build_object(
    'marketRefs', public.pos_list_market_gold_refs(),
    'marketPrices', public.pos_market_gold_class_prices(),
    'productTypes', v_types
  );
end;
$$;

revoke all on function public.pos_boot_purchase_shell() from public, anon;
grant execute on function public.pos_boot_purchase_shell() to authenticated;
grant execute on function public.pos_boot_purchase_shell() to service_role;
