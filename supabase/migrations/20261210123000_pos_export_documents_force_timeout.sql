-- Force export past API role statement_timeout=8s (authenticated/authenticator).
-- set_config() inside STABLE was ineffective; bind timeout on the function itself + VOLATILE.

alter function public.pos_export_documents(
  text, text, date, date, text, integer, text, text, integer
)
  volatile
  set statement_timeout to '120s'
  set search_path to '';

-- Keep grants explicit after ALTER
revoke all on function public.pos_export_documents(text, text, date, date, text, integer, text, text, integer) from public;
grant execute on function public.pos_export_documents(text, text, date, date, text, integer, text, text, integer) to authenticated;
grant execute on function public.pos_export_documents(text, text, date, date, text, integer, text, text, integer) to service_role;
