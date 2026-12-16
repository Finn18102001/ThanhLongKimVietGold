# API Request Cancellation — Audit & Scope (TLKV POS)

**Date:** 2026-12-16 · **Branch work:** client AbortController + stale guard  
**Constraints:** no migration · no deploy · no mutation abort · no business-rule change

## Phase 0 — Findings

| Pattern | Count / notes |
|---------|----------------|
| `AbortController` / `.abortSignal` in app code | **0** before this change |
| `cancelled = true` stale guards | POS, Purchase, Reporting, Label MSP, Product, Form02, Customer, Cash voucher, Draft receive |
| Client → Supabase browser `.from().select()` in tab boot | Rare; catalog/report/invoice reads go through **Server Actions** |
| Supabase JS supports `.abortSignal(signal)` | Yes (`@supabase/postgrest-js`) — useful on **server/route** when signal is available |
| AbortSignal across Server Action boundary | **Not serializable** — cannot pass client signal into SA → Supabase |

### Classification (tab/route relevant)

| Kind | Examples | Cancel on tab leave? |
|------|----------|----------------------|
| Read-only independent | POS/Purchase catalog boot, best-sellers, MSP search, invoice search, report staff/export boot | **Yes (client wait)** |
| Read-only shared / cache | `peekPosCatalogCache` / purchase cache; visibility re-fetch | Cancel wait; cache keep |
| Write / mutation | `completeSale`, `completeBuy`, receive, void | **Never auto-abort** |
| RPC side effects | fund issue, melt, stock apply | **Never auto-abort** |
| RSC page boot | `PosPage` / `PurchasePage` / `ReportingPage` await | Cancelled only if browser aborts RSC fetch; DB may continue |

### What still runs after unmount (before fix)

Stale guard only: Server Action / Supabase on server **kept running**; UI ignored results. Duplicate load when user switches Bán hàng ↔ Mua vào ↔ Báo cáo quickly.

## Phase 1 — Impact

**Can cancel (client):** waiting on SA promise for independent reads listed above.  
**Cannot fully cancel:** server SA + PostgREST after request accepted; mutations; shared consumers.  
**Dedup already:** catalog module caches (`setPosCatalogCache`).  
**Risk if mutation aborted:** partial money/stock — out of scope / forbidden.

**Minimal change:** `src/shared/lib/cancellable.ts` + wire priority effects; keep stale guards; swallow AbortError.

## Phase 2 — Implemented files

- `src/shared/lib/cancellable.ts` (new)
- `src/modules/pos/PosTerminal.tsx`
- `src/modules/purchase/PurchaseWorkspace.tsx`
- `src/modules/reporting/ReportingWorkspace.tsx`
- `src/modules/invoice/components/InvoiceDirectory.tsx`
- `src/modules/label-print/use-msp-sku-search.ts`

## Not cancelled (by design)

- All INSERT/UPDATE/DELETE / complete-sale / complete-buy / receive / void
- Fund / melt / exchange RPCs
- Server Action body after Next accepted the POST (may finish on server)
- RSC `loading.tsx` path (separate UX work)

## Client vs DB cancellation

| Layer | Effect of this change |
|-------|------------------------|
| UI | No stale overwrite; no AbortError toast |
| Next SA fetch wait | Stopped via abort race |
| Supabase / Postgres | **Not guaranteed stopped** |

## Follow-ups (evidence required)

1. Route Handlers + `request.signal` + `.abortSignal` for heaviest reads if Network panel still shows long PostgREST after leave.
2. Extend same pattern to ProductWorkspace / Form02 / Customer drawers (lower priority).
