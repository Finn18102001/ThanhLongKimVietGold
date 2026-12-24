-- P22 Giai đoạn 1 — default privileges đã tự cấp quyền ghi cho authenticated trên pos_branches.
-- Ghi chỉ qua RPC SECURITY DEFINER → authenticated giữ SELECT.
revoke insert, update, delete, truncate, references, trigger on public.pos_branches from authenticated;
revoke all on public.pos_branches from anon;
grant select on public.pos_branches to authenticated;
grant select, insert, update, delete on public.pos_branches to service_role;
