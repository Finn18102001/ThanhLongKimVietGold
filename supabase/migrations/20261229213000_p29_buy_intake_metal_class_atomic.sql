-- P29 logic (mọi SP catalog): products.id + pos_skus.catalog_product_id là text;
-- gán / bắt buộc metal_class trong cùng transaction create_buy_intake (không RPC tách sau intake).

create or replace function pos_private.p29_apply_catalog_metal_class(
  p_sku_id uuid,
  p_metal_class text
)
returns void
language plpgsql
security definer
set search_path = public
set row_security = off
as $$
declare
  v_product_id text;
  v_current text;
  v_norm text := upper(trim(coalesce(p_metal_class, '')));
begin
  if p_sku_id is null then
    return;
  end if;

  select nullif(trim(coalesce(catalog_product_id, '')), '') into v_product_id
  from public.pos_skus
  where id = p_sku_id and coalesce(is_market_gold, false) = false;

  if v_product_id is null then
    return;
  end if;

  select metal_class into v_current
  from public.products
  where id = v_product_id
  for update;

  if not found then
    return;
  end if;

  if v_current is not null and trim(v_current) <> '' then
    if v_norm <> '' and upper(trim(v_current)) <> v_norm then
      raise exception 'Sản phẩm đã có loại vàng/bạc — không đổi qua phiếu mua' using errcode = '22023';
    end if;
    return;
  end if;

  if v_norm = '' then
    raise exception 'Phải chọn loại vàng/bạc cho sản phẩm chưa phân loại' using errcode = '22023';
  end if;
  if v_norm not in (
    'GOLD_INVESTMENT', 'GOLD_JEWELRY', 'SILVER_INVESTMENT', 'SILVER_JEWELRY'
  ) then
    raise exception 'metal_class không hợp lệ: %', p_metal_class using errcode = '22023';
  end if;

  update public.products set metal_class = v_norm where id = v_product_id;
end;
$$;

comment on function pos_private.p29_apply_catalog_metal_class(uuid, text) is
  'P29 — Mua catalog: SP chưa metal_class bắt buộc p_metal_class; đã có thì khớp hoặc bỏ qua; products.id là text.';

do $do$
declare
  v_def text;
  v_new text;
  v_fn constant regprocedure :=
    'pos_private.create_buy_intake(text,uuid,text,jsonb,text,bigint,date,boolean,text,text,text,jsonb)'::regprocedure;
  v_cnt int;
begin
  v_def := pg_get_functiondef(v_fn);

  if v_def !~ 'metal_class text' then
    v_new := replace(
      v_def,
      $rep$stone_unit_price_dong bigint
      )$rep$,
      $rep$stone_unit_price_dong bigint,
        metal_class text
      )$rep$
    );
    if v_new = v_def then
      raise exception 'P29: không patch được jsonb_to_recordset (metal_class) trên create_buy_intake';
    end if;
    v_def := v_new;
  end if;

  if v_def !~ 'p29_apply_catalog_metal_class' then
    v_new := regexp_replace(
      v_def,
      $re$(insert into public\.pos_inventory_stock \(branch_id, sku_id, quantity, updated_at\)\s*values \(pos_private\.require_current_branch_id\(\), v_sku_id, 0, now\(\)\)\s*on conflict \(branch_id, sku_id\) do nothing;\s*)(end if;\s*\n\s*select s\.brand_id)$re$,
      E'\\1        perform pos_private.p29_apply_catalog_metal_class(\n          v_sku_id,\n          nullif(trim(coalesce(v_item.metal_class, '''')), '''')\n        );\n      \\2',
      'n'
    );
    if v_new = v_def then
      raise exception 'P29: không patch được hook p29 trên create_buy_intake';
    end if;
    v_def := v_new;
  end if;

  select count(*) into v_cnt
  from regexp_matches(v_def, 'p29_apply_catalog_metal_class', 'g');
  if v_cnt <> 1 then
    raise exception 'P29: create_buy_intake phải có đúng 1 lần gọi p29 (hiện %)', v_cnt;
  end if;

  execute v_def;
end;
$do$;