-- P30: bảng snapshot voucher mua chỉ đọc qua Data API. Không grant anon.

revoke all on table public.pos_buy_voucher_snapshots from anon, authenticated, public;
grant select on table public.pos_buy_voucher_snapshots to authenticated;
grant select, insert, update, delete on table public.pos_buy_voucher_snapshots to service_role;
