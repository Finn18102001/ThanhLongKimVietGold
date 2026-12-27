-- P22 Giai đoạn 2 — Lô 1: khóa tồn kho theo (cơ sở, SKU) — expand, không đổi hành vi.
-- Sổ: docs/pos-big-update/P22-00-MULTI-BRANCH.md §8.2 (R1, R2), §9 lô 1
-- Backup: tlkv_backup_20261110.pos_inventory_stock__p22b + tlkv_backup_20261110._p22b_function_defs (8 hàm)
-- Rollback: drop index pos_inventory_stock_branch_sku_uidx; khôi phục 8 hàm từ _p22b_function_defs;
--           drop function pos_private.require_current_branch_id().
-- Không tạo bảng mới → không cần GRANT Data API (§32.1).

-- 0) Bất biến: chưa có dữ liệu ngoài Cơ sở chính.
do $$
declare
  r record;
  v_cnt bigint;
begin
  for r in
    select c.table_name
    from information_schema.columns c
    where c.table_schema = 'public' and c.column_name = 'branch_id'
  loop
    execute format('select count(*) from public.%I where branch_id <> pos_private.main_branch_id()', r.table_name)
      into v_cnt;
    if v_cnt <> 0 then
      raise exception 'P22 lô 1: % có % dòng ngoài Cơ sở chính — dừng', r.table_name, v_cnt;
    end if;
  end loop;
end $$;

-- 1) Unique (cơ sở, SKU). Giữ PK (sku_id) tới lô 6.
create unique index if not exists pos_inventory_stock_branch_sku_uidx
  on public.pos_inventory_stock (branch_id, sku_id);

-- 2) Cơ sở của người đang thao tác; không tự rơi về Cơ sở chính.
create or replace function pos_private.require_current_branch_id()
returns uuid
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_branch uuid := pos_private.current_branch_id();
begin
  if v_branch is null then
    raise exception 'Tài khoản chưa được gán cơ sở hoặc đã ngừng hoạt động' using errcode = '42501';
  end if;
  return v_branch;
end;
$$;

revoke all on function pos_private.require_current_branch_id() from public, anon, authenticated;

-- 3) Upsert dòng tồn ghi branch_id tường minh + arbiter (branch_id, sku_id).
do $$
declare
  r record;
  v_def text;
  v_new text;
  v_old_re constant text :=
    'insert into public\.pos_inventory_stock \(sku_id,[^)]*\)\s*values \([^;]*?on conflict (\(sku_id\)|on constraint pos_inventory_stock_pkey) do nothing;';
  v_new_re constant text :=
    'insert into public\.pos_inventory_stock \(branch_id, sku_id,[^)]*\)\s*values \([^;]*?on conflict \(branch_id, sku_id\) do nothing;';
  v_before int;
  v_after_old int;
  v_after_new int;
begin
  for r in
    select * from (values
      ('pos_private.complete_buy(text,uuid,text,jsonb,text,bigint,date,boolean,text)', 'pos_private.require_current_branch_id()', 1),
      ('pos_private.complete_exchange(uuid,jsonb,jsonb,text,text,text,boolean,text,text,text,uuid)', 'pos_private.require_current_branch_id()', 1),
      ('pos_private.create_buy_intake(text,uuid,text,jsonb,text,bigint,date,boolean,text,text,text,jsonb)', 'pos_private.require_current_branch_id()', 1),
      ('pos_private.ensure_market_gold_sku(text,text,text,numeric,text)', 'pos_private.require_current_branch_id()', 1),
      ('pos_private.create_accessory_sku(text,uuid,uuid,text,uuid,bigint,text)', 'pos_private.require_current_branch_id()', 1),
      ('pos_private.create_order_jewelry_sku(text,uuid,uuid,text,text,numeric,text,boolean,uuid,text)', 'pos_private.require_current_branch_id()', 1),
      ('pos_private.complete_processing_return(text,jsonb)', 'v_order.branch_id', 1),
      ('public.tlkv_sync_pos_sku_from_product(public.products)', 'pos_private.main_branch_id()', 2)
    ) as t(fn, branch_expr, expected)
  loop
    v_def := pg_get_functiondef(r.fn::regprocedure);

    select count(*) into v_before from regexp_matches(v_def, v_old_re, 'gi');
    if v_before <> r.expected then
      raise exception 'P22 lô 1: % có % câu upsert tồn (cần %)', r.fn, v_before, r.expected;
    end if;

    v_new := regexp_replace(
      v_def,
      '(insert into public\.pos_inventory_stock \()(sku_id,[^)]*\)\s*values \()([^;]*?)on conflict (?:\(sku_id\)|on constraint pos_inventory_stock_pkey) do nothing;',
      '\1branch_id, \2' || r.branch_expr || ', \3on conflict (branch_id, sku_id) do nothing;',
      'gi'
    );

    select count(*) into v_after_old from regexp_matches(v_new, v_old_re, 'gi');
    select count(*) into v_after_new from regexp_matches(v_new, v_new_re, 'gi');
    if v_after_old <> 0 or v_after_new <> r.expected then
      raise exception 'P22 lô 1: % sửa không đúng (cũ còn %, mới %)', r.fn, v_after_old, v_after_new;
    end if;

    execute v_new;
  end loop;
end $$;

-- 4) Hậu kiểm: không còn hàm nào upsert tồn theo khóa cũ.
do $$
declare
  v_left text;
begin
  select string_agg(p.oid::regprocedure::text, ', ')
  into v_left
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where p.prokind = 'f'
    and n.nspname in ('public', 'pos_private')
    and pg_get_functiondef(p.oid) ~* 'pos_inventory_stock[^;]*on conflict (\(sku_id\)|on constraint pos_inventory_stock_pkey)';
  if v_left is not null then
    raise exception 'P22 lô 1: còn hàm dùng khóa tồn cũ: %', v_left;
  end if;
end $$;
