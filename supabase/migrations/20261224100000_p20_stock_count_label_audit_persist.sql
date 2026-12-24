-- P20 — Lưu phiên "Kiểm kê tem" theo tài khoản (PO 2026-12-24).
-- Bối cảnh: danh sách mã đã quét chỉ nằm trong React state → mất khi hết phiên đăng nhập 24h
-- (Admin Nguyễn Thuỳ Anh: logout 24/12 09:27 VN đang quét KK000274).
-- Quy tắc:
-- * Mỗi (phiên kiểm kê, tài khoản) có tối đa 1 phiên quét tem OPEN.
-- * Chỉ nút "Kết thúc kiểm kê tem" mới đóng phiên quét (status ENDED); logout/đóng tab không đóng.
-- * Đánh dấu / bỏ đánh dấu không đổi tồn kho, không đụng pos_stock_count_items.
-- Backup (00-BACKUP-ROLLBACK.md §3): migration chỉ tạo bảng/hàm MỚI, không sửa bảng/hàm hiện có.
-- §32.1: bảng chỉ dùng qua RPC SECURITY DEFINER → không grant anon/authenticated trên bảng;
--        grant service_role tường minh; RLS bật (không policy). EXECUTE RPC cho authenticated/service_role.

create table if not exists public.pos_stock_count_label_audits (
  id uuid primary key default gen_random_uuid(),
  count_id uuid not null references public.pos_stock_counts(id),
  actor_email text not null,
  status text not null default 'OPEN' check (status in ('OPEN', 'ENDED')),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  constraint pos_stock_count_label_audits_ended_check
    check ((status = 'OPEN' and ended_at is null) or (status = 'ENDED' and ended_at is not null))
);

create unique index if not exists pos_stock_count_label_audits_one_open
  on public.pos_stock_count_label_audits (count_id, actor_email)
  where status = 'OPEN';

create index if not exists pos_stock_count_label_audits_actor_open
  on public.pos_stock_count_label_audits (actor_email, started_at desc)
  where status = 'OPEN';

create table if not exists public.pos_stock_count_label_audit_marks (
  audit_id uuid not null references public.pos_stock_count_label_audits(id),
  sku_id uuid not null references public.pos_skus(id),
  marked_at timestamptz not null default clock_timestamp(),
  primary key (audit_id, sku_id)
);

-- Chỉ truy cập qua RPC.
revoke all on public.pos_stock_count_label_audits from anon, authenticated;
revoke all on public.pos_stock_count_label_audit_marks from anon, authenticated;
grant select, insert, update, delete on public.pos_stock_count_label_audits to service_role;
grant select, insert, update, delete on public.pos_stock_count_label_audit_marks to service_role;
alter table public.pos_stock_count_label_audits enable row level security;
alter table public.pos_stock_count_label_audit_marks enable row level security;

create or replace function pos_private.label_audit_json(p_audit_id uuid)
returns jsonb
language sql
stable
security definer
set search_path to ''
as $$
  select jsonb_build_object(
    'id', a.id,
    'countId', a.count_id,
    'status', a.status,
    'startedAt', a.started_at,
    'endedAt', a.ended_at,
    'skuIds', coalesce((
      select jsonb_agg(m.sku_id order by m.marked_at desc)
      from public.pos_stock_count_label_audit_marks m
      where m.audit_id = a.id
    ), '[]'::jsonb)
  )
  from public.pos_stock_count_label_audits a
  where a.id = p_audit_id;
$$;

create or replace function pos_private.get_label_audit(p_count_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_actor text;
  v_audit_id uuid;
begin
  v_actor := pos_private.require_pos_user();
  select a.id into v_audit_id
  from public.pos_stock_count_label_audits a
  where a.count_id = p_count_id and a.actor_email = v_actor and a.status = 'OPEN';
  if v_audit_id is null then
    return null;
  end if;
  return pos_private.label_audit_json(v_audit_id);
end;
$$;

create or replace function pos_private.current_label_audit()
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_actor text;
  v_audit_id uuid;
begin
  v_actor := pos_private.require_pos_user();
  select a.id into v_audit_id
  from public.pos_stock_count_label_audits a
  where a.actor_email = v_actor and a.status = 'OPEN'
  order by a.started_at desc
  limit 1;
  if v_audit_id is null then
    return null;
  end if;
  return pos_private.label_audit_json(v_audit_id);
end;
$$;

create or replace function pos_private.start_label_audit(p_count_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_actor text;
  v_audit_id uuid;
begin
  v_actor := pos_private.require_pos_user();
  perform 1 from public.pos_stock_counts c where c.id = p_count_id;
  if not found then
    raise exception 'Không tìm thấy phiên kiểm kê' using errcode = 'P0001';
  end if;

  insert into public.pos_stock_count_label_audits (count_id, actor_email)
  values (p_count_id, v_actor)
  on conflict (count_id, actor_email) where status = 'OPEN' do nothing;

  select a.id into v_audit_id
  from public.pos_stock_count_label_audits a
  where a.count_id = p_count_id and a.actor_email = v_actor and a.status = 'OPEN';

  return pos_private.label_audit_json(v_audit_id);
end;
$$;

create or replace function pos_private.set_label_audit_mark(
  p_count_id uuid,
  p_sku_id uuid,
  p_marked boolean
)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_actor text;
  v_audit_id uuid;
begin
  v_actor := pos_private.require_pos_user();
  select a.id into v_audit_id
  from public.pos_stock_count_label_audits a
  where a.count_id = p_count_id and a.actor_email = v_actor and a.status = 'OPEN'
  for update;
  if v_audit_id is null then
    raise exception 'Chưa bắt đầu kiểm kê tem cho phiên này' using errcode = 'P0001';
  end if;

  if p_marked then
    perform 1 from public.pos_stock_count_items i
    where i.count_id = p_count_id and i.sku_id = p_sku_id;
    if not found then
      raise exception 'SKU không thuộc phiên kiểm kê' using errcode = 'P0001';
    end if;
    insert into public.pos_stock_count_label_audit_marks (audit_id, sku_id, marked_at)
    values (v_audit_id, p_sku_id, clock_timestamp())
    on conflict (audit_id, sku_id) do update set marked_at = excluded.marked_at;
  else
    delete from public.pos_stock_count_label_audit_marks m
    where m.audit_id = v_audit_id and m.sku_id = p_sku_id;
  end if;

  return pos_private.label_audit_json(v_audit_id);
end;
$$;

create or replace function pos_private.end_label_audit(p_count_id uuid)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $$
declare
  v_actor text;
  v_audit_id uuid;
begin
  v_actor := pos_private.require_pos_user();
  update public.pos_stock_count_label_audits a
  set status = 'ENDED', ended_at = now()
  where a.count_id = p_count_id and a.actor_email = v_actor and a.status = 'OPEN'
  returning a.id into v_audit_id;
  if v_audit_id is null then
    return null;
  end if;
  return pos_private.label_audit_json(v_audit_id);
end;
$$;

create or replace function public.pos_get_label_audit(p_count_id uuid)
returns jsonb language sql security definer set search_path to ''
as $$ select pos_private.get_label_audit(p_count_id); $$;

create or replace function public.pos_current_label_audit()
returns jsonb language sql security definer set search_path to ''
as $$ select pos_private.current_label_audit(); $$;

create or replace function public.pos_start_label_audit(p_count_id uuid)
returns jsonb language sql security definer set search_path to ''
as $$ select pos_private.start_label_audit(p_count_id); $$;

create or replace function public.pos_set_label_audit_mark(p_count_id uuid, p_sku_id uuid, p_marked boolean)
returns jsonb language sql security definer set search_path to ''
as $$ select pos_private.set_label_audit_mark(p_count_id, p_sku_id, p_marked); $$;

create or replace function public.pos_end_label_audit(p_count_id uuid)
returns jsonb language sql security definer set search_path to ''
as $$ select pos_private.end_label_audit(p_count_id); $$;

revoke all on function pos_private.label_audit_json(uuid) from public, anon, authenticated;
revoke all on function pos_private.get_label_audit(uuid) from public, anon, authenticated;
revoke all on function pos_private.current_label_audit() from public, anon, authenticated;
revoke all on function pos_private.start_label_audit(uuid) from public, anon, authenticated;
revoke all on function pos_private.set_label_audit_mark(uuid, uuid, boolean) from public, anon, authenticated;
revoke all on function pos_private.end_label_audit(uuid) from public, anon, authenticated;

revoke all on function public.pos_get_label_audit(uuid) from public, anon;
revoke all on function public.pos_current_label_audit() from public, anon;
revoke all on function public.pos_start_label_audit(uuid) from public, anon;
revoke all on function public.pos_set_label_audit_mark(uuid, uuid, boolean) from public, anon;
revoke all on function public.pos_end_label_audit(uuid) from public, anon;
grant execute on function public.pos_get_label_audit(uuid) to authenticated, service_role;
grant execute on function public.pos_current_label_audit() to authenticated, service_role;
grant execute on function public.pos_start_label_audit(uuid) to authenticated, service_role;
grant execute on function public.pos_set_label_audit_mark(uuid, uuid, boolean) to authenticated, service_role;
grant execute on function public.pos_end_label_audit(uuid) to authenticated, service_role;
