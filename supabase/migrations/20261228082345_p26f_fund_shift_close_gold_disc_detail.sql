-- START - ECO0692_ANHNT - P26 - 28/12/2026
-- PO 2026-12-28 (P24 Q10–Q13, P23 MS-10):
--   1) Giải quyết lệch quỹ vàng: admin bắt buộc nhập chi tiết SKU ± số lượng (tổng theo nhóm = lệch nhóm),
--      cách giải quyết, lý do. «Đã đếm đủ» + «Số nhân viên đếm đúng» → ghi sổ quỹ vàng (FUND_COUNT_ADJUST)
--      và điều chỉnh kho (STOCK_ADJUSTMENT_IN/OUT) cùng transaction để giữ kho = tổng quỹ vàng NV.
--   2) Đóng ca quỹ chính (vàng + tiền): kiểm kê tồn cuối, so tồn hệ thống lúc đóng, close_reason = shift_close,
--      close_check = CHECKED; lệch → phiếu lệch phase = CLOSING.
--   3) Phiên quỹ chính đóng không qua kiểm kê → close_check = UNCHECKED (trigger), cảnh báo admin qua badge + danh sách.
-- Backup: tlkv_backup_20261110._routines__p26f_20261228 + <bảng>__p26f_20261228 (trước khi apply).
-- §32.1: bảng mới pos_gold_fund_discrepancy_lines chỉ đi qua RPC SECURITY DEFINER → revoke anon/authenticated,
--   grant service_role, bật RLS (giống bảng P24). Hàm mới: revoke public/anon, grant execute authenticated + service_role.

set local lock_timeout = '5s';

-- 1. Cột mới
alter table public.pos_gold_fund_discrepancies
  add column if not exists phase text not null default 'OPENING',
  add column if not exists resolution_basis text;
alter table public.pos_gold_fund_discrepancies
  add constraint pos_gold_fund_discrepancies_phase_check check (phase in ('OPENING', 'CLOSING')),
  add constraint pos_gold_fund_discrepancies_basis_check
    check (resolution_basis is null or resolution_basis in ('SYSTEM', 'COUNTED'));

alter table public.pos_cash_fund_discrepancies
  add column if not exists phase text not null default 'OPENING';
alter table public.pos_cash_fund_discrepancies
  add constraint pos_cash_fund_discrepancies_phase_check check (phase in ('OPENING', 'CLOSING'));

-- Một phiên có thể có phiếu lệch lúc mở ca và lúc đóng ca.
alter table public.pos_gold_fund_discrepancies
  drop constraint if exists pos_gold_fund_discrepancies_session_id_key,
  add constraint pos_gold_fund_discrepancies_session_phase_key unique (session_id, phase);
alter table public.pos_cash_fund_discrepancies
  drop constraint if exists pos_cash_fund_discrepancies_session_id_key,
  add constraint pos_cash_fund_discrepancies_session_phase_key unique (session_id, phase);

alter table public.pos_gold_fund_sessions
  add column if not exists close_check text,
  add column if not exists close_system_jewelry integer,
  add column if not exists close_system_investment integer,
  add column if not exists close_system_other integer,
  add column if not exists close_counted_jewelry integer,
  add column if not exists close_counted_investment integer,
  add column if not exists close_counted_other integer,
  add column if not exists close_diff_jewelry integer,
  add column if not exists close_diff_investment integer,
  add column if not exists close_diff_other integer,
  add column if not exists unchecked_seen_at timestamptz;
alter table public.pos_gold_fund_sessions
  add constraint pos_gold_fund_sessions_close_check_check
    check (close_check is null or close_check in ('CHECKED', 'UNCHECKED'));

alter table public.pos_cash_fund_sessions
  add column if not exists close_check text,
  add column if not exists close_expected_cash_dong bigint,
  add column if not exists close_expected_bank_dong bigint,
  add column if not exists close_counted_cash_dong bigint,
  add column if not exists close_counted_bank_dong bigint,
  add column if not exists close_diff_cash_dong bigint,
  add column if not exists close_diff_bank_dong bigint,
  add column if not exists unchecked_seen_at timestamptz;
alter table public.pos_cash_fund_sessions
  add constraint pos_cash_fund_sessions_close_check_check
    check (close_check is null or close_check in ('CHECKED', 'UNCHECKED'));

alter table public.pos_gold_fund_sessions
  drop constraint if exists pos_gold_fund_sessions_close_reason_check,
  add constraint pos_gold_fund_sessions_close_reason_check check (close_reason is null or close_reason = any (array[
    'logout', 'relogin', 'auth_session_ended', 'auto_end_of_day', 'main_closed', 'shift_close'
  ]::text[]));
alter table public.pos_cash_fund_sessions
  drop constraint if exists pos_cash_fund_sessions_close_reason_check,
  add constraint pos_cash_fund_sessions_close_reason_check check (close_reason is null or close_reason = any (array[
    'logout', 'relogin', 'auth_session_ended', 'auto_end_of_day', 'main_closed', 'shift_close'
  ]::text[]));

alter table public.pos_employee_gold_ledger
  drop constraint if exists pos_employee_gold_ledger_txn_type_check;
alter table public.pos_employee_gold_ledger
  add constraint pos_employee_gold_ledger_txn_type_check
  check (txn_type = any (array[
    'ADMIN_CAPITAL_IN', 'ADMIN_CAPITAL_OUT', 'ADMIN_ALLOCATE', 'TRANSFER',
    'SALE_OUT', 'SALE_CUSTODY', 'BUY_IN', 'VOID_REVERSAL', 'STORE_OUT_SYNC', 'FUND_COUNT_ADJUST'
  ]::text[]));

-- 2. Chi tiết SKU của phiếu lệch vàng
create table if not exists public.pos_gold_fund_discrepancy_lines (
  id uuid primary key default gen_random_uuid(),
  discrepancy_id uuid not null references public.pos_gold_fund_discrepancies(id),
  branch_id uuid not null,
  sku_id uuid not null references public.pos_skus(id),
  fund_group text not null check (fund_group in ('JEWELRY', 'INVESTMENT', 'OTHER')),
  quantity integer not null check (quantity <> 0),
  fund_ledger_id uuid references public.pos_employee_gold_ledger(id),
  inventory_txn_id uuid references public.pos_inventory_transactions(id),
  created_by_email text not null,
  created_at timestamptz not null default now(),
  unique (discrepancy_id, sku_id)
);
create index if not exists pos_gold_fund_discrepancy_lines_sku_idx on public.pos_gold_fund_discrepancy_lines (sku_id);

revoke all on table public.pos_gold_fund_discrepancy_lines from anon, authenticated;
grant select, insert, update, delete on table public.pos_gold_fund_discrepancy_lines to service_role;
alter table public.pos_gold_fund_discrepancy_lines enable row level security;

-- 3. Phiên quỹ chính đóng không qua kiểm kê → UNCHECKED
create or replace function pos_private.fund_session_mark_unchecked()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if OLD.status = 'ACTIVE' and NEW.status = 'CLOSED' and NEW.fund_role = 'MAIN' and NEW.close_check is null then
    NEW.close_check := 'UNCHECKED';
  end if;
  return NEW;
end;
$$;
revoke all on function pos_private.fund_session_mark_unchecked() from public, anon, authenticated;

drop trigger if exists trg_p26f_gold_session_unchecked on public.pos_gold_fund_sessions;
create trigger trg_p26f_gold_session_unchecked
  before update of status on public.pos_gold_fund_sessions
  for each row execute function pos_private.fund_session_mark_unchecked();
drop trigger if exists trg_p26f_cash_session_unchecked on public.pos_cash_fund_sessions;
create trigger trg_p26f_cash_session_unchecked
  before update of status on public.pos_cash_fund_sessions
  for each row execute function pos_private.fund_session_mark_unchecked();

-- 4. Giải quyết lệch quỹ vàng (chữ ký mới, bắt buộc chi tiết)
drop function if exists public.pos_gold_fund_resolve_discrepancy(uuid, text, text);

create or replace function public.pos_gold_fund_resolve_discrepancy(
  p_id uuid,
  p_resolution_type text,
  p_reason text,
  p_basis text,
  p_lines jsonb
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $function$
declare
  v_email text;
  v_type text := upper(trim(coalesce(p_resolution_type, '')));
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_basis text := nullif(upper(trim(coalesce(p_basis, ''))), '');
  v_row public.pos_gold_fund_discrepancies%rowtype;
  v_line jsonb;
  v_sku uuid;
  v_qty integer;
  v_group text;
  v_seen uuid[] := '{}';
  v_sum_j integer := 0;
  v_sum_i integer := 0;
  v_sum_o integer := 0;
  v_sku_code text;
  v_have integer;
  v_store integer;
  v_adj jsonb;
  v_txn_id uuid;
  v_ledger_id uuid;
  v_content text;
  v_lines_out jsonb := '[]'::jsonb;
begin
  v_email := pos_private.require_admin();
  if v_type not in ('COUNTED_OK', 'MISSING_IN_OUT', 'OTHER') then
    raise exception 'Chọn cách giải quyết.' using errcode = '22023';
  end if;
  if v_reason is null then
    raise exception 'Nhập lý do để hoàn tất.' using errcode = '22023';
  end if;
  if v_type = 'COUNTED_OK' and (v_basis is null or v_basis not in ('SYSTEM', 'COUNTED')) then
    raise exception 'Chọn số đúng: tồn hệ thống hay nhân viên đếm.' using errcode = '22023';
  end if;
  if v_type <> 'COUNTED_OK' then
    v_basis := null;
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
    raise exception 'Nhập chi tiết lệch theo sản phẩm.' using errcode = '22023';
  end if;
  if jsonb_array_length(p_lines) > 200 then
    raise exception 'Mỗi phiếu tối đa 200 sản phẩm.' using errcode = '22023';
  end if;

  select * into v_row from public.pos_gold_fund_discrepancies where id = p_id for update;
  if v_row.id is null then
    raise exception 'Không tìm thấy phiếu lệch.' using errcode = '22023';
  end if;
  perform pos_private.assert_doc_branch(v_row.branch_id);
  if v_row.status <> 'OPEN' then
    raise exception 'Phiếu lệch không còn mở.' using errcode = 'P0001';
  end if;
  if v_basis = 'COUNTED' and v_row.branch_id is distinct from pos_private.require_current_branch_id() then
    raise exception 'Chuyển sang cơ sở của phiếu % để điều chỉnh.', v_row.code using errcode = '22023';
  end if;

  for v_line in select value from jsonb_array_elements(p_lines) loop
    begin
      v_sku := (v_line->>'skuId')::uuid;
    exception when others then
      v_sku := null;
    end;
    begin
      v_qty := (v_line->>'quantity')::integer;
    exception when others then
      v_qty := null;
    end;
    if v_sku is null or not exists (select 1 from public.pos_skus where id = v_sku) then
      raise exception 'Sản phẩm trong chi tiết lệch không hợp lệ.' using errcode = '22023';
    end if;
    if v_qty is null or v_qty = 0 then
      raise exception 'Số lượng lệch từng dòng phải khác 0.' using errcode = '22023';
    end if;
    if v_sku = any (v_seen) then
      raise exception 'Trùng sản phẩm trong chi tiết lệch.' using errcode = '22023';
    end if;
    v_seen := array_append(v_seen, v_sku);
    v_group := pos_private.gold_fund_group(v_sku);
    if v_group = 'JEWELRY' then
      v_sum_j := v_sum_j + v_qty;
    elsif v_group = 'INVESTMENT' then
      v_sum_i := v_sum_i + v_qty;
    else
      v_sum_o := v_sum_o + v_qty;
    end if;
  end loop;

  if v_sum_j <> v_row.diff_jewelry or v_sum_i <> v_row.diff_investment or v_sum_o <> v_row.diff_other then
    raise exception 'Tổng chi tiết chưa khớp lệch: trang sức % / %, tích trữ % / %, loại khác % / %.',
      v_sum_j, v_row.diff_jewelry, v_sum_i, v_row.diff_investment, v_sum_o, v_row.diff_other
      using errcode = '22023';
  end if;

  v_content := 'Điều chỉnh kiểm kê ' || v_row.code;
  for v_line in select value from jsonb_array_elements(p_lines) loop
    v_sku := (v_line->>'skuId')::uuid;
    v_qty := (v_line->>'quantity')::integer;
    v_group := pos_private.gold_fund_group(v_sku);
    v_txn_id := null;
    v_ledger_id := null;

    if v_basis = 'COUNTED' then
      select sku into v_sku_code from public.pos_skus where id = v_sku;
      if v_qty < 0 then
        select quantity into v_have
        from public.pos_employee_gold_stock
        where account_id = v_row.gold_account_id and sku_id = v_sku
        for update;
        if coalesce(v_have, 0) < -v_qty then
          raise exception 'GOLD_FUND_INSUFFICIENT: Quỹ vàng không đủ % để điều chỉnh: đang có %, cần %.',
            v_sku_code, coalesce(v_have, 0), -v_qty using errcode = 'P0001';
        end if;
        select quantity into v_store
        from public.pos_inventory_stock
        where sku_id = v_sku and branch_id = v_row.branch_id;
        if coalesce(v_store, 0) < -v_qty then
          raise exception 'STOCK_INSUFFICIENT: Kho không đủ % để điều chỉnh: đang có %, cần %.',
            v_sku_code, coalesce(v_store, 0), -v_qty using errcode = 'P0001';
        end if;
      end if;

      v_adj := pos_private.adjust_stock(
        'gold_disc:' || v_row.id::text || ':' || v_sku::text,
        v_sku,
        v_qty,
        v_content || ' - ' || v_reason
      );
      select t.id into v_txn_id
      from public.pos_inventory_transactions t
      where t.reference_type = 'ADJUSTMENT' and t.reference_id = (v_adj->>'adjustment_id')::uuid
      order by t.created_at desc
      limit 1;

      v_ledger_id := pos_private.employee_gold_post(
        v_row.gold_account_id, v_sku, 'FUND_COUNT_ADJUST',
        case when v_qty > 0 then 'IN' else 'OUT' end,
        abs(v_qty), v_content, v_email, now(), v_reason,
        'gold_fund_discrepancy', v_row.id, v_row.code,
        'pos_inventory_transactions', v_txn_id
      );
    end if;

    insert into public.pos_gold_fund_discrepancy_lines (
      discrepancy_id, branch_id, sku_id, fund_group, quantity, fund_ledger_id, inventory_txn_id, created_by_email
    ) values (
      v_row.id, v_row.branch_id, v_sku, v_group, v_qty, v_ledger_id, v_txn_id, v_email
    );
    v_lines_out := v_lines_out || jsonb_build_object(
      'skuId', v_sku, 'quantity', v_qty, 'group', v_group, 'ledgerId', v_ledger_id, 'inventoryTxnId', v_txn_id
    );
  end loop;

  update public.pos_gold_fund_discrepancies
  set status = 'RESOLVED',
      resolution_type = v_type,
      resolution_basis = v_basis,
      resolution_reason = v_reason,
      resolved_by_email = v_email,
      resolved_at = now(),
      admin_seen_at = coalesce(admin_seen_at, now())
  where id = v_row.id;

  insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
  values (
    v_email, 'GOLD_FUND_DISCREPANCY_RESOLVE', 'gold_fund_discrepancy', v_row.id, v_reason,
    jsonb_build_object('code', v_row.code, 'type', v_type, 'basis', v_basis, 'phase', v_row.phase,
      'diffJewelry', v_row.diff_jewelry, 'diffInvestment', v_row.diff_investment, 'diffOther', v_row.diff_other,
      'owner', v_row.owner_email, 'lines', v_lines_out)
  );

  return jsonb_build_object('ok', true, 'code', v_row.code, 'basis', v_basis, 'lines', v_lines_out);
end;
$function$;

revoke all on function public.pos_gold_fund_resolve_discrepancy(uuid, text, text, text, jsonb) from public, anon;
grant execute on function public.pos_gold_fund_resolve_discrepancy(uuid, text, text, text, jsonb) to authenticated, service_role;

-- 5. Gợi ý SKU cho chi tiết lệch
create or replace function public.pos_gold_fund_discrepancy_sku_options(p_id uuid, p_query text default null)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
set row_security to 'off'
as $function$
declare
  v_row public.pos_gold_fund_discrepancies%rowtype;
  v_q text := nullif(trim(coalesce(p_query, '')), '');
  v_items jsonb;
begin
  perform pos_private.require_admin();
  select * into v_row from public.pos_gold_fund_discrepancies where id = p_id;
  if v_row.id is null then
    raise exception 'Không tìm thấy phiếu lệch.' using errcode = '22023';
  end if;
  perform pos_private.assert_doc_branch(v_row.branch_id);

  select coalesce(jsonb_agg(jsonb_build_object(
    'skuId', x.id, 'skuCode', x.sku, 'skuName', x.name,
    'group', pos_private.gold_fund_group(x.id),
    'fundQty', coalesce(x.fund_qty, 0), 'storeQty', coalesce(x.store_qty, 0)
  ) order by x.sku), '[]'::jsonb)
  into v_items
  from (
    select s.id, s.sku, s.name, g.quantity as fund_qty, st.quantity as store_qty
    from public.pos_skus s
    left join public.pos_employee_gold_stock g on g.account_id = v_row.gold_account_id and g.sku_id = s.id
    left join public.pos_inventory_stock st on st.sku_id = s.id and st.branch_id = v_row.branch_id
    where (v_q is null and coalesce(g.quantity, 0) <> 0)
       or (v_q is not null and (s.sku ilike '%' || v_q || '%' or s.name ilike '%' || v_q || '%'))
    order by s.sku
    limit case when v_q is null then 500 else 30 end
  ) x;

  return jsonb_build_object('items', v_items);
end;
$function$;

revoke all on function public.pos_gold_fund_discrepancy_sku_options(uuid, text) from public, anon;
grant execute on function public.pos_gold_fund_discrepancy_sku_options(uuid, text) to authenticated, service_role;

-- 6. Danh sách phiếu lệch vàng: thêm phase, căn cứ, chi tiết SKU
create or replace function public.pos_gold_fund_list_discrepancies(p_status text default 'OPEN', p_limit integer default 10, p_offset integer default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
set row_security to 'off'
as $function$
declare
  v_items jsonb;
  v_total integer;
begin
  perform pos_private.require_admin();
  select count(*) into v_total
  from public.pos_gold_fund_discrepancies d
  where d.branch_id = (select pos_private.require_current_branch_id())
    and (p_status is null or d.status = p_status);

  select coalesce(jsonb_agg(row_to_json(t)::jsonb), '[]'::jsonb) into v_items
  from (
    select d.id, d.code, d.status, d.phase, d.owner_email as "ownerEmail", d.owner_name as "ownerName",
           d.login_email as "loginEmail", d.session_opened_at as "sessionOpenedAt", d.created_at as "createdAt",
           d.system_jewelry as "systemJewelry", d.system_investment as "systemInvestment", d.system_other as "systemOther",
           d.counted_jewelry as "countedJewelry", d.counted_investment as "countedInvestment", d.counted_other as "countedOther",
           d.diff_jewelry as "diffJewelry", d.diff_investment as "diffInvestment", d.diff_other as "diffOther",
           d.resolution_type as "resolutionType", d.resolution_basis as "resolutionBasis",
           d.resolution_reason as "resolutionReason",
           d.resolved_by_email as "resolvedByEmail", d.resolved_at as "resolvedAt",
           (select coalesce(jsonb_agg(jsonb_build_object(
              'skuId', l.sku_id, 'skuCode', s.sku, 'skuName', s.name, 'group', l.fund_group, 'quantity', l.quantity
            ) order by s.sku), '[]'::jsonb)
            from public.pos_gold_fund_discrepancy_lines l
            join public.pos_skus s on s.id = l.sku_id
            where l.discrepancy_id = d.id) as lines
    from public.pos_gold_fund_discrepancies d
    where d.branch_id = (select pos_private.require_current_branch_id())
      and (p_status is null or d.status = p_status)
    order by d.created_at desc
    limit greatest(p_limit, 1) offset greatest(p_offset, 0)
  ) t;

  return jsonb_build_object('items', v_items, 'total', v_total, 'limit', p_limit, 'offset', p_offset);
end;
$function$;

-- 7. Đóng ca quỹ vàng chính
create or replace function public.pos_gold_fund_shift_close(
  p_expected_jewelry integer,
  p_expected_investment integer,
  p_expected_other integer,
  p_counted_jewelry integer,
  p_counted_investment integer,
  p_counted_other integer
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $function$
declare
  v_email text;
  v_acc public.pos_employee_gold_accounts%rowtype;
  v_sid uuid := pos_private.current_auth_session_id();
  v_row public.pos_gold_fund_sessions%rowtype;
  v_system jsonb;
  v_sj integer;
  v_si integer;
  v_so integer;
  v_disc text;
begin
  v_email := pos_private.require_pos_user();
  v_acc := pos_private.gold_fund_my_account();
  if v_acc.id is null or v_acc.fund_role <> 'MAIN' then
    raise exception 'Chỉ quỹ vàng chính đóng ca.' using errcode = '42501';
  end if;
  if p_counted_jewelry is null or p_counted_jewelry < 0
     or p_counted_investment is null or p_counted_investment < 0
     or p_counted_other is null or p_counted_other < 0 then
    raise exception 'Số lượng kiểm kê không hợp lệ.' using errcode = '22023';
  end if;

  perform pos_private.gold_fund_reconcile();
  select * into v_row
  from public.pos_gold_fund_sessions
  where gold_account_id = v_acc.id and status = 'ACTIVE'
    and (v_sid is null or auth_session_id is not distinct from v_sid)
  for update;
  if v_row.id is null then
    raise exception 'GOLD_FUND_SESSION_REQUIRED: Phiên quỹ vàng đã đóng. Tải lại trang.' using errcode = 'P0001';
  end if;

  v_system := pos_private.gold_fund_group_totals(v_acc.id, false);
  v_sj := (v_system->>'jewelry')::integer;
  v_si := (v_system->>'investment')::integer;
  v_so := (v_system->>'other')::integer;
  if v_sj is distinct from p_expected_jewelry or v_si is distinct from p_expected_investment
     or v_so is distinct from p_expected_other then
    raise exception 'GOLD_FUND_STOCK_CHANGED: Tồn vừa thay đổi (trang sức %, tích trữ %, loại khác %). Kiểm kê lại.',
      v_sj, v_si, v_so using errcode = 'P0001';
  end if;

  update public.pos_gold_fund_sessions
  set status = 'CLOSED', closed_at = now(), close_reason = 'shift_close', close_check = 'CHECKED',
      close_system_jewelry = v_sj, close_system_investment = v_si, close_system_other = v_so,
      close_counted_jewelry = p_counted_jewelry, close_counted_investment = p_counted_investment,
      close_counted_other = p_counted_other,
      close_diff_jewelry = p_counted_jewelry - v_sj,
      close_diff_investment = p_counted_investment - v_si,
      close_diff_other = p_counted_other - v_so
  where id = v_row.id
  returning * into v_row;

  update public.pos_gold_fund_sessions
  set status = 'CLOSED', closed_at = now(), close_reason = 'main_closed'
  where parent_session_id = v_row.id and status = 'ACTIVE';

  if v_row.close_diff_jewelry <> 0 or v_row.close_diff_investment <> 0 or v_row.close_diff_other <> 0 then
    v_disc := pos_private.next_doc_no('GOLD_DISC');
    insert into public.pos_gold_fund_discrepancies (
      code, branch_id, session_id, gold_account_id, login_email, owner_email, owner_name, session_opened_at,
      system_jewelry, system_investment, system_other,
      counted_jewelry, counted_investment, counted_other,
      diff_jewelry, diff_investment, diff_other, phase
    ) values (
      v_disc, v_row.branch_id, v_row.id, v_acc.id, v_email, v_row.owner_email, v_row.owner_name, v_row.opened_at,
      v_sj, v_si, v_so,
      p_counted_jewelry, p_counted_investment, p_counted_other,
      v_row.close_diff_jewelry, v_row.close_diff_investment, v_row.close_diff_other, 'CLOSING'
    );
  end if;

  insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
  values (
    v_email, 'GOLD_FUND_SHIFT_CLOSE', 'gold_fund_session', v_row.id, 'Đóng ca quỹ vàng chính',
    jsonb_build_object('owner', v_row.owner_email,
      'system', jsonb_build_object('jewelry', v_sj, 'investment', v_si, 'other', v_so),
      'counted', jsonb_build_object('jewelry', p_counted_jewelry, 'investment', p_counted_investment, 'other', p_counted_other),
      'discrepancyCode', v_disc)
  );

  return jsonb_build_object('ok', true, 'closedAt', v_row.closed_at, 'discrepancyCode', v_disc);
end;
$function$;

revoke all on function public.pos_gold_fund_shift_close(integer, integer, integer, integer, integer, integer) from public, anon;
grant execute on function public.pos_gold_fund_shift_close(integer, integer, integer, integer, integer, integer) to authenticated, service_role;

-- 8. Đóng ca quỹ tiền chính
create or replace function public.pos_cash_fund_shift_close(
  p_expected_cash_dong bigint,
  p_expected_bank_dong bigint,
  p_counted_cash_dong bigint,
  p_counted_bank_dong bigint
)
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $function$
declare
  v_email text;
  v_qt public.pos_employee_cash_accounts%rowtype;
  v_sid uuid := pos_private.current_auth_session_id();
  v_row public.pos_cash_fund_sessions%rowtype;
  v_cash bigint;
  v_bank bigint;
  v_disc text;
begin
  v_email := pos_private.require_pos_user();
  select * into v_qt from pos_private.cash_fund_my_qt();
  if v_qt.id is null or v_qt.fund_role <> 'MAIN' then
    raise exception 'Chỉ quỹ tiền chính đóng ca.' using errcode = '42501';
  end if;
  if p_counted_cash_dong is null or p_counted_cash_dong < 0
     or p_counted_bank_dong is null or p_counted_bank_dong < 0 then
    raise exception 'Số tiền kiểm kê không hợp lệ.' using errcode = '22023';
  end if;

  perform pos_private.cash_fund_reconcile();
  select * into v_row
  from public.pos_cash_fund_sessions
  where qt_account_id = v_qt.id and status = 'ACTIVE'
    and (v_sid is null or auth_session_id is not distinct from v_sid)
  for update;
  if v_row.id is null then
    raise exception 'CASH_FUND_SESSION_REQUIRED: Phiên quỹ tiền đã đóng. Tải lại trang.' using errcode = 'P0001';
  end if;

  select balance_dong into v_cash from public.pos_cash_accounts where id = v_qt.store_cash_account_id for update;
  select balance_dong into v_bank from public.pos_cash_accounts where id = v_qt.store_bank_account_id for update;
  if v_cash is distinct from p_expected_cash_dong or v_bank is distinct from p_expected_bank_dong then
    raise exception 'CASH_FUND_BALANCE_CHANGED: Số dư vừa thay đổi (tiền mặt % đ, ngân hàng % đ). Kiểm kê lại.',
      pos_private.fmt_dong(v_cash), pos_private.fmt_dong(v_bank)
      using errcode = 'P0001';
  end if;

  update public.pos_cash_fund_sessions
  set status = 'CLOSED', closed_at = now(), close_reason = 'shift_close', close_check = 'CHECKED',
      close_expected_cash_dong = v_cash, close_expected_bank_dong = v_bank,
      close_counted_cash_dong = p_counted_cash_dong, close_counted_bank_dong = p_counted_bank_dong,
      close_diff_cash_dong = p_counted_cash_dong - v_cash,
      close_diff_bank_dong = p_counted_bank_dong - v_bank
  where id = v_row.id
  returning * into v_row;

  update public.pos_cash_fund_sessions
  set status = 'CLOSED', closed_at = now(), close_reason = 'main_closed'
  where parent_session_id = v_row.id and status = 'ACTIVE';

  if v_row.close_diff_cash_dong <> 0 or v_row.close_diff_bank_dong <> 0 then
    v_disc := pos_private.next_doc_no('CASH_DISC');
    insert into public.pos_cash_fund_discrepancies (
      code, branch_id, session_id, qt_account_id, login_email, owner_email, owner_name, session_opened_at,
      expected_cash_dong, expected_bank_dong, counted_cash_dong, counted_bank_dong,
      diff_cash_dong, diff_bank_dong, phase
    ) values (
      v_disc, v_row.branch_id, v_row.id, v_qt.id, v_email, v_row.owner_email, v_row.owner_name, v_row.opened_at,
      v_cash, v_bank, p_counted_cash_dong, p_counted_bank_dong,
      v_row.close_diff_cash_dong, v_row.close_diff_bank_dong, 'CLOSING'
    );
  end if;

  insert into public.pos_audit_log(actor_email, action, entity_type, entity_id, reason, payload)
  values (
    v_email, 'CASH_FUND_SHIFT_CLOSE', 'cash_fund_session', v_row.id, 'Đóng ca quỹ tiền chính',
    jsonb_build_object('owner', v_row.owner_email,
      'expectedCash', v_cash, 'expectedBank', v_bank,
      'countedCash', p_counted_cash_dong, 'countedBank', p_counted_bank_dong,
      'discrepancyCode', v_disc)
  );

  return jsonb_build_object('ok', true, 'closedAt', v_row.closed_at, 'discrepancyCode', v_disc);
end;
$function$;

revoke all on function public.pos_cash_fund_shift_close(bigint, bigint, bigint, bigint) from public, anon;
grant execute on function public.pos_cash_fund_shift_close(bigint, bigint, bigint, bigint) to authenticated, service_role;

-- 9. Session json quỹ tiền: thêm kết quả đóng ca
create or replace function pos_private.cash_fund_session_json(p_row pos_cash_fund_sessions)
returns jsonb
language sql
stable
security definer
set search_path to 'public'
as $function$
  select case when p_row.id is null then null else jsonb_build_object(
    'id', p_row.id,
    'qtAccountId', p_row.qt_account_id,
    'qtAccountCode', (select a.code from public.pos_employee_cash_accounts a where a.id = p_row.qt_account_id),
    'qtAccountName', (select a.name from public.pos_employee_cash_accounts a where a.id = p_row.qt_account_id),
    'fundRole', p_row.fund_role,
    'loginEmail', p_row.login_email,
    'ownerEmail', p_row.owner_email,
    'ownerName', p_row.owner_name,
    'status', p_row.status,
    'openedAt', p_row.opened_at,
    'closedAt', p_row.closed_at,
    'closeReason', p_row.close_reason,
    'openingCashDong', p_row.opening_cash_dong,
    'openingBankDong', p_row.opening_bank_dong,
    'countedCashDong', p_row.counted_cash_dong,
    'countedBankDong', p_row.counted_bank_dong,
    'diffCashDong', p_row.diff_cash_dong,
    'diffBankDong', p_row.diff_bank_dong,
    'parentSessionId', p_row.parent_session_id,
    'closeCheck', p_row.close_check,
    'closeExpectedCashDong', p_row.close_expected_cash_dong,
    'closeExpectedBankDong', p_row.close_expected_bank_dong,
    'closeCountedCashDong', p_row.close_counted_cash_dong,
    'closeCountedBankDong', p_row.close_counted_bank_dong,
    'closeDiffCashDong', p_row.close_diff_cash_dong,
    'closeDiffBankDong', p_row.close_diff_bank_dong
  ) end
$function$;

-- 10. Danh sách lệch quỹ tiền: thêm phase + createdAt
create or replace function public.pos_cash_fund_discrepancy_list(p_status text default 'OPEN', p_from date default null, p_to date default null, p_owner_email text default null, p_limit integer default 10, p_offset integer default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
set row_security to 'off'
as $function$
declare
  v_status text := upper(trim(coalesce(p_status, 'OPEN')));
  v_owner text := nullif(lower(trim(coalesce(p_owner_email, ''))), '');
  v_from timestamptz := case when p_from is null then null else (p_from::timestamp at time zone 'Asia/Ho_Chi_Minh') end;
  v_to timestamptz := case when p_to is null then null else ((p_to + 1)::timestamp at time zone 'Asia/Ho_Chi_Minh') end;
  v_limit int := greatest(1, least(coalesce(p_limit, 10), 100));
  v_offset int := greatest(0, coalesce(p_offset, 0));
  v_total int;
  v_items jsonb;
  v_owners jsonb;
begin
  perform pos_private.require_admin_reader();
  if v_status not in ('OPEN', 'RESOLVED') then
    raise exception 'Trạng thái không hợp lệ.' using errcode = '22023';
  end if;

  select count(*)::int into v_total
  from public.pos_cash_fund_discrepancies d
  where d.branch_id = (select pos_private.require_current_branch_id())
    and d.status = v_status
    and (v_owner is null or d.owner_email = v_owner)
    and (v_from is null or coalesce(d.resolved_at, d.session_opened_at) >= v_from)
    and (v_to is null or coalesce(d.resolved_at, d.session_opened_at) < v_to);

  select coalesce(jsonb_agg(row_to_json(t)::jsonb), '[]'::jsonb)
  into v_items
  from (
    select d.id, d.code, d.status, d.phase, d.created_at as "createdAt",
      d.login_email as "loginEmail", d.owner_email as "ownerEmail", d.owner_name as "ownerName",
      d.session_opened_at as "sessionOpenedAt",
      d.expected_cash_dong as "expectedCashDong", d.expected_bank_dong as "expectedBankDong",
      d.counted_cash_dong as "countedCashDong", d.counted_bank_dong as "countedBankDong",
      d.diff_cash_dong as "diffCashDong", d.diff_bank_dong as "diffBankDong",
      d.resolution_type as "resolutionType", d.resolution_basis as "resolutionBasis",
      d.resolution_reason as "resolutionReason",
      d.resolved_by_email as "resolvedByEmail", d.resolved_at as "resolvedAt",
      a.code as "qtAccountCode", a.name as "qtAccountName"
    from public.pos_cash_fund_discrepancies d
    join public.pos_employee_cash_accounts a on a.id = d.qt_account_id
    where d.branch_id = (select pos_private.require_current_branch_id())
      and d.status = v_status
      and (v_owner is null or d.owner_email = v_owner)
      and (v_from is null or coalesce(d.resolved_at, d.session_opened_at) >= v_from)
      and (v_to is null or coalesce(d.resolved_at, d.session_opened_at) < v_to)
    order by coalesce(d.resolved_at, d.created_at) desc
    limit v_limit offset v_offset
  ) t;

  select coalesce(jsonb_agg(jsonb_build_object('email', o.owner_email, 'name', o.owner_name) order by o.owner_name), '[]'::jsonb)
  into v_owners
  from (
    select distinct on (owner_email) owner_email, owner_name
    from public.pos_cash_fund_discrepancies
    order by owner_email, created_at desc
  ) o;

  return jsonb_build_object('items', v_items, 'total', v_total, 'limit', v_limit, 'offset', v_offset, 'owners', v_owners);
end;
$function$;

-- 11. Phiên chưa kiểm tồn / lịch sử phiên cho admin
create or replace function public.pos_gold_fund_session_list(
  p_unchecked_only boolean default false,
  p_limit integer default 10,
  p_offset integer default 0
)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
set row_security to 'off'
as $function$
declare
  v_limit int := greatest(1, least(coalesce(p_limit, 10), 100));
  v_offset int := greatest(0, coalesce(p_offset, 0));
  v_total int;
  v_items jsonb;
begin
  perform pos_private.require_admin_reader();

  select count(*)::int into v_total
  from public.pos_gold_fund_sessions s
  where s.branch_id = (select pos_private.require_current_branch_id())
    and s.fund_role = 'MAIN'
    and (not coalesce(p_unchecked_only, false) or s.close_check = 'UNCHECKED');

  select coalesce(jsonb_agg(row_to_json(t)::jsonb), '[]'::jsonb) into v_items
  from (
    select s.id, a.code as "accountCode", a.name as "accountName",
           s.login_email as "loginEmail", s.owner_email as "ownerEmail", s.owner_name as "ownerName",
           s.status, s.opened_at as "openedAt", s.closed_at as "closedAt",
           s.close_reason as "closeReason", s.close_check as "closeCheck",
           s.diff_jewelry as "openDiffJewelry", s.diff_investment as "openDiffInvestment", s.diff_other as "openDiffOther",
           s.close_diff_jewelry as "closeDiffJewelry", s.close_diff_investment as "closeDiffInvestment",
           s.close_diff_other as "closeDiffOther"
    from public.pos_gold_fund_sessions s
    join public.pos_employee_gold_accounts a on a.id = s.gold_account_id
    where s.branch_id = (select pos_private.require_current_branch_id())
      and s.fund_role = 'MAIN'
      and (not coalesce(p_unchecked_only, false) or s.close_check = 'UNCHECKED')
    order by s.opened_at desc
    limit v_limit offset v_offset
  ) t;

  return jsonb_build_object('items', v_items, 'total', v_total, 'limit', v_limit, 'offset', v_offset);
end;
$function$;

revoke all on function public.pos_gold_fund_session_list(boolean, integer, integer) from public, anon;
grant execute on function public.pos_gold_fund_session_list(boolean, integer, integer) to authenticated, service_role;

create or replace function public.pos_cash_fund_unchecked_sessions(p_limit integer default 10, p_offset integer default 0)
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
set row_security to 'off'
as $function$
declare
  v_limit int := greatest(1, least(coalesce(p_limit, 10), 100));
  v_offset int := greatest(0, coalesce(p_offset, 0));
  v_total int;
  v_items jsonb;
begin
  perform pos_private.require_admin_reader();

  select count(*)::int into v_total
  from public.pos_cash_fund_sessions s
  where s.branch_id = (select pos_private.require_current_branch_id())
    and s.fund_role = 'MAIN' and s.close_check = 'UNCHECKED';

  select coalesce(jsonb_agg(pos_private.cash_fund_session_json(x) order by x.opened_at desc), '[]'::jsonb)
  into v_items
  from (
    select s.* from public.pos_cash_fund_sessions s
    where s.branch_id = (select pos_private.require_current_branch_id())
      and s.fund_role = 'MAIN' and s.close_check = 'UNCHECKED'
    order by s.opened_at desc
    limit v_limit offset v_offset
  ) x;

  return jsonb_build_object('items', v_items, 'total', v_total, 'limit', v_limit, 'offset', v_offset);
end;
$function$;

revoke all on function public.pos_cash_fund_unchecked_sessions(integer, integer) from public, anon;
grant execute on function public.pos_cash_fund_unchecked_sessions(integer, integer) to authenticated, service_role;

-- 12. Badge + đánh dấu đã xem: cộng phiên chưa kiểm tồn
create or replace function public.pos_gold_fund_discrepancy_badge()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
set row_security to 'off'
as $function$
declare
  v_unseen integer;
  v_open integer;
  v_unchecked integer;
begin
  perform pos_private.require_admin();
  select count(*) filter (where admin_seen_at is null), count(*)
    into v_unseen, v_open
  from public.pos_gold_fund_discrepancies
  where status = 'OPEN';
  select count(*) into v_unchecked
  from public.pos_gold_fund_sessions
  where close_check = 'UNCHECKED' and unchecked_seen_at is null;
  return jsonb_build_object('unseen', v_unseen, 'open', v_open, 'uncheckedUnseen', v_unchecked);
end;
$function$;

create or replace function public.pos_gold_fund_mark_discrepancies_seen()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $function$
begin
  perform pos_private.require_admin();
  update public.pos_gold_fund_discrepancies
  set admin_seen_at = now()
  where status = 'OPEN' and admin_seen_at is null;
  update public.pos_gold_fund_sessions
  set unchecked_seen_at = now()
  where close_check = 'UNCHECKED' and unchecked_seen_at is null;
  return jsonb_build_object('ok', true);
end;
$function$;

create or replace function public.pos_cash_fund_discrepancy_badge()
returns jsonb
language plpgsql
stable
security definer
set search_path to 'public'
set row_security to 'off'
as $function$
begin
  perform pos_private.require_pos_user();
  if not public.tlkv_can_admin_read() then
    return jsonb_build_object('unseen', 0, 'open', 0, 'uncheckedUnseen', 0);
  end if;
  return (
    select jsonb_build_object(
      'unseen', count(*) filter (where admin_seen_at is null),
      'open', count(*),
      'uncheckedUnseen', (
        select count(*) from public.pos_cash_fund_sessions
        where close_check = 'UNCHECKED' and unchecked_seen_at is null
      )
    )
    from public.pos_cash_fund_discrepancies
    where status = 'OPEN'
  );
end;
$function$;

create or replace function public.pos_cash_fund_discrepancy_mark_seen()
returns jsonb
language plpgsql
security definer
set search_path to 'public'
set row_security to 'off'
as $function$
declare
  v_n int;
  v_m int;
begin
  perform pos_private.require_admin_reader();
  update public.pos_cash_fund_discrepancies
  set admin_seen_at = now()
  where status = 'OPEN' and admin_seen_at is null;
  get diagnostics v_n = row_count;
  update public.pos_cash_fund_sessions
  set unchecked_seen_at = now()
  where close_check = 'UNCHECKED' and unchecked_seen_at is null;
  get diagnostics v_m = row_count;
  return jsonb_build_object('ok', true, 'marked', v_n + v_m);
end;
$function$;
-- END - ECO0692_ANHNT - P26 - 28/12/2026
