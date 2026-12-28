-- P21b: cho phép tạo/sửa NV CUSTOMER_CARE + PROCESSING_FACILITY qua pos_create_staff.

do $patch$
declare
  def text;
  v_old text := 'elsif v_role not in (''ADMIN'', ''STAFF'', ''ADMIN_VIEWER'', ''BRANCH_MANAGER'') then';
  v_new text := 'elsif v_role not in (''ADMIN'', ''STAFF'', ''ADMIN_VIEWER'', ''BRANCH_MANAGER'', ''CUSTOMER_CARE'', ''PROCESSING_FACILITY'') then';
begin
  select pg_get_functiondef('pos_private.create_staff(text,text,text,text,text,uuid,boolean,uuid)'::regprocedure) into def;
  if def is not null and def !~ 'PROCESSING_FACILITY' then
    def := replace(def, v_old, v_new);
    execute def;
  end if;

  select pg_get_functiondef('pos_private.update_staff(uuid,text,text,text,text,boolean)'::regprocedure) into def;
  if def is not null and def !~ 'PROCESSING_FACILITY' then
    if def ~ 'v_role not in \(''ADMIN'', ''STAFF'', ''ADMIN_VIEWER'', ''BRANCH_MANAGER''\)' then
      def := regexp_replace(
        def,
        'v_role not in \(''ADMIN'', ''STAFF'', ''ADMIN_VIEWER'', ''BRANCH_MANAGER''\)',
        'v_role not in (''ADMIN'', ''STAFF'', ''ADMIN_VIEWER'', ''BRANCH_MANAGER'', ''CUSTOMER_CARE'', ''PROCESSING_FACILITY'')'
      );
      execute def;
    end if;
  end if;
end;
$patch$;