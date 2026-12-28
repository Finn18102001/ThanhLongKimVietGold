-- P29: role CUSTOMER_CARE (chăm sóc KH) + giờ làm như STAFF.

alter table public.pos_staff drop constraint if exists pos_staff_role_check;
alter table public.pos_staff
  add constraint pos_staff_role_check
  check (
    role = any (
      array[
        'ADMIN'::text,
        'STAFF'::text,
        'ADMIN_VIEWER'::text,
        'BRANCH_MANAGER'::text,
        'CUSTOMER_CARE'::text
      ]
    )
  );

-- pos_get_session work_hours: áp CUSTOMER_CARE như STAFF (patch body nếu có trong DB).
do $patch$
declare
  def text;
begin
  select pg_get_functiondef('public.pos_get_session()'::regprocedure) into def;
  if def is not null and def !~ 'CUSTOMER_CARE' then
    def := replace(def, 'v_applies := v_role in (''STAFF'', ''BRANCH_MANAGER'');',
      'v_applies := v_role in (''STAFF'', ''BRANCH_MANAGER'', ''CUSTOMER_CARE'');');
    if def !~ 'CUSTOMER_CARE' then
      def := replace(def, '''STAFF'', ''ADMIN_VIEWER'', ''BRANCH_MANAGER''',
        '''STAFF'', ''ADMIN_VIEWER'', ''BRANCH_MANAGER'', ''CUSTOMER_CARE''');
    end if;
    execute def;
  end if;
end;
$patch$;

-- NV CSKH (tạo user Auth bằng Dashboard / invite trước khi chạy).
insert into public.pos_staff (
  auth_user_id,
  staff_no,
  full_name,
  email,
  phone,
  role,
  is_active,
  note,
  branch_id
)
select
  u.id,
  'CSKH01',
  'Chăm sóc khách hàng',
  'chamsockhachhangtlkv@gmail.com',
  null,
  'CUSTOMER_CARE',
  true,
  'P29 — chỉ xem Bán/Mua, không tạo HĐ',
  (select id from public.pos_branches where is_main limit 1)
from auth.users u
where lower(u.email) = lower('chamsockhachhangtlkv@gmail.com')
  and not exists (
    select 1 from public.pos_staff s where lower(s.email) = lower('chamsockhachhangtlkv@gmail.com')
  );