-- P9 Phase 2 (cont): compute_gold_unit + complete_sale silver all-in.
-- Schema/writer already in 20261124220000_p9_silver_manual_sell_dong.sql

create or replace function pos_private.compute_gold_unit(p_sku public.pos_skus)
returns table(gold_unit_dong bigint, gold_sell_dong bigint, price_row_id text)
language plpgsql
stable
security definer
set search_path to ''
as $function$
declare
  v_sell numeric;
  v_row text;
  v_class text;
  v_board numeric := coalesce(nullif(p_sku.board_unit_chi, 0), 1);
  v_mode text := upper(coalesce(nullif(trim(p_sku.sell_pricing_mode), ''), 'LINK'));
  v_hl numeric := p_sku.sell_pricing_hl;
  v_mult numeric := p_sku.sell_pricing_multiplier;
  v_labor bigint := coalesce(p_sku.labor_fee_dong, 0);
  v_per_chi numeric;
  v_unit_no_stone bigint;
begin
  if upper(trim(coalesce(p_sku.receive_metal_kind, ''))) = 'SILVER' then
    if p_sku.manual_sell_dong is null or p_sku.manual_sell_dong <= 0 then
      raise exception 'SKU bạc % chưa có giá bán thủ công hợp lệ', p_sku.sku
        using errcode = 'P0001';
    end if;
    gold_unit_dong := p_sku.manual_sell_dong;
    gold_sell_dong := 0;
    price_row_id := coalesce(p_sku.price_row_id, '');
    return next;
    return;
  end if;

  if coalesce(p_sku.is_market_gold, false) then
    v_class := pos_private.market_gold_class(p_sku.id);
    select r.price_row_id, r.sell into v_row, v_sell from pos_private.market_gold_price_row(v_class) r;
    if v_row is null or v_sell is null or v_sell <= 0 then
      raise exception 'Nhóm vàng thị trường % chưa có giá bán trên bảng giá. Cập nhật giá bán trước khi bán.',
        case v_class when '9999' then '999.9' when '999' then '99.9' when '9' then '9 (vàng tây)' when 'SILVER' then 'Bạc' else v_class end
        using errcode = 'P0001';
    end if;
  else
    if p_sku.price_row_id is null then
      raise exception 'SKU % chưa gắn bảng giá', p_sku.sku using errcode = 'P0001';
    end if;
    v_row := p_sku.price_row_id;
    select r.sell into v_sell from public.gold_price_rows r where r.id = p_sku.price_row_id;
    if v_sell is null then
      raise exception 'Không tìm thấy dòng giá cho SKU %', p_sku.sku using errcode = 'P0001';
    end if;
    if v_sell <= 0 then
      raise exception 'Giá bán trên bảng giá không hợp lệ cho SKU %', p_sku.sku using errcode = 'P0001';
    end if;
  end if;

  gold_sell_dong := round(v_sell)::bigint;
  price_row_id := v_row;
  v_per_chi := v_sell / v_board;

  if v_mode = 'HESO'
     and not coalesce(p_sku.is_market_gold, false)
     and v_hl is not null and v_hl > 0 and v_hl <= 1
     and v_mult is not null and v_mult > 0 then
    v_unit_no_stone := round((v_per_chi * p_sku.weight_chi * v_hl + v_labor) * v_mult)::bigint;
    gold_unit_dong := v_unit_no_stone - v_labor;
  else
    gold_unit_dong := (round(v_sell * p_sku.weight_chi / v_board))::bigint;
  end if;

  return next;
end;
$function$;

do $p$
declare
  def text;
  old text;
  new text;
begin
  select pg_get_functiondef(p.oid) into def
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'pos_private' and p.proname = 'complete_sale'
    and pg_get_function_identity_arguments(p.oid) like '%p_payment_splits%'
  limit 1;

  if def is null then
    raise exception 'pos_private.complete_sale (payment_splits) not found';
  end if;

  if position('P9_SILVER_MANUAL_SELL_ALL_IN' in def) > 0 then
    raise notice 'complete_sale already patched for silver — skip';
    return;
  end if;

  old := $o$
      select * into v_gold from pos_private.compute_gold_unit(v_sku);
      v_adj := coalesce(v_item.price_adjustment_per_chi, 0);

      if not coalesce(v_sku.is_market_gold, false) then
        perform pos_private.assert_price_within_or_exception(
          round(v_gold.gold_sell_dong::numeric / v_sku.board_unit_chi)::bigint + v_adj,
          round(v_gold.gold_sell_dong::numeric / v_sku.board_unit_chi)::bigint,
          false, false, null
        );
      end if;

      v_gold_unit := v_gold.gold_unit_dong + round(v_adj * v_sku.weight_chi)::bigint;
      if v_gold_unit < 0 then
        raise exception 'Giá giao dịch không hợp lệ' using errcode = '22023';
      end if;

      v_stone_default := coalesce(v_sku.stone_price_dong, 0);
      if v_item.stone_quantity is not null or v_item.stone_unit_price_dong is not null then
        -- BC-3: tiền đá / chiếc = đơn giá đá × số lượng đá. Thiếu vế nào thì lấy mặc định của SKU.
        v_stone_qty := coalesce(v_item.stone_quantity, v_sku.stone_quantity, 0);
        v_stone_unit_price := coalesce(v_item.stone_unit_price_dong, v_sku.stone_unit_price_dong, 0);
        if v_stone_qty < 0 then
          raise exception 'Số lượng đá không hợp lệ' using errcode = '22023';
        end if;
        if v_stone_unit_price < 0 then
          raise exception 'Đơn giá đá không hợp lệ' using errcode = '22023';
        end if;
        v_stone_unit := v_stone_unit_price * v_stone_qty;
      elsif v_item.stone_price_dong is not null and v_item.stone_price_dong <> v_stone_default then
        -- Client cũ sửa tay tiền đá / chiếc: không có số lượng, đơn giá.
        v_stone_qty := 0;
        v_stone_unit_price := 0;
        v_stone_unit := v_item.stone_price_dong;
      else
        v_stone_qty := coalesce(v_sku.stone_quantity, 0);
        v_stone_unit_price := coalesce(v_sku.stone_unit_price_dong, 0);
        v_stone_unit := v_stone_default;
      end if;
      if v_stone_unit < 0 then
        raise exception 'Giá đá không hợp lệ' using errcode = '22023';
      end if;

      v_labor_base := coalesce(v_sku.labor_fee_dong, 0);
      v_labor_adj := coalesce(v_item.labor_adjust_dong, 0);
      v_labor_final := v_labor_base + v_labor_adj;
      if v_labor_final < 0 then
        raise exception 'Tiền công sau điều chỉnh không được nhỏ hơn 0 (%)', v_sku.sku using errcode = '22023';
      end if;

      v_actual_unit := v_gold_unit + v_stone_unit + v_labor_final;
$o$;

  new := $n$
      -- P9_SILVER_MANUAL_SELL_ALL_IN
      select * into v_gold from pos_private.compute_gold_unit(v_sku);
      v_adj := coalesce(v_item.price_adjustment_per_chi, 0);

      if upper(trim(coalesce(v_sku.receive_metal_kind, ''))) = 'SILVER' then
        v_gold_unit := v_gold.gold_unit_dong + round(v_adj * v_sku.weight_chi)::bigint;
        if v_gold_unit < 0 then
          raise exception 'Giá giao dịch không hợp lệ' using errcode = '22023';
        end if;
        v_stone_default := 0;
        v_stone_qty := 0;
        v_stone_unit_price := 0;
        v_stone_unit := 0;
        v_labor_base := 0;
        v_labor_adj := 0;
        v_labor_final := 0;
        v_actual_unit := v_gold_unit;
      else
        if not coalesce(v_sku.is_market_gold, false) then
          perform pos_private.assert_price_within_or_exception(
            round(v_gold.gold_sell_dong::numeric / v_sku.board_unit_chi)::bigint + v_adj,
            round(v_gold.gold_sell_dong::numeric / v_sku.board_unit_chi)::bigint,
            false, false, null
          );
        end if;

        v_gold_unit := v_gold.gold_unit_dong + round(v_adj * v_sku.weight_chi)::bigint;
        if v_gold_unit < 0 then
          raise exception 'Giá giao dịch không hợp lệ' using errcode = '22023';
        end if;

        v_stone_default := coalesce(v_sku.stone_price_dong, 0);
        if v_item.stone_quantity is not null or v_item.stone_unit_price_dong is not null then
          -- BC-3: tiền đá / chiếc = đơn giá đá × số lượng đá. Thiếu vế nào thì lấy mặc định của SKU.
          v_stone_qty := coalesce(v_item.stone_quantity, v_sku.stone_quantity, 0);
          v_stone_unit_price := coalesce(v_item.stone_unit_price_dong, v_sku.stone_unit_price_dong, 0);
          if v_stone_qty < 0 then
            raise exception 'Số lượng đá không hợp lệ' using errcode = '22023';
          end if;
          if v_stone_unit_price < 0 then
            raise exception 'Đơn giá đá không hợp lệ' using errcode = '22023';
          end if;
          v_stone_unit := v_stone_unit_price * v_stone_qty;
        elsif v_item.stone_price_dong is not null and v_item.stone_price_dong <> v_stone_default then
          -- Client cũ sửa tay tiền đá / chiếc: không có số lượng, đơn giá.
          v_stone_qty := 0;
          v_stone_unit_price := 0;
          v_stone_unit := v_item.stone_price_dong;
        else
          v_stone_qty := coalesce(v_sku.stone_quantity, 0);
          v_stone_unit_price := coalesce(v_sku.stone_unit_price_dong, 0);
          v_stone_unit := v_stone_default;
        end if;
        if v_stone_unit < 0 then
          raise exception 'Giá đá không hợp lệ' using errcode = '22023';
        end if;

        v_labor_base := coalesce(v_sku.labor_fee_dong, 0);
        v_labor_adj := coalesce(v_item.labor_adjust_dong, 0);
        v_labor_final := v_labor_base + v_labor_adj;
        if v_labor_final < 0 then
          raise exception 'Tiền công sau điều chỉnh không được nhỏ hơn 0 (%)', v_sku.sku using errcode = '22023';
        end if;

        v_actual_unit := v_gold_unit + v_stone_unit + v_labor_final;
      end if;
$n$;

  if position(old in def) = 0 then
    raise exception 'complete_sale pricing block not found — abort (gold-safe)';
  end if;

  def := replace(def, old, new);
  execute def;
end
$p$;
