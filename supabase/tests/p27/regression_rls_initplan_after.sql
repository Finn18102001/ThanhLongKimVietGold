-- START - ECO0692_ANHNT - P27 - 28/12/2026
-- Ghép: before.sql + `create temp table _p27_before as select pg_temp.p27_counts(:users) r;`
--   + `set local lock_timeout = '3s';` + migration p27 + file này (thay :users giống bước trên).
do $$
declare
  b jsonb := (select r -> 'counts' from _p27_before);
  a_all jsonb;
  a jsonb;
  v_diff text;
  v_keys int;
  v_err int;
begin
  a_all := pg_temp.p27_counts((select r -> 'users' from _p27_before));
  a := a_all -> 'counts';

  select count(*), count(*) filter (where b ->> k like 'ERR:%') into v_keys, v_err
  from jsonb_object_keys(b) k;

  select string_agg(k || ' before=' || coalesce(b ->> k, '∅') || ' after=' || coalesce(a ->> k, '∅'), '; ')
    into v_diff
  from (select jsonb_object_keys(b) k union select jsonb_object_keys(a)) s
  where (b ->> k) is distinct from (a ->> k);

  raise exception 'P27 RESULT keys=% err=% | DIFF=% | ms before=% | ms after=%',
    v_keys, v_err, coalesce(v_diff, 'NONE'),
    (select r -> 'ms' from _p27_before), a_all -> 'ms';
end $$;
-- END - ECO0692_ANHNT - P27 - 28/12/2026
