-- P18: Quản lý chương trình giảm giá / Voucher (TLKV POS)
-- Đã apply lên Supabase Production 2026-12-22 (PO phê duyệt).
-- Tuân thủ §32.1 Data API GRANT: explicit GRANT cho authenticated & service_role, KHÔNG grant anon, bật RLS + policy.

-- 1. Bảng quản lý voucher
create table if not exists public.pos_vouchers (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  name text not null,
  description text,
  apply_group text not null check (apply_group in ('JEWELRY', 'GOLD_INVESTMENT')),
  discount_scope text not null check (discount_scope in ('ORDER_TOTAL', 'ITEM_UNIT_PRICE', 'ITEM_LABOR_FEE')),
  discount_type text not null check (discount_type in ('PERCENT', 'FIXED_AMOUNT')),
  discount_value numeric(14, 4) not null check (discount_value > 0),
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  is_active boolean not null default true,
  created_by text,
  updated_by text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint pos_vouchers_code_upper check (code = upper(trim(code)) and length(code) between 2 and 40),
  constraint pos_vouchers_time_range check (ends_at > starts_at),
  constraint pos_vouchers_percent_bound check (
    discount_type <> 'PERCENT' or discount_value <= 100
  ),
  constraint pos_vouchers_fixed_integer check (
    discount_type <> 'FIXED_AMOUNT' or discount_value = trunc(discount_value)
  )
);

create unique index if not exists idx_pos_vouchers_code_unique on public.pos_vouchers (code);
create index if not exists idx_pos_vouchers_active_window on public.pos_vouchers (is_active, apply_group, starts_at, ends_at);

-- §32.1 Data API GRANT (bắt buộc trong cùng migration)
revoke all on public.pos_vouchers from anon;
grant select, insert, update on public.pos_vouchers to authenticated;
grant select, insert, update, delete on public.pos_vouchers to service_role;

alter table public.pos_vouchers enable row level security;

drop policy if exists pos_vouchers_read_authenticated on public.pos_vouchers;
create policy pos_vouchers_read_authenticated on public.pos_vouchers
  for select to authenticated
  using (true);

drop policy if exists pos_vouchers_write_admin on public.pos_vouchers;
create policy pos_vouchers_write_admin on public.pos_vouchers
  for all to authenticated
  using (public.tlkv_is_admin())
  with check (public.tlkv_is_admin());

-- 2. Bảng snapshot voucher trên hóa đơn bán (bất biến theo thời điểm giao dịch)
create table if not exists public.pos_sale_voucher_snapshots (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.pos_sales(id) on delete restrict,
  voucher_id uuid not null references public.pos_vouchers(id) on delete restrict,
  voucher_code text not null,
  voucher_name text not null,
  apply_group text not null check (apply_group in ('JEWELRY', 'GOLD_INVESTMENT')),
  discount_scope text not null check (discount_scope in ('ORDER_TOTAL', 'ITEM_UNIT_PRICE', 'ITEM_LABOR_FEE')),
  discount_type text not null check (discount_type in ('PERCENT', 'FIXED_AMOUNT')),
  discount_value numeric(14, 4) not null,
  target_sale_item_id uuid references public.pos_sale_items(id) on delete restrict,
  target_sku_id uuid references public.pos_skus(id) on delete restrict,
  target_sku_snapshot text,
  target_product_name_snapshot text,
  base_amount_dong bigint not null check (base_amount_dong >= 0),
  max_discount_dong bigint not null check (max_discount_dong >= 0),
  actual_discount_dong bigint not null check (actual_discount_dong >= 0 and actual_discount_dong <= max_discount_dong),
  order_total_before_dong bigint not null check (order_total_before_dong >= 0),
  order_total_after_dong bigint not null check (order_total_after_dong >= 0),
  applied_at timestamptz not null default now()
);

create unique index if not exists idx_pos_sale_voucher_one_per_group
  on public.pos_sale_voucher_snapshots (sale_id, apply_group);
create index if not exists idx_pos_sale_voucher_sale_id
  on public.pos_sale_voucher_snapshots (sale_id);

-- §32.1 Data API GRANT
revoke all on public.pos_sale_voucher_snapshots from anon;
grant select on public.pos_sale_voucher_snapshots to authenticated;
grant select, insert, update, delete on public.pos_sale_voucher_snapshots to service_role;

alter table public.pos_sale_voucher_snapshots enable row level security;

drop policy if exists pos_sale_voucher_snapshots_read_authenticated on public.pos_sale_voucher_snapshots;
create policy pos_sale_voucher_snapshots_read_authenticated on public.pos_sale_voucher_snapshots
  for select to authenticated
  using (true);

-- 3. Mở rộng pos_sales để lưu tổng trước giảm và tổng giảm voucher (giữ total_dong là số phải thu cuối)
alter table public.pos_sales
  add column if not exists subtotal_before_discount_dong bigint,
  add column if not exists voucher_discount_dong bigint not null default 0;

-- 4. Helper phân loại nhóm voucher chuẩn (PO 2026-12-22)
create or replace function pos_private.resolve_voucher_group(p_metal_class text)
returns text
language sql
immutable
as $$
  select case upper(trim(coalesce(p_metal_class, '')))
    when 'GOLD_JEWELRY' then 'JEWELRY'
    when 'SILVER_JEWELRY' then 'JEWELRY'
    when 'GOLD_INVESTMENT' then 'GOLD_INVESTMENT'
    else null
  end;
$$;

-- 5. Backend validation & tính mức giảm voucher (Source of Truth — gọi trong pos_private.complete_sale)
create or replace function pos_private.validate_and_record_sale_vouchers(
  p_sale_id uuid,
  p_order_total_before_dong bigint,
  p_vouchers jsonb
)
returns bigint
language plpgsql
security definer
set search_path = public, pos_private
as $$
declare
  v_entry jsonb;
  v_voucher public.pos_vouchers%rowtype;
  v_seen_groups text[] := '{}';
  v_target_sku_id uuid;
  v_actual bigint;
  v_base bigint;
  v_raw_max bigint;
  v_max bigint;
  v_target_item record;
  v_total_discount bigint := 0;
  v_now timestamptz := now();
begin
  if p_vouchers is null or jsonb_typeof(p_vouchers) <> 'array' or jsonb_array_length(p_vouchers) = 0 then
    return 0;
  end if;

  if jsonb_array_length(p_vouchers) > 2 then
    raise exception 'Tối đa áp dụng 1 voucher Trang sức và 1 voucher Vàng tích trữ trên một hóa đơn.'
      using errcode = '22023';
  end if;

  for v_entry in select * from jsonb_array_elements(p_vouchers) loop
    select * into v_voucher
    from public.pos_vouchers
    where id = (v_entry->>'voucher_id')::uuid;

    if not found then
      raise exception 'Voucher không tồn tại.' using errcode = 'P0001';
    end if;
    if not v_voucher.is_active then
      raise exception 'Voucher % đã ngừng hoạt động.', v_voucher.code using errcode = '22023';
    end if;
    if v_now < v_voucher.starts_at then
      raise exception 'Voucher % chưa đến thời gian hiệu lực.', v_voucher.code using errcode = '22023';
    end if;
    if v_now > v_voucher.ends_at then
      raise exception 'Voucher % đã hết hạn sử dụng.', v_voucher.code using errcode = '22023';
    end if;
    if v_voucher.apply_group = any(v_seen_groups) then
      raise exception 'Không được áp dụng nhiều voucher cùng nhóm % trên một hóa đơn.', v_voucher.apply_group
        using errcode = '22023';
    end if;
    v_seen_groups := array_append(v_seen_groups, v_voucher.apply_group);

    v_actual := coalesce((v_entry->>'actual_discount_dong')::bigint, -1);
    if v_actual < 0 then
      raise exception 'Số tiền giảm thực tế không được âm.' using errcode = '22023';
    end if;

    v_target_sku_id := nullif(trim(coalesce(v_entry->>'target_sku_id', '')), '')::uuid;
    v_target_item := null;

    if v_voucher.discount_scope = 'ORDER_TOTAL' then
      select coalesce(sum(si.total_price_dong), 0)
      into v_base
      from public.pos_sale_items si
      join public.pos_skus s on s.id = si.sku_id
      left join public.products p on p.id = s.catalog_product_id
      where si.sale_id = p_sale_id
        and pos_private.resolve_voucher_group(p.metal_class) = v_voucher.apply_group;

      if v_base <= 0 then
        raise exception 'Hóa đơn không có sản phẩm hợp lệ cho voucher %.', v_voucher.code using errcode = '22023';
      end if;

      if v_voucher.discount_type = 'PERCENT' then
        v_raw_max := round((v_base::numeric * v_voucher.discount_value) / 100.0)::bigint;
      else
        v_raw_max := round(v_voucher.discount_value)::bigint;
      end if;
      v_max := greatest(0, least(v_raw_max, v_base));
    else
      if v_target_sku_id is null then
        raise exception 'Voucher % yêu cầu chọn 1 sản phẩm áp dụng.', v_voucher.code using errcode = '22023';
      end if;

      select si.id, si.sku_id, si.sku_snapshot, si.product_name_snapshot,
             si.quantity, si.unit_price_dong, si.labor_final_dong
      into v_target_item
      from public.pos_sale_items si
      join public.pos_skus s on s.id = si.sku_id
      left join public.products p on p.id = s.catalog_product_id
      where si.sale_id = p_sale_id
        and si.sku_id = v_target_sku_id
        and pos_private.resolve_voucher_group(p.metal_class) = v_voucher.apply_group
      limit 1;

      if not found then
        raise exception 'Sản phẩm được chọn cho voucher % không tồn tại trong hóa đơn hoặc sai nhóm.', v_voucher.code
          using errcode = '22023';
      end if;

      if v_voucher.discount_scope = 'ITEM_UNIT_PRICE' then
        v_base := greatest(0, v_target_item.unit_price_dong) * v_target_item.quantity;
      else
        v_base := greatest(0, coalesce(v_target_item.labor_final_dong, 0)) * v_target_item.quantity;
      end if;

      if v_base <= 0 then
        raise exception 'Thành phần được giảm của sản phẩm bằng 0 cho voucher %.', v_voucher.code
          using errcode = '22023';
      end if;

      if v_voucher.discount_type = 'PERCENT' then
        v_raw_max := round((v_base::numeric * v_voucher.discount_value) / 100.0)::bigint;
      else
        v_raw_max := round(v_voucher.discount_value * v_target_item.quantity)::bigint;
      end if;
      v_max := greatest(0, least(v_raw_max, v_base));
    end if;

    if v_actual > v_max then
      raise exception 'Số tiền giảm vượt quá mức tối đa của voucher %. Mức giảm tối đa được phép là % VNĐ.',
        v_voucher.code, v_max
        using errcode = '22023';
    end if;

    v_total_discount := v_total_discount + v_actual;

    insert into public.pos_sale_voucher_snapshots (
      sale_id, voucher_id, voucher_code, voucher_name, apply_group,
      discount_scope, discount_type, discount_value,
      target_sale_item_id, target_sku_id, target_sku_snapshot, target_product_name_snapshot,
      base_amount_dong, max_discount_dong, actual_discount_dong,
      order_total_before_dong, order_total_after_dong, applied_at
    ) values (
      p_sale_id, v_voucher.id, v_voucher.code, v_voucher.name, v_voucher.apply_group,
      v_voucher.discount_scope, v_voucher.discount_type, v_voucher.discount_value,
      case when v_voucher.discount_scope <> 'ORDER_TOTAL' then v_target_item.id else null end,
      case when v_voucher.discount_scope <> 'ORDER_TOTAL' then v_target_item.sku_id else null end,
      case when v_voucher.discount_scope <> 'ORDER_TOTAL' then v_target_item.sku_snapshot else null end,
      case when v_voucher.discount_scope <> 'ORDER_TOTAL' then v_target_item.product_name_snapshot else null end,
      v_base, v_max, v_actual,
      p_order_total_before_dong, greatest(0, p_order_total_before_dong - v_total_discount), v_now
    );
  end loop;

  return v_total_discount;
end;
$$;
