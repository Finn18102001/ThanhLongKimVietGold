-- P22 lô 3f bổ sung: danh sách kiểm kê / gia công lọc cả trang items, không chỉ tổng.
-- Không đổi chữ ký. Không tạo bảng. Backup def trước sửa vào _p22j_function_defs nếu chưa có.

insert into tlkv_backup_20261110._p22j_function_defs (fn, def)
select x.fn, pg_get_functiondef(x.fn::regprocedure)
from (values
  ('public.pos_list_stock_counts(integer,integer)'),
  ('pos_private.list_processing_orders(text,integer,integer)')
) as x(fn)
on conflict (fn) do nothing;

do $do$
declare
  v_def text;
  v_new text;
  v_cnt int;
  v_pat text;
begin
  v_def := pg_get_functiondef('public.pos_list_stock_counts(integer,integer)'::regprocedure);
  v_pat := 'select \* from public\.pos_stock_counts\s+order by created_at desc';
  v_cnt := regexp_count(v_def, v_pat);
  if v_cnt <> 1 then
    raise exception 'P22 lô 3f2: pos_list_stock_counts items khớp % lần', v_cnt;
  end if;
  v_new := regexp_replace(
    v_def,
    v_pat,
    'select * from public.pos_stock_counts where branch_id = (select pos_private.require_current_branch_id()) order by created_at desc'
  );
  execute v_new;

  v_def := pg_get_functiondef('pos_private.list_processing_orders(text,integer,integer)'::regprocedure);
  v_pat := 'from public\.pos_processing_orders o\s+where p_status is null or btrim\(p_status\) = '''' or o\.status = upper\(btrim\(p_status\)\)';
  v_cnt := regexp_count(v_def, v_pat);
  if v_cnt <> 1 then
    raise exception 'P22 lô 3f2: list_processing_orders items khớp % lần', v_cnt;
  end if;
  v_new := regexp_replace(
    v_def,
    v_pat,
    'from public.pos_processing_orders o where o.branch_id = (select pos_private.require_current_branch_id()) and (p_status is null or btrim(p_status) = '''' or o.status = upper(btrim(p_status)))'
  );
  execute v_new;
end $do$;

do $$
begin
  if pg_get_functiondef('public.pos_list_stock_counts(integer,integer)'::regprocedure)
       !~ 'select \* from public\.pos_stock_counts\s+where branch_id' then
    raise exception 'P22 lô 3f2: danh sách kiểm kê items chưa lọc cơ sở';
  end if;
  if (
    length(pg_get_functiondef('pos_private.list_processing_orders(text,integer,integer)'::regprocedure))
    - length(replace(pg_get_functiondef('pos_private.list_processing_orders(text,integer,integer)'::regprocedure), 'o.branch_id = (select pos_private.require_current_branch_id())', ''))
  ) / length('o.branch_id = (select pos_private.require_current_branch_id())') < 2 then
    raise exception 'P22 lô 3f2: danh sách gia công items chưa lọc cơ sở';
  end if;
end $$;
