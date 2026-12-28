-- P9 Phase 2: Silver manual sell SoT on SKU (S2 + S2a) — schema + writer.
-- Sale path: 20261124220100_p9_silver_manual_sell_sale_path.sql
-- manual_sell_dong = absolute unit price / piece (all-in). No backfill.

do $snap$
begin
  create table if not exists tlkv_backup_20261110._routines_p9_silver_manual_sell (
    schema_name text not null,
    proname text not null,
    identity_args text not null,
    definition text not null,
    snapped_at timestamptz not null default now(),
    primary key (schema_name, proname, identity_args, snapped_at)
  );

  insert into tlkv_backup_20261110._routines_p9_silver_manual_sell (
    schema_name, proname, identity_args, definition
  )
  select n.nspname, p.proname, pg_get_function_identity_arguments(p.oid), pg_get_functiondef(p.oid)
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where (n.nspname = 'pos_private' and p.proname in ('compute_gold_unit', 'complete_sale'))
     or (n.nspname = 'public' and p.proname = 'pos_set_sku_sell_pricing');

  create table if not exists tlkv_backup_20261110.pos_skus_columns_before_p9_silver as
  select *
  from information_schema.columns
  where table_schema = 'public' and table_name = 'pos_skus';
exception
  when duplicate_table then null;
end
$snap$;

alter table public.pos_skus
  add column if not exists manual_sell_dong bigint,
  add column if not exists receive_metal_kind text;

alter table public.pos_skus
  drop constraint if exists pos_skus_manual_sell_dong_chk;

alter table public.pos_skus
  add constraint pos_skus_manual_sell_dong_chk
  check (manual_sell_dong is null or manual_sell_dong > 0);

alter table public.pos_skus
  drop constraint if exists pos_skus_receive_metal_kind_chk;

alter table public.pos_skus
  add constraint pos_skus_receive_metal_kind_chk
  check (
    receive_metal_kind is null
    or receive_metal_kind in ('GOLD', 'SILVER')
  );

comment on column public.pos_skus.manual_sell_dong is
  'P9: absolute sell unit price (dong/piece) for SILVER. All-in; not board/HESO/labor.';
comment on column public.pos_skus.receive_metal_kind is
  'P9: GOLD|SILVER set at receive/CRUD. Null = legacy (no auto silver rules).';

grant select, insert, update, delete on public.pos_skus to authenticated;
grant select, insert, update, delete on public.pos_skus to service_role;

create or replace function public.pos_set_sku_manual_sell(
  p_sku_id uuid,
  p_receive_metal_kind text,
  p_manual_sell_dong bigint default null
)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare
  v_kind text := upper(nullif(trim(coalesce(p_receive_metal_kind, '')), ''));
begin
  if p_sku_id is null then
    raise exception 'Thiếu sku_id' using errcode = 'P0001';
  end if;

  if v_kind is null or v_kind not in ('GOLD', 'SILVER') then
    raise exception 'receive_metal_kind phải là GOLD hoặc SILVER' using errcode = '22023';
  end if;

  if v_kind = 'SILVER' then
    if p_manual_sell_dong is null or p_manual_sell_dong <= 0 then
      raise exception 'Giá bán bạc thủ công phải là số nguyên VND > 0' using errcode = '22023';
    end if;
    update public.pos_skus
    set
      receive_metal_kind = 'SILVER',
      manual_sell_dong = p_manual_sell_dong
    where id = p_sku_id;
  else
    update public.pos_skus
    set receive_metal_kind = 'GOLD'
    where id = p_sku_id;
  end if;

  if not found then
    raise exception 'Không tìm thấy SKU' using errcode = 'P0001';
  end if;
end;
$function$;

revoke all on function public.pos_set_sku_manual_sell(uuid, text, bigint) from public, anon;
grant execute on function public.pos_set_sku_manual_sell(uuid, text, bigint)
  to authenticated, service_role;
