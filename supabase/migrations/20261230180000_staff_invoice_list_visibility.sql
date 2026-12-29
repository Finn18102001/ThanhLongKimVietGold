-- P30: STAFF xem mọi HĐ bán / mua trong cơ sở; chỉ ẩn STOCK_RECEIPT (P25).
-- Revert actor-only SALE filter in pos_list_documents (detail đọc qua RLS + app không lọc actor).

do $patch$
declare
  def text;
  old_line text :=
    'and (v_admin or lower(trim(coalesce(i.actor_email, s.actor_email, ''''))) = v_actor)';
  new_line text :=
    '-- P30_STAFF_SEE_BRANCH_SALES (STOCK_RECEIPT still v_admin only)';
begin
  def := pg_get_functiondef('public.pos_list_documents'::regproc);
  if position('P30_STAFF_SEE_BRANCH_SALES' in def) = 0 then
    if position(old_line in def) = 0 then
      raise exception 'pos_list_documents: expected STAFF actor filter line not found';
    end if;
    def := replace(def, old_line, new_line);
    execute def;
  end if;
end
$patch$;