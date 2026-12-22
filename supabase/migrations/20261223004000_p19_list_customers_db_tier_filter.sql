-- Cursor - p19-customer-tier - 23/12/2026
-- Đẩy bộ lọc hạng (p_investment_tier, p_jewelry_tier) xuống pos_private.list_customers / public.pos_list_customers
-- để lọc và tìm kiếm chạy trên toàn bộ DB (không còn giới hạn 5.000 dòng phía JS), vẫn giữ phân trang nhanh 20 dòng khi mở tab.

-- 1) Snapshot định nghĩa function cũ theo 00-BACKUP-ROLLBACK.md §3
create table if not exists tlkv_backup_20261110._routines__p19_list_customers as
select n.nspname as schema_name,
       p.proname,
       pg_get_function_identity_arguments(p.oid) as identity_args,
       pg_get_functiondef(p.oid) as definition,
       now() as backed_up_at
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
 where (n.nspname = 'pos_private' and p.proname = 'list_customers')
    or (n.nspname = 'public' and p.proname = 'pos_list_customers');

alter table tlkv_backup_20261110._routines__p19_list_customers enable row level security;
revoke all on tlkv_backup_20261110._routines__p19_list_customers from anon, authenticated;

-- 2) Cập nhật pos_private.list_customers (8 tham số, có default cho 2 tham số hạng)
drop function if exists pos_private.list_customers(text, text, text, integer, integer, text);

create or replace function pos_private.list_customers(
  p_query text default ''::text,
  p_group text default null::text,
  p_sort text default 'newest'::text,
  p_limit integer default 8,
  p_offset integer default 0,
  p_activity text default null::text,
  p_investment_tier text default null::text,
  p_jewelry_tier text default null::text
)
returns jsonb
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_q text := lower(trim(coalesce(p_query, '')));
  v_group text := nullif(trim(coalesce(p_group, '')), '');
  v_sort text := coalesce(nullif(trim(p_sort), ''), 'newest');
  v_activity text := nullif(trim(coalesce(p_activity, '')), '');
  v_investment_tier text := nullif(trim(coalesce(p_investment_tier, '')), '');
  v_jewelry_tier text := nullif(trim(coalesce(p_jewelry_tier, '')), '');
  v_limit integer := least(greatest(coalesce(p_limit, 8), 1), 5000);
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
  v_total integer := 0;
  v_items jsonb;
begin
  perform pos_private.require_pos_user();

  if v_group is not null and v_group not in ('RETAIL', 'MEMBER', 'LOYAL', 'VIP') then
    raise exception 'Nhóm khách không hợp lệ' using errcode = '22023';
  end if;
  if v_sort not in ('newest', 'name', 'total') then
    raise exception 'Kiểu sắp xếp không hợp lệ' using errcode = '22023';
  end if;
  if v_activity is not null and v_activity not in ('purchased', 'never') then
    raise exception 'Bộ lọc trạng thái không hợp lệ' using errcode = '22023';
  end if;
  if v_investment_tier is not null and v_investment_tier not in ('NONE', 'INVESTOR', 'GOLD_CARD', 'DIAMOND_CARD') then
    raise exception 'Hạng đầu tư không hợp lệ' using errcode = '22023';
  end if;
  if v_jewelry_tier is not null and v_jewelry_tier not in ('NONE', 'MEMBER', 'DIAMOND_CARD', 'VIP') then
    raise exception 'Hạng trang sức không hợp lệ' using errcode = '22023';
  end if;

  select count(*) into v_total
    from public.pos_customers c
    left join public.pos_customer_tiers t on t.customer_id = c.id
   where not c.is_walk_in
     and (v_group is null or c.customer_group = v_group)
     and (v_investment_tier is null or coalesce(t.investment_tier, 'NONE') = v_investment_tier)
     and (v_jewelry_tier is null or coalesce(t.jewelry_tier, 'NONE') = v_jewelry_tier)
     and (
       v_q = ''
       or lower(c.name) like '%' || v_q || '%'
       or c.phone like '%' || v_q || '%'
       or lower(c.customer_no) like '%' || v_q || '%'
       or lower(coalesce(c.citizen_id, '')) like '%' || v_q || '%'
       or lower(coalesce(c.tax_code, '')) like '%' || v_q || '%'
       or lower(coalesce(c.business_name, '')) like '%' || v_q || '%'
     )
     and (
       v_activity is null
       or (v_activity = 'purchased' and exists (
         select 1 from public.pos_sales s where s.customer_id = c.id and s.status = 'COMPLETED'
       ))
       or (v_activity = 'never' and not exists (
         select 1 from public.pos_sales s where s.customer_id = c.id and s.status = 'COMPLETED'
       ))
     );

  select coalesce(jsonb_agg(ranked.row_json order by ranked.ord), '[]'::jsonb)
    into v_items
    from (
      select pos_private.customer_json(c.id) as row_json,
             row_number() over (
               order by
                 case when v_sort = 'name' then lower(c.name) end asc,
                 case when v_sort = 'total' then (
                   select coalesce(sum(s.total_dong), 0)
                     from public.pos_sales s
                    where s.customer_id = c.id and s.status = 'COMPLETED'
                 ) end desc,
                 case when v_sort = 'newest' then c.created_at end desc,
                 c.name asc
             ) as ord
        from public.pos_customers c
        left join public.pos_customer_tiers t on t.customer_id = c.id
       where not c.is_walk_in
         and (v_group is null or c.customer_group = v_group)
         and (v_investment_tier is null or coalesce(t.investment_tier, 'NONE') = v_investment_tier)
         and (v_jewelry_tier is null or coalesce(t.jewelry_tier, 'NONE') = v_jewelry_tier)
         and (
           v_q = ''
           or lower(c.name) like '%' || v_q || '%'
           or c.phone like '%' || v_q || '%'
           or lower(c.customer_no) like '%' || v_q || '%'
           or lower(coalesce(c.citizen_id, '')) like '%' || v_q || '%'
           or lower(coalesce(c.tax_code, '')) like '%' || v_q || '%'
           or lower(coalesce(c.business_name, '')) like '%' || v_q || '%'
         )
         and (
           v_activity is null
           or (v_activity = 'purchased' and exists (
             select 1 from public.pos_sales s where s.customer_id = c.id and s.status = 'COMPLETED'
           ))
           or (v_activity = 'never' and not exists (
             select 1 from public.pos_sales s where s.customer_id = c.id and s.status = 'COMPLETED'
           ))
         )
    ) ranked
   where ranked.ord > v_offset and ranked.ord <= v_offset + v_limit;

  return jsonb_build_object('items', v_items, 'total', v_total, 'limit', v_limit, 'offset', v_offset);
end;
$function$;

-- 3) Thay public.pos_list_customers bằng bản 8 tham số có default (tránh overload mơ hồ với PostgREST)
drop function if exists public.pos_list_customers(text, text, text, integer, integer, text);

create or replace function public.pos_list_customers(
  p_query text default ''::text,
  p_group text default null::text,
  p_sort text default 'newest'::text,
  p_limit integer default 8,
  p_offset integer default 0,
  p_activity text default null::text,
  p_investment_tier text default null::text,
  p_jewelry_tier text default null::text
)
returns jsonb
language sql
stable
security definer
set search_path to ''
as $function$
  select pos_private.list_customers(
    p_query,
    p_group,
    p_sort,
    p_limit,
    p_offset,
    p_activity,
    p_investment_tier,
    p_jewelry_tier
  );
$function$;

revoke all on function public.pos_list_customers(text, text, text, integer, integer, text, text, text) from public, anon;
grant execute on function public.pos_list_customers(text, text, text, integer, integer, text, text, text) to authenticated, service_role;
