-- P22 Giai đoạn 2 — Lô 3f3: tem / kiểm kê còn sót sau lô 3f.
-- Sổ: docs/pos-big-update/P22-00-MULTI-BRANCH.md §9.3 bước 4; MB-3, MB-7, MB-16.
-- Không đổi chữ ký RPC public. Không bật multi_branch_ready().
-- Không tạo bảng mới → không cần GRANT Data API (§32.1).
-- Backup: tlkv_backup_20261110._p22j_function_defs.
-- Đọc trực tiếp pos_label_print_log / pos_label_pieces trên app → lô 5 (RLS).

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
      raise exception 'P22 lô 3f3: % có % dòng ngoài Cơ sở chính — dừng', r.table_name, v_cnt;
    end if;
  end loop;

  if pos_private.multi_branch_ready() then
    raise exception 'P22 lô 3f3: multi_branch_ready() đã bật — dừng';
  end if;
end $$;

insert into tlkv_backup_20261110._p22j_function_defs (fn, def)
select x.fn, pg_get_functiondef(x.fn::regprocedure)
from (values
  ('pos_private.current_label_audit()'),
  ('pos_private.end_label_audit(uuid)'),
  ('pos_private.get_label_audit(uuid)'),
  ('pos_private.set_label_audit_mark(uuid,uuid,boolean)'),
  ('pos_private.start_label_audit(uuid)'),
  ('pos_private.stock_count_json(uuid)'),
  ('public.pos_find_sku_ids_by_msp(text,integer)'),
  ('public.pos_record_label_draft_print(uuid,integer,text,jsonb)'),
  ('public.pos_record_label_print(uuid,integer,text,text,text,text,numeric,numeric,bigint,bigint,numeric)'),
  ('public.pos_set_label_piece_type_code(uuid,text)'),
  ('public.pos_stock_day_movements(uuid[],date)')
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
      ($r$pos_private.stock_count_json(uuid)$r$,
       $r$if not found then
    return null;
  end if;$r$,
       $r$if not found then
    return null;
  end if;
  perform pos_private.assert_doc_readable(v_row.branch_id);$r$, 1),
      ($r$pos_private.start_label_audit(uuid)$r$,
       $r$if not found then
    raise exception 'Không tìm thấy phiên kiểm kê' using errcode = 'P0001';
  end if;$r$,
       $r$if not found then
    raise exception 'Không tìm thấy phiên kiểm kê' using errcode = 'P0001';
  end if;
  perform pos_private.assert_doc_branch((select c.branch_id from public.pos_stock_counts c where c.id = p_count_id));$r$, 1),
      ($r$pos_private.end_label_audit(uuid)$r$,
       $r$v_actor := pos_private.require_pos_user();$r$,
       $r$v_actor := pos_private.require_pos_user();
  perform pos_private.assert_doc_branch((select c.branch_id from public.pos_stock_counts c where c.id = p_count_id));$r$, 1),
      ($r$pos_private.get_label_audit(uuid)$r$,
       $r$v_actor := pos_private.require_pos_user();$r$,
       $r$v_actor := pos_private.require_pos_user();
  perform pos_private.assert_doc_readable((select c.branch_id from public.pos_stock_counts c where c.id = p_count_id));$r$, 1),
      ($r$pos_private.set_label_audit_mark(uuid,uuid,boolean)$r$,
       $r$v_actor := pos_private.require_pos_user();$r$,
       $r$v_actor := pos_private.require_pos_user();
  perform pos_private.assert_doc_branch((select c.branch_id from public.pos_stock_counts c where c.id = p_count_id));$r$, 1),
      ($r$pos_private.current_label_audit()$r$,
       $r$where a.actor_email = v_actor and a.status = 'OPEN'$r$,
       $r$where a.actor_email = v_actor and a.status = 'OPEN'
    and a.branch_id = (select pos_private.require_current_branch_id())$r$, 1),
      ($r$public.pos_record_label_print(uuid,integer,text,text,text,text,numeric,numeric,bigint,bigint,numeric)$r$,
       $r$if not found then
    raise exception 'Không tìm thấy MSP/Barcode' using errcode = 'P0001';
  end if;$r$,
       $r$if not found then
    raise exception 'Không tìm thấy MSP/Barcode' using errcode = 'P0001';
  end if;
  perform pos_private.assert_doc_branch(v_piece.branch_id);$r$, 1),
      ($r$public.pos_record_label_draft_print(uuid,integer,text,jsonb)$r$,
       $r$if not found then
    raise exception 'Draft không tồn tại' using errcode = 'P0001';
  end if;$r$,
       $r$if not found then
    raise exception 'Draft không tồn tại' using errcode = 'P0001';
  end if;
  perform pos_private.assert_doc_branch(v_draft.branch_id);$r$, 1),
      ($r$public.pos_set_label_piece_type_code(uuid,text)$r$,
       $r$if not found then
    raise exception 'Không tìm thấy MSP' using errcode = 'P0002';
  end if;$r$,
       $r$if not found then
    raise exception 'Không tìm thấy MSP' using errcode = 'P0002';
  end if;
  perform pos_private.assert_doc_branch(v_piece.branch_id);$r$, 1),
      ($r$public.pos_find_sku_ids_by_msp(text,integer)$r$,
       $r$from public.pos_label_pieces p
    where upper(p.msp) like$r$,
       $r$from public.pos_label_pieces p
    where p.branch_id = (select pos_private.require_current_branch_id())
      and (upper(p.msp) like$r$, 1),
      ($r$public.pos_find_sku_ids_by_msp(text,integer)$r$,
       $r$or upper(coalesce(p.type_code, '') || coalesce(p.serial_no, '')) like '%' || v_q_flat || '%'
    union$r$,
       $r$or upper(coalesce(p.type_code, '') || coalesce(p.serial_no, '')) like '%' || v_q_flat || '%')
    union$r$, 1),
      ($r$public.pos_find_sku_ids_by_msp(text,integer)$r$,
       $r$from public.pos_inventory_units un
    where un.shared_product_code is not null$r$,
       $r$from public.pos_inventory_units un
    where un.branch_id = (select pos_private.require_current_branch_id())
      and un.shared_product_code is not null$r$, 1),
      ($r$public.pos_stock_day_movements(uuid[],date)$r$,
       $r$where t.sku_id = any(p_sku_ids)
          and t.created_at < v_start$r$,
       $r$where t.branch_id = (select pos_private.require_current_branch_id())
          and t.sku_id = any(p_sku_ids)
          and t.created_at < v_start$r$, 1),
      ($r$public.pos_stock_day_movements(uuid[],date)$r$,
       $r$where t.sku_id = any(p_sku_ids)
          and t.created_at >= v_start$r$,
       $r$where t.branch_id = (select pos_private.require_current_branch_id())
          and t.sku_id = any(p_sku_ids)
          and t.created_at >= v_start$r$, 1)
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
      raise exception 'P22 lô 3f3: % — đoạn cần sửa khớp % lần (cần %): %', r.fn, v_cnt, r.expected, left(r.old_text, 80);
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
  select string_agg(x.fn, ', ') into v_left
  from (values
    ('pos_private.current_label_audit()'),
    ('pos_private.end_label_audit(uuid)'),
    ('pos_private.get_label_audit(uuid)'),
    ('pos_private.set_label_audit_mark(uuid,uuid,boolean)'),
    ('pos_private.start_label_audit(uuid)'),
    ('pos_private.stock_count_json(uuid)'),
    ('public.pos_find_sku_ids_by_msp(text,integer)'),
    ('public.pos_record_label_draft_print(uuid,integer,text,jsonb)'),
    ('public.pos_record_label_print(uuid,integer,text,text,text,text,numeric,numeric,bigint,bigint,numeric)'),
    ('public.pos_set_label_piece_type_code(uuid,text)'),
    ('public.pos_stock_day_movements(uuid[],date)')
  ) as x(fn)
  where pg_get_functiondef(x.fn::regprocedure) !~ '(assert_doc_branch|assert_doc_readable|require_current_branch_id)';
  if v_left is not null then
    raise exception 'P22 lô 3f3: hậu kiểm thiếu kiểm tra cơ sở: %', v_left;
  end if;
end $$;
