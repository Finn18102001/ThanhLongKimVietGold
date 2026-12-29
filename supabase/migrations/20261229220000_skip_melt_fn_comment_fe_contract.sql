-- Document FE contract on skip-melt RPC (no behavior change).

comment on function public.pos_buy_skip_melt(uuid, text) is
  'Skip melt when buy has no is_market_gold lines (catalog in stock OK). Market must melt. FE: src/modules/purchase/skip-melt-eligibility.ts';