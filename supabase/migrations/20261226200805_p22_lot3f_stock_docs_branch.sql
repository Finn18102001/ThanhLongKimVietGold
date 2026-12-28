-- P22 Giai đoạn 2 — Lô 3f: tem / kiểm kê / gia công / sổ kho theo cơ sở.
-- Sổ: docs/pos-big-update/P22-00-MULTI-BRANCH.md §9.3 bước 4; MB-3, MB-7, MB-16.
-- Không đổi chữ ký RPC public. Không bật multi_branch_ready().
-- Không tạo bảng mới → không cần GRANT Data API (§32.1).
-- Backup: tlkv_backup_20261110._p22j_function_defs.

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
      raise exception 'P22 lô 3f: % có % dòng ngoài Cơ sở chính — dừng', r.table_name, v_cnt;
    end if;
  end loop;

  if pos_private.multi_branch_ready() then
    raise exception 'P22 lô 3f: multi_branch_ready() đã bật — dừng';
  end if;
end $$;

create table if not exists tlkv_backup_20261110._p22j_function_defs (
  fn text primary key,
  def text not null,
  captured_at timestamptz not null default now()
);
alter table tlkv_backup_20261110._p22j_function_defs enable row level security;
revoke all on table tlkv_backup_20261110._p22j_function_defs from public, anon, authenticated;

insert into tlkv_backup_20261110._p22j_function_defs (fn, def)
select x.fn, pg_get_functiondef(x.fn::regprocedure)
from (values
  ('pos_private.apply_stock_change(uuid,integer,text,text,text,uuid,text,bigint,text)'),
  ('pos_private.approve_stock_count(uuid)'),
  ('pos_private.complete_processing_return(text,jsonb)'),
  ('pos_private.get_processing_order(text)'),
  ('pos_private.list_processing_orders(text,integer,integer)'),
  ('pos_private.reject_stock_count(uuid,text)'),
  ('pos_private.submit_stock_count(uuid)'),
  ('pos_private.update_stock_count_item(uuid,uuid,integer)'),
  ('pos_private.void_processing_order(text,text)'),
  ('public.pos_list_ledger(timestamptz,timestamptz,uuid,text,text,integer,integer)'),
  ('public.pos_list_pending_label_drafts(text,integer)'),
  ('public.pos_list_stock_counts(integer,integer)'),
  ('public.pos_receive_label_draft(uuid,text,text,text,uuid,uuid,bigint,bigint,text,text,jsonb)')
) as x(fn)
on conflict (fn) do nothing;

do $do$
declare
  r record;
  v_def text;
  v_new text;
  v_fn text := '';
  v_cnt int;
  v_pat text;
begin
  for r in
    select * from (values
      ($r$pos_private.apply_stock_change(uuid,integer,text,text,text,uuid,text,bigint,text)$r$,
       $r$sku_snapshot, product_name_snapshot, brand_name_snapshot
  ) values (
    p_sku_id, p_type, p_delta, v_before, v_after,
    p_reason, p_reference_type, p_reference_id, p_actor_email, now(),
    v_cost, v_brand,
    v_sku_code, v_sku_name, v_brand
  );$r$,
       $r$sku_snapshot, product_name_snapshot, brand_name_snapshot, branch_id
  ) values (
    p_sku_id, p_type, p_delta, v_before, v_after,
    p_reason, p_reference_type, p_reference_id, p_actor_email, now(),
    v_cost, v_brand,
    v_sku_code, v_sku_name, v_brand,
    (select pos_private.require_current_branch_id())
  );$r$, 1),
      ($r$pos_private.approve_stock_count(uuid)$r$,
       $r$select * into v_row from public.pos_stock_counts where id = p_count_id for update;$r$,
       $r$select * into v_row from public.pos_stock_counts where id = p_count_id for update;
  if found then perform pos_private.assert_doc_branch(v_row.branch_id); end if;$r$, 1),
      ($r$pos_private.submit_stock_count(uuid)$r$,
       $r$from public.pos_stock_counts where id = p_count_id for update;$r$,
       $r$from public.pos_stock_counts where id = p_count_id for update;
  perform pos_private.assert_doc_branch((select c.branch_id from public.pos_stock_counts c where c.id = p_count_id));$r$, 1),
      ($r$pos_private.update_stock_count_item(uuid,uuid,integer)$r$,
       $r$from public.pos_stock_counts where id = p_count_id for update;$r$,
       $r$from public.pos_stock_counts where id = p_count_id for update;
  perform pos_private.assert_doc_branch((select c.branch_id from public.pos_stock_counts c where c.id = p_count_id));$r$, 1),
      ($r$pos_private.reject_stock_count(uuid,text)$r$,
       $r$update public.pos_stock_counts$r$,
       $r$perform pos_private.assert_doc_branch((select c.branch_id from public.pos_stock_counts c where c.id = p_count_id));
  update public.pos_stock_counts$r$, 1),
      ($r$pos_private.get_processing_order(text)$r$,
       $r$where upper(o.gc_no) = upper(btrim(coalesce(p_gc_no, '')));$r$,
       $r$where upper(o.gc_no) = upper(btrim(coalesce(p_gc_no, '')));
  perform pos_private.assert_doc_readable((select o.branch_id from public.pos_processing_orders o where o.id = v_id));$r$, 1),
      ($r$pos_private.void_processing_order(text,text)$r$,
       $r$where upper(o.gc_no) = upper(btrim(coalesce(p_gc_no, '')))
  for update;$r$,
       $r$where upper(o.gc_no) = upper(btrim(coalesce(p_gc_no, '')))
  for update;
  if found then perform pos_private.assert_doc_branch(v_order.branch_id); end if;$r$, 1),
      ($r$pos_private.complete_processing_return(text,jsonb)$r$,
       $r$where upper(o.gc_no) = upper(btrim(coalesce(p_gc_no, '')))
  for update;$r$,
       $r$where upper(o.gc_no) = upper(btrim(coalesce(p_gc_no, '')))
  for update;
  if found then perform pos_private.assert_doc_branch(v_order.branch_id); end if;$r$, 1),
      ($r$pos_private.list_processing_orders(text,integer,integer)$r$,
       $r$from public.pos_processing_orders o
  where p_status is null or btrim(p_status) = '' or o.status = upper(btrim(p_status));$r$,
       $r$from public.pos_processing_orders o
  where o.branch_id = (select pos_private.require_current_branch_id())
    and (p_status is null or btrim(p_status) = '' or o.status = upper(btrim(p_status)));$r$, 1),
      ($r$public.pos_list_stock_counts(integer,integer)$r$,
       $r$from public.pos_stock_counts;$r$,
       $r$from public.pos_stock_counts
  where branch_id = (select pos_private.require_current_branch_id());$r$, 1),
      ($r$public.pos_list_pending_label_drafts(text,integer)$r$,
       $r$where d.status = 'PRINTED'$r$,
       $r$where d.branch_id = (select pos_private.require_current_branch_id())
      and d.status = 'PRINTED'$r$, 1),
      ($r$public.pos_list_ledger(timestamptz,timestamptz,uuid,text,text,integer,integer)$r$,
       $r$(p_from is null or t.created_at >= p_from)$r$,
       $r$t.branch_id = (select pos_private.require_current_branch_id())
      and (p_from is null or t.created_at >= p_from)$r$, 1),
      ($r$public.pos_receive_label_draft(uuid,text,text,text,uuid,uuid,bigint,bigint,text,text,jsonb)$r$,
       $r$where id = p_draft_id
  for update;$r$,
       $r$where id = p_draft_id
  for update;
  if found then perform pos_private.assert_doc_branch((select d.branch_id from public.pos_label_drafts d where d.id = p_draft_id)); end if;$r$, 1)
    ) as t(fn, old_text, new_text, expected)
    order by fn
  loop
    if r.fn <> v_fn then
      if v_fn <> '' then
        execute v_new;
      end if;
      v_fn := r.fn;
      v_def := pg_get_functiondef(r.fn::regprocedure);
      v_new := v_def;
    end if;

    v_pat := regexp_replace(regexp_replace(r.old_text, '([.^$*+?()\[\]{}|\\])', '\\\1', 'g'), '\s+', '\\s+', 'g');
    v_cnt := regexp_count(v_new, v_pat);
    if v_cnt <> r.expected then
      raise exception 'P22 lô 3f: % — đoạn cần sửa khớp % lần (cần %): %', r.fn, v_cnt, r.expected, left(r.old_text, 80);
    end if;
    v_new := regexp_replace(v_new, v_pat, replace(r.new_text, '\', '\\'), 'g');
  end loop;

  if v_fn <> '' then
    execute v_new;
  end if;
end $do$;

do $$
declare
  v_left text;
begin
  if pg_get_functiondef('pos_private.apply_stock_change(uuid,integer,text,text,text,uuid,text,bigint,text)'::regprocedure) !~ 'branch_id' then
    raise exception 'P22 lô 3f: apply_stock_change chưa ghi branch_id sổ kho';
  end if;
  select string_agg(fn, ', ') into v_left
  from tlkv_backup_20261110._p22j_function_defs
  where fn <> 'pos_private.apply_stock_change(uuid,integer,text,text,text,uuid,text,bigint,text)'
    and pg_get_functiondef(fn::regprocedure) !~ '(assert_doc_branch|assert_doc_readable|require_current_branch_id)';
  if v_left is not null then
    raise exception 'P22 lô 3f: hậu kiểm thiếu kiểm tra cơ sở: %', v_left;
  end if;
end $$;
