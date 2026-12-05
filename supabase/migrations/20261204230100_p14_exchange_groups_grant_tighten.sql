-- P14 follow-up: authenticated chỉ SELECT trên pos_exchange_groups; ghi qua SECURITY DEFINER RPC.
revoke insert, update, delete, truncate, references, trigger on public.pos_exchange_groups from authenticated;
grant select on public.pos_exchange_groups to authenticated;
revoke all on public.pos_exchange_groups from anon;
