-- P22 Giai đoạn 2 — Script hồi quy chạy trong transaction ROLLBACK (không ghi dữ liệu thật).
-- Chạy trước & sau mỗi Lô (Lô 1 → Lô 6) để kiểm tra bất biến Cơ sở chính.

begin;

-- 1. Bất biến: 0 dòng branch_id <> MAIN trên tất cả bảng pos_* có cột branch_id
do $$
declare
  v_main uuid := pos_private.main_branch_id();
  v_tbl text;
  v_cnt bigint;
begin
  for v_tbl in
    select table_name
    from information_schema.columns
    where table_schema = 'public'
      and column_name = 'branch_id'
      and table_name like 'pos_%'
    order by table_name
  loop
    if v_tbl = 'pos_staff' then
      execute format('select count(*) from public.%I where branch_id <> $1 and is_active = true', v_tbl)
        into v_cnt using v_main;
    else
      execute format('select count(*) from public.%I where branch_id <> $1', v_tbl)
        into v_cnt using v_main;
    end if;
    if v_cnt > 0 then
      raise exception 'P22_INVARIANT_FAIL: %.branch_id <> MAIN có % dòng', v_tbl, v_cnt;
    end if;
  end loop;
end $$;

-- 2. Helper phân quyền cơ sở
do $$
declare
  v_main uuid := pos_private.main_branch_id();
begin
  if not pos_private.is_cross_branch_role('ADMIN') then
    raise exception 'P22_HELPER_FAIL: ADMIN must be cross-branch';
  end if;
  if not pos_private.is_cross_branch_role('ADMIN_VIEWER') then
    raise exception 'P22_HELPER_FAIL: ADMIN_VIEWER must be cross-branch';
  end if;
  if pos_private.is_cross_branch_role('BRANCH_MANAGER') then
    raise exception 'P22_HELPER_FAIL: BRANCH_MANAGER must NOT be cross-branch';
  end if;
  if pos_private.is_cross_branch_role('STAFF') then
    raise exception 'P22_HELPER_FAIL: STAFF must NOT be cross-branch';
  end if;
  if pos_private.staff_branch_id('tuananh18101@gmail.com') <> v_main then
    raise exception 'P22_HELPER_FAIL: admin branch must be MAIN';
  end if;
  if pos_private.staff_branch_id('nonexistent-p22-check@example.com') is not null then
    raise exception 'P22_HELPER_FAIL: unknown email must resolve to NULL';
  end if;
end $$;

-- 3. Kiểm tra insert mặc định vào bảng gốc nhận branch_id = MAIN (với JWT claims admin)
do $$
declare
  v_main uuid := pos_private.main_branch_id();
  v_id uuid;
  v_branch uuid;
begin
  perform set_config(
    'request.jwt.claims',
    json_build_object('email', 'tuananh18101@gmail.com', 'role', 'authenticated')::text,
    true
  );
  insert into public.pos_suppliers (name)
  values ('P22 Rollback Test Supplier')
  returning id, branch_id into v_id, v_branch;

  if v_branch <> v_main then
    raise exception 'P22_DEFAULT_FAIL: pos_suppliers branch_id = %', v_branch;
  end if;
end $$;

-- 4. Kiểm tra cập nhật sản phẩm Website (trigger tlkv_sync_pos_sku_from_product không lỗi)
do $$
declare
  v_prod_id text;
begin
  select id into v_prod_id from public.products order by id asc limit 1;
  if v_prod_id is not null then
    update public.products set updated_at = updated_at where id = v_prod_id;
  end if;
end $$;

select 'P22_REGRESSION_ROLLBACK_OK' as status;

rollback;
