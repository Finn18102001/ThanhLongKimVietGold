-- P15: atomic multi-SKU stock adjust (IN / OUT). Reuses pos_private.adjust_stock per line.
-- Snapshot: tlkv_backup_20261110.routines_p15_adjust (2026-12-14). No new tables.

create or replace function pos_private.adjust_stock_batch(
  p_idempotency_key text,
  p_direction text,
  p_reason text,
  p_lines jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cached jsonb;
  v_dir text;
  v_reason text;
  v_line jsonb;
  v_sku uuid;
  v_qty integer;
  v_delta integer;
  v_seen uuid[] := '{}';
  v_ids uuid[] := '{}';
  v_n integer := 0;
  v_one jsonb;
begin
  perform pos_private.require_admin();
  v_cached := pos_private.begin_idempotency(p_idempotency_key, 'adjust_stock_batch');
  if v_cached is not null then
    return v_cached;
  end if;

  begin
    v_dir := upper(trim(coalesce(p_direction, '')));
    if v_dir not in ('IN', 'OUT') then
      raise exception 'Loại thao tác phải là Nhập điều chỉnh hoặc Xuất kho' using errcode = '22023';
    end if;
    v_reason := trim(coalesce(p_reason, ''));
    if length(v_reason) = 0 then
      raise exception 'Điều chỉnh kho bắt buộc có lý do' using errcode = '22023';
    end if;
    if p_lines is null or jsonb_typeof(p_lines) <> 'array' or jsonb_array_length(p_lines) = 0 then
      raise exception 'Chọn ít nhất một sản phẩm' using errcode = '22023';
    end if;
    if jsonb_array_length(p_lines) > 200 then
      raise exception 'Mỗi lần tối đa 200 mã hàng' using errcode = '22023';
    end if;

    for v_line in select value from jsonb_array_elements(p_lines)
    loop
      v_n := v_n + 1;
      begin
        v_sku := (v_line->>'sku_id')::uuid;
      exception when others then
        raise exception 'Mã hàng không hợp lệ' using errcode = '22023';
      end;
      v_qty := coalesce((v_line->>'quantity')::integer, 0);
      if v_qty is null or v_qty <= 0 then
        raise exception 'Số lượng từng dòng phải là số nguyên lớn hơn 0' using errcode = '22023';
      end if;
      if v_sku = any (v_seen) then
        raise exception 'Trùng mã hàng trong cùng lần điều chỉnh' using errcode = '22023';
      end if;
      v_seen := array_append(v_seen, v_sku);

      if not exists (
        select 1 from public.pos_skus s where s.id = v_sku and s.is_active = true
      ) then
        raise exception 'Chỉ điều chỉnh sản phẩm đang active' using errcode = '22023';
      end if;

      v_delta := case when v_dir = 'IN' then v_qty else -v_qty end;
      v_one := pos_private.adjust_stock(
        trim(p_idempotency_key) || ':' || v_sku::text,
        v_sku,
        v_delta,
        v_reason
      );
      v_ids := array_append(v_ids, (v_one->>'adjustment_id')::uuid);
    end loop;

    return pos_private.finish_idempotency(
      p_idempotency_key,
      jsonb_build_object(
        'ok', true,
        'direction', v_dir,
        'count', v_n,
        'adjustment_ids', to_jsonb(v_ids)
      )
    );
  exception when others then
    perform pos_private.clear_pending_idempotency(p_idempotency_key);
    raise;
  end;
end;
$$;

create or replace function public.pos_adjust_stock_batch(
  p_idempotency_key text,
  p_direction text,
  p_reason text,
  p_lines jsonb
)
returns jsonb
language sql
security definer
set search_path = ''
as $$
  select pos_private.adjust_stock_batch(p_idempotency_key, p_direction, p_reason, p_lines);
$$;

revoke all on function public.pos_adjust_stock_batch(text, text, text, jsonb) from public, anon;
grant execute on function public.pos_adjust_stock_batch(text, text, text, jsonb) to authenticated;
grant execute on function public.pos_adjust_stock_batch(text, text, text, jsonb) to service_role;
