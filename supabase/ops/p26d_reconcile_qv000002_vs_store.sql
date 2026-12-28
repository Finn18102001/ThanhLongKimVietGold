-- START - ECO0692_ANHNT - P26 - 28/12/2026
-- Đối soát QV-000002 với tồn kho (kho = tổng các quỹ vàng NV ⇒ quỹ không được giữ vượt kho).
-- Nguyên nhân: admin không có quỹ vàng xác nhận trả vàng / điều chỉnh kho OUT → kho giảm, quỹ không giảm.
-- Cách sửa (đối xứng luồng vào): Thu hồi QV-000002 → QV-ADMIN (ADMIN_ALLOCATE), rồi Rút QV-ADMIN (ADMIN_CAPITAL_OUT).
-- Idempotent: source_row_id cố định theo sku.
select set_config('request.jwt.claims', json_build_object(
  'sub', (select id from auth.users where email = 'tuananh18101@gmail.com'),
  'email', 'tuananh18101@gmail.com',
  'role', 'authenticated')::text, true);

create temp table _p26d (sku text, name text, qv2_before int, qv_total int, store int, recall int, qv2_after int, pool_after int) on commit drop;

do $$
declare
  v_actor constant text := 'tuananh18101@gmail.com';
  v_qv2 uuid := (select id from public.pos_employee_gold_accounts where code = 'QV-000002');
  v_pool uuid := pos_private.employee_gold_admin_pool_id();
  v_branch uuid := (select branch_id from public.pos_employee_gold_accounts where code = 'QV-000002');
  r record;
  v_n int;
  v_group uuid;
  v_reason text;
begin
  for r in
    with q as (
      select g.sku_id, sum(g.quantity) qv_total,
        sum(g.quantity) filter (where g.account_id = v_qv2) qv2
      from public.pos_employee_gold_stock g
      join public.pos_employee_gold_accounts a on a.id = g.account_id
      where g.quantity > 0 and a.kind = 'STAFF' and not coalesce(a.use_store_inventory, false)
        and a.branch_id = v_branch
      group by g.sku_id
    )
    select q.sku_id, k.sku, k.name, coalesce(q.qv2, 0)::int qv2, q.qv_total::int qv_total,
      coalesce(i.quantity, 0)::int store
    from q
    join public.pos_skus k on k.id = q.sku_id
    left join public.pos_inventory_stock i on i.sku_id = q.sku_id and i.branch_id = v_branch
    where q.qv_total > coalesce(i.quantity, 0) and coalesce(q.qv2, 0) > 0
    order by k.sku
  loop
    v_n := least(r.qv2, r.qv_total - r.store);
    v_group := ('00000000-0000-4000-8000-' || substr(md5('p26d-group:' || r.sku_id), 1, 12))::uuid;
    v_reason := format('P26 đối soát 28/12/2026: quỹ giữ %s, kho còn %s. Kho đã giảm do admin xác nhận trả vàng / điều chỉnh kho mà không trừ quỹ.',
      r.qv_total, r.store);

    perform pos_private.employee_gold_post(
      v_qv2, r.sku_id, 'ADMIN_ALLOCATE', 'OUT', v_n,
      'Thu hồi do quỹ giữ vượt tồn kho', v_actor, now(), v_reason,
      'employee_gold_account', v_pool, 'QV-ADMIN', 'p26d_reconcile', 
      ('00000000-0000-4000-8000-' || substr(md5('p26d-a:' || r.sku_id), 1, 12))::uuid, v_group);
    perform pos_private.employee_gold_post(
      v_pool, r.sku_id, 'ADMIN_ALLOCATE', 'IN', v_n,
      'Thu hồi do quỹ giữ vượt tồn kho', v_actor, now(), v_reason,
      'employee_gold_account', v_qv2, 'QV-000002', 'p26d_reconcile',
      ('00000000-0000-4000-8000-' || substr(md5('p26d-b:' || r.sku_id), 1, 12))::uuid, v_group);
    perform pos_private.employee_gold_post(
      v_pool, r.sku_id, 'ADMIN_CAPITAL_OUT', 'OUT', v_n,
      'Rút vàng không còn trong kho', v_actor, now(), v_reason,
      'admin_capital', v_pool, null, 'p26d_reconcile',
      ('00000000-0000-4000-8000-' || substr(md5('p26d-c:' || r.sku_id), 1, 12))::uuid, v_group);

    insert into _p26d values (r.sku, r.name, r.qv2, r.qv_total, r.store, v_n,
      (select quantity from public.pos_employee_gold_stock where account_id = v_qv2 and sku_id = r.sku_id),
      (select quantity from public.pos_employee_gold_stock where account_id = v_pool and sku_id = r.sku_id));
  end loop;

  insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
  values (v_actor, 'EMP_GOLD_RECONCILE_STORE', 'employee_gold_account', v_qv2,
    'P26 đối soát QV-000002 với tồn kho 28/12/2026',
    jsonb_build_object('lines', (select coalesce(jsonb_agg(to_jsonb(t)), '[]'::jsonb) from _p26d t),
      'totalRecalled', (select coalesce(sum(recall), 0) from _p26d)));
end $$;
-- END - ECO0692_ANHNT - P26 - 28/12/2026
