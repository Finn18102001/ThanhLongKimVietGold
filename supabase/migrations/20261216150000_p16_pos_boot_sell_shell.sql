-- P16 plan A: one RPC for POS sell-tab shell (brands + types + held + market prices).
-- No new tables. Wraps existing public RPCs + product_types select.

create or replace function public.pos_boot_sell_shell()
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
    'brands', public.pos_list_brands(),
    'heldOrders', public.pos_list_held_orders(),
    'marketPrices', public.pos_market_gold_class_prices(),
    'productTypes', v_types
  );
end;
$$;

revoke all on function public.pos_boot_sell_shell() from public, anon;
grant execute on function public.pos_boot_sell_shell() to authenticated;
grant execute on function public.pos_boot_sell_shell() to service_role;
