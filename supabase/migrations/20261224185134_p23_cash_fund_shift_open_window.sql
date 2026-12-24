-- P23 — Ca đang mở: cửa sổ ledger không chặn trên bởi now() (dòng cùng thời điểm mở phiên bị loại).
do $$
declare
  v_oid oid;
  v_def text;
  v_old text := 'v_to := coalesce(v_s.closed_at, now());';
  v_hits int;
begin
  select p.oid into strict v_oid
  from pg_proc p join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'pos_cash_fund_shift';
  v_def := pg_get_functiondef(v_oid);
  v_hits := (length(v_def) - length(replace(v_def, v_old, ''))) / length(v_old);
  if v_hits <> 1 then
    raise exception 'P23 shift patch: expected 1 match, got %', v_hits;
  end if;
  execute replace(v_def, v_old, 'v_to := coalesce(v_s.closed_at, ''infinity''::timestamptz);');
end $$;
