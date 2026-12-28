-- P22 Giai đoạn 2 — Lô 6: đổi PK tồn kho sang (branch_id, sku_id).
-- Sổ: docs/pos-big-update/P22-00-MULTI-BRANCH.md §9 lô 6.
-- Unique (branch_id, sku_id) đã có từ lô 1. Không bật multi_branch_ready().
-- Không tạo giao dịch Cơ sở 2.
-- ALTER bảng hiện có, không CREATE TABLE public mới. §32.1 đã đọc; grant hiện có giữ nguyên.

do $$
declare
  r record;
  v_cnt bigint;
begin
  for r in
    select c.table_name
    from information_schema.columns c
    join information_schema.tables t
      on t.table_schema = c.table_schema and t.table_name = c.table_name and t.table_type = 'BASE TABLE'
    where c.table_schema = 'public' and c.column_name = 'branch_id' and c.table_name <> 'pos_staff'
  loop
    execute format('select count(*) from public.%I where branch_id <> pos_private.main_branch_id()', r.table_name)
      into v_cnt;
    if v_cnt <> 0 then
      raise exception 'P22 lô 6: % có % dòng ngoài Cơ sở chính — dừng', r.table_name, v_cnt;
    end if;
  end loop;

  if pos_private.multi_branch_ready() then
    raise exception 'P22 lô 6: multi_branch_ready() đã bật — dừng';
  end if;

  if not exists (
    select 1 from pg_indexes
    where schemaname = 'public' and indexname = 'pos_inventory_stock_branch_sku_uidx'
  ) then
    raise exception 'P22 lô 6: thiếu unique (branch_id, sku_id)';
  end if;
end $$;

create table if not exists tlkv_backup_20261110.pos_inventory_stock__p22n as
table public.pos_inventory_stock;
alter table tlkv_backup_20261110.pos_inventory_stock__p22n enable row level security;
revoke all on table tlkv_backup_20261110.pos_inventory_stock__p22n from public, anon, authenticated;

alter table public.pos_inventory_stock drop constraint pos_inventory_stock_pkey;
alter table public.pos_inventory_stock
  add constraint pos_inventory_stock_pkey primary key (branch_id, sku_id);

do $$
begin
  if pg_get_constraintdef(
    (select oid from pg_constraint where conname = 'pos_inventory_stock_pkey')
  ) <> 'PRIMARY KEY (branch_id, sku_id)' then
    raise exception 'P22 lô 6: PK tồn chưa đổi';
  end if;
end $$;
