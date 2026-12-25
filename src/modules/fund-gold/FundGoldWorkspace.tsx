"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import { formatActionError } from "@/shared/lib/action-result";
import {
  createGoldFundAdjRequest,
  createStaffGoldAccount,
  refreshEmployeeGoldAccounts,
  refreshEmployeeGoldCounts,
  refreshEmployeeGoldLedger,
  refreshEmployeeGoldStock,
  refreshEmployeeGoldTransfers,
  searchGoldSkuOptions,
  submitGoldCount,
  transferEmployeeGold,
} from "./actions";
import { CtcvPrintPreviewOverlay } from "./CtcvPrintPreviewOverlay";
import { FundAdjRequestCards } from "./FundAdjRequestCards";
import { GoldSkuPickTable, type GoldSkuPickLine } from "./GoldSkuPickTable";
import type { ProductTypeOption, StockRow } from "@/modules/inventory/types"; // ECO0692_ANHNT - fund-gold-same-as-inventory - 25/12/2026
import type {
  EmployeeGoldAccount,
  EmployeeGoldCountRow,
  EmployeeGoldLedgerPage,
  EmployeeGoldStockRow,
  GoldSkuOption,
  GoldTransferListPage,
  GoldTransferRow,
} from "./types";

type StaffOption = { id: string; fullName: string; email: string };
type TabId = "stock" | "count" | "ledger" | "transfer" | "shift";

const TXN_LABEL: Record<string, string> = {
  ADMIN_CAPITAL_IN: "Nạp vàng Admin (tự động)",
  ADMIN_CAPITAL_OUT: "Rút vàng Admin",
  ADMIN_ALLOCATE: "Phân bổ Admin",
  SALE_OUT: "Xuất bán",
  PURCHASE_IN: "Nhập mua",
  TRANSFER: "Chuyển vàng",
  VOID_REVERSAL: "Đảo hủy",
};

function formatWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("vi-VN", { hour12: false });
}

const TABS: { id: TabId; label: string }[] = [
  { id: "stock", label: "Tồn quỹ" },
  { id: "ledger", label: "Lịch sử" },
  { id: "transfer", label: "Chuyển vàng" },
  { id: "count", label: "Kiểm kê" },
  { id: "shift", label: "Ca làm" },
];

/**
 * Reading this as: POS admin Quỹ vàng workspace for Admin/NV, calm operational UI,
 * leaning toward TLKV tokens (not marketing landing). VARIANCE 3 / MOTION 2 / DENSITY 6.
 */
export function FundGoldWorkspace({
  initialAccounts,
  initialStock,
  initialLedger,
  initialCounts,
  initialTransfers,
  canMutate,
  canTransfer,
  staffOptions,
  storeStockRows,
  productTypes,
}: {
  initialAccounts: EmployeeGoldAccount[];
  initialStock: EmployeeGoldStockRow[];
  initialLedger: EmployeeGoldLedgerPage;
  initialCounts: EmployeeGoldCountRow[];
  initialTransfers: GoldTransferListPage;
  canMutate: boolean;
  canTransfer: boolean;
  staffOptions: StaffOption[];
  storeStockRows: StockRow[]; // ECO0692_ANHNT - fund-gold-same-as-inventory - 25/12/2026
  productTypes: ProductTypeOption[]; // ECO0692_ANHNT - fund-gold-same-as-inventory - 25/12/2026
}) {
  const [accounts, setAccounts] = useState(initialAccounts);
  const [stock, setStock] = useState(initialStock);
  const [ledger, setLedger] = useState(initialLedger);
  const [counts, setCounts] = useState(initialCounts);
  const [transfers, setTransfers] = useState(initialTransfers);
  const [printTransfer, setPrintTransfer] = useState<GoldTransferRow | null>(null);
  const firstStaff =
    initialAccounts.find((a) => a.kind === "STAFF")?.id ??
    initialAccounts[0]?.id ??
    null;
  const [selectedId, setSelectedId] = useState<string | null>(firstStaff);
  const [tab, setTab] = useState<TabId>("stock");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [adjRefreshToken, setAdjRefreshToken] = useState(0);
  const [pending, startTransition] = useTransition();
  const [showCreate, setShowCreate] = useState(false);

  const [staffId, setStaffId] = useState("");
  const [accountName, setAccountName] = useState("");
  // START - Cursor - P10-QV-store - 11/12/2026
  const [useStoreInventory, setUseStoreInventory] = useState(false);
  // END - Cursor - P10-QV-store - 11/12/2026
  // START - TLKV - QV catalog search (POS scope) - 30/11/2026
  const [allocSkus, setAllocSkus] = useState<GoldSkuOption[]>([]);
  const [xferSkus, setXferSkus] = useState<GoldSkuOption[]>([]);
  const [allocSearching, setAllocSearching] = useState(false);
  const [xferSearching, setXferSearching] = useState(false);
  // END - TLKV - QV catalog search (POS scope) - 30/11/2026
  const [allocAccountId, setAllocAccountId] = useState("");
  const [allocDir, setAllocDir] = useState<"IN" | "OUT">("IN");
  // START - Cursor - P10-04 - 04/12/2026
  const [allocLines, setAllocLines] = useState<GoldSkuPickLine[]>([]);
  // END - Cursor - P10-04 - 04/12/2026
  const [reason, setReason] = useState("");

  const [xferFrom, setXferFrom] = useState("");
  const [xferTo, setXferTo] = useState("");
  const [xferSkuId, setXferSkuId] = useState("");
  const [xferQty, setXferQty] = useState("");
  const [xferContent, setXferContent] = useState("");

  function onXferFromChange(id: string) {
    setXferFrom(id);
    setXferSkuId(""); // TLKV - QV clear SKU on source change - 30/11/2026
  }

  const [countNote, setCountNote] = useState("");
  const [countQtyBySku, setCountQtyBySku] = useState<Record<string, string>>({});

  const pool = useMemo(
    () => accounts.find((a) => a.kind === "ADMIN_POOL") ?? null,
    [accounts],
  );
  const staffAccounts = useMemo(
    () => accounts.filter((a) => a.kind === "STAFF"),
    [accounts],
  );
  const staffWithoutAccount = useMemo(() => {
    const have = new Set(staffAccounts.map((a) => a.staffId).filter(Boolean));
    return staffOptions.filter((s) => {
      if (have.has(s.id)) return false;
      const blob = `${s.email} ${s.fullName}`.toLowerCase();
      if (/quytien|quy\s*tien|quỹ\s*tiền/.test(blob)) return false;
      return true;
    });
  }, [staffAccounts, staffOptions]);

  const selected = useMemo(
    () => accounts.find((a) => a.id === selectedId) ?? null,
    [accounts, selectedId],
  );

  const accountStock = useMemo(
    () => (selectedId ? stock.filter((s) => s.accountId === selectedId) : stock),
    [stock, selectedId],
  );

  const selectedCustodyTotal = useMemo(
    () => accountStock.reduce((s, r) => s + r.quantity, 0),
    [accountStock],
  );

  const shiftToday = useMemo(() => {
    const dayStart = new Date();
    dayStart.setHours(0, 0, 0, 0);
    const t0 = dayStart.getTime();
    const today = ledger.items
      .filter((r) => new Date(r.occurredAt).getTime() >= t0)
      .slice()
      .sort((a, b) => a.occurredAt.localeCompare(b.occurredAt));
    const inQty = today.filter((r) => r.direction === "IN").reduce((s, r) => s + r.quantity, 0);
    const outQty = today.filter((r) => r.direction === "OUT").reduce((s, r) => s + r.quantity, 0);
    return {
      rows: today,
      inQty,
      outQty,
      openingHint: today[0]?.qtyBefore ?? null,
      closingHint: today.length ? today[today.length - 1].qtyAfter : null,
    };
  }, [ledger.items]);

  function reload(accountId?: string | null) {
    const id = accountId === undefined ? selectedId : accountId;
    if (accountId !== undefined) setSelectedId(accountId);
    startTransition(async () => {
      setError(null);
      const [accRes, stockRes, ledRes, countRes, xferRes] = await Promise.all([
        refreshEmployeeGoldAccounts(),
        refreshEmployeeGoldStock(id),
        refreshEmployeeGoldLedger({ accountId: id }),
        refreshEmployeeGoldCounts({ accountId: id }),
        refreshEmployeeGoldTransfers(),
      ]);
      if (!accRes.ok) {
        setError(formatActionError(accRes.message));
        return;
      }
      if (!stockRes.ok) {
        setError(formatActionError(stockRes.message));
        return;
      }
      if (!ledRes.ok) {
        setError(formatActionError(ledRes.message));
        return;
      }
      if (!countRes.ok) {
        setError(formatActionError(countRes.message));
        return;
      }
      if (!xferRes.ok) {
        setError(formatActionError(xferRes.message));
        return;
      }
      setAccounts(accRes.data);
      setStock(stockRes.data);
      setLedger(ledRes.data);
      setCounts(countRes.data);
      setTransfers(xferRes.data);
    });
  }

  function onSelectAccount(id: string) {
    setSelectedId(id);
    if (canMutate) setAllocAccountId(id);
    reload(id);
  }

  // START - TLKV - remote SKU search = POS Bán hàng - 30/11/2026
  const runSkuSearch = useCallback(
    async (
      query: string,
      setRows: (rows: GoldSkuOption[]) => void,
      setBusy: (v: boolean) => void,
    ) => {
      setBusy(true);
      try {
        const res = await searchGoldSkuOptions(query);
        if (!res.ok) {
          setError(formatActionError(res.message));
          return;
        }
        setRows(res.data);
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  const onSearchAlloc = useCallback(
    (q: string) => {
      void runSkuSearch(q, setAllocSkus, setAllocSearching);
    },
    [runSkuSearch],
  );
  const onSearchXfer = useCallback(
    (q: string) => {
      void runSkuSearch(q, setXferSkus, setXferSearching);
    },
    [runSkuSearch],
  );
  // END - TLKV - remote SKU search = POS Bán hàng - 30/11/2026

  function onCreateAccount() {
    if (!canMutate || !staffId) return;
    startTransition(async () => {
      setError(null);
      setNotice(null);
      const staff = staffOptions.find((s) => s.id === staffId);
      const defaultTestName = staff
        ? `${staff.fullName} tài khoản quỹ vàng test`
        : "Tài khoản quỹ vàng test";
      // START - Cursor - P10-QV-store - 11/12/2026
      const res = await createStaffGoldAccount({
        staffId,
        name: accountName.trim() || defaultTestName,
        useStoreInventory,
      });
      // END - Cursor - P10-QV-store - 11/12/2026
      if (!res.ok) {
        setError(formatActionError(res.message));
        return;
      }
      setNotice(
        res.data.useStoreInventory
          ? `Đã tạo ${res.data.code} (dùng tồn kho cửa hàng).`
          : `Đã tạo tài khoản ${res.data.code}.`,
      );
      setStaffId("");
      setAccountName("");
      setUseStoreInventory(false);
      setShowCreate(false);
      reload(null);
    });
  }

  // START - Cursor - P10-04 - 04/12/2026
  function onAllocate() {
    if (!canMutate || !allocAccountId) return;
    const lines = allocLines.filter((l) => l.quantity > 0);
    if (lines.length === 0) {
      setError("Tick ít nhất một SKU và nhập SL cấp > 0.");
      return;
    }
    startTransition(async () => {
      setError(null);
      setNotice(null);
      const codes: string[] = [];
      for (const line of lines) {
        const label = `${line.skuCode} · ${line.skuName}`;
        const res = await createGoldFundAdjRequest({
          opType: allocDir === "IN" ? "ALLOCATE_IN" : "ALLOCATE_OUT",
          staffAccountId: allocAccountId,
          skuId: line.skuId,
          quantity: line.quantity,
          content:
            allocDir === "IN"
              ? "Admin phân bổ vàng cho nhân viên"
              : "Admin thu hồi vàng từ nhân viên",
          reason,
        });
        if (!res.ok) {
          setError(
            formatActionError(
              res.message,
              `Lỗi tại SKU ${label}. Đã tạo: ${codes.join(", ") || "—"}.`,
            ),
          );
          setAdjRefreshToken((n) => n + 1);
          return;
        }
        codes.push(res.data.code);
      }
      const preview =
        codes.length > 5
          ? `${codes.slice(0, 5).join(", ")} … (+${codes.length - 5} mã)`
          : codes.join(", ");
      setNotice(
        `Đã tạo ${codes.length} yêu cầu (${preview}). Xác nhận trên card bên dưới.`,
      );
      setAllocLines([]);
      setAdjRefreshToken((n) => n + 1);
    });
  }
  // END - Cursor - P10-04 - 04/12/2026

  function onTransfer() {
    if (!canTransfer || !xferFrom || !xferTo || !xferSkuId) return;
    const qty = Math.trunc(Number(xferQty));
    if (!Number.isFinite(qty) || qty <= 0) return;
    startTransition(async () => {
      setError(null);
      setNotice(null);
      const res = await transferEmployeeGold({
        fromAccountId: xferFrom,
        toAccountId: xferTo,
        skuId: xferSkuId,
        quantity: qty,
        content: xferContent,
      });
      if (!res.ok) {
        setError(formatActionError(res.message));
        return;
      }
      setNotice(`Đã chuyển vàng ${res.data.code}. Mở chứng từ để in A4.`);
      setXferQty("");
      setXferContent("");
      if (res.data.transfer) setPrintTransfer(res.data.transfer);
      reload(xferFrom);
    });
  }

  function onSubmitCount() {
    if (!selectedId || !canTransfer) return;
    const lines = accountStock
      .map((s) => {
        const raw = countQtyBySku[s.skuId];
        if (raw === undefined || raw === "") return null;
        const countedQty = Math.trunc(Number(raw));
        if (!Number.isFinite(countedQty) || countedQty < 0) return null;
        return { skuId: s.skuId, countedQty };
      })
      .filter((x): x is { skuId: string; countedQty: number } => x !== null);
    if (!lines.length) {
      setError("Nhập số lượng kiểm kê cho ít nhất một SKU.");
      return;
    }
    startTransition(async () => {
      setError(null);
      setNotice(null);
      const res = await submitGoldCount({
        accountId: selectedId,
        note: countNote,
        lines,
      });
      if (!res.ok) {
        setError(formatActionError(res.message));
        return;
      }
      setNotice(`Đã ghi kiểm kê ${res.data.code} (không đổi tồn Quỹ vàng).`);
      setCountQtyBySku({});
      setCountNote("");
      reload(selectedId);
    });
  }

  // START - ECO0692_ANHNT - fund-gold-same-as-inventory - 25/12/2026
  const allocSkuRows = useMemo(() => {
    const staffQty = new Map<string, number>();
    if (allocDir === "OUT" && allocAccountId) {
      for (const s of stock) {
        if (s.accountId !== allocAccountId) continue;
        staffQty.set(s.skuId, (staffQty.get(s.skuId) ?? 0) + s.quantity);
      }
    }
    return storeStockRows.map((s) => {
      const cap =
        allocDir === "OUT" ? (staffQty.get(s.skuId) ?? 0) : s.quantity;
      return {
        skuId: s.skuId,
        skuCode: s.sku,
        skuName: s.name,
        quantity: cap,
        storeQuantity: s.quantity,
        brandName: s.brandName,
        category: s.category,
        productTypeId: s.productTypeId,
        metalClass: s.metalClass,
      };
    });
  }, [storeStockRows, allocDir, allocAccountId, stock]);

  // START - Cursor - fund-gold-select-all-store - 25/12/2026
  const allocInStockRows = useMemo(
    () => allocSkuRows.filter((r) => (r.quantity ?? 0) > 0),
    [allocSkuRows],
  );
  const allocInStockTotalQty = useMemo(
    () => allocInStockRows.reduce((sum, r) => sum + (r.quantity ?? 0), 0),
    [allocInStockRows],
  );

  function onSelectAllStoreGold() {
    if (!canMutate || pending || allocDir !== "IN") return;
    setAllocLines(
      allocInStockRows.map((r) => ({
        skuId: r.skuId,
        skuCode: r.skuCode,
        skuName: r.skuName,
        quantity: r.quantity ?? 0,
        maxQty: r.quantity ?? 0,
      })),
    );
  }
  // END - Cursor - fund-gold-select-all-store - 25/12/2026

  const xferSkuRows = useMemo(() => {
    const fundQty = new Map<string, number>();
    for (const s of stock) {
      if (xferFrom && s.accountId !== xferFrom) continue;
      fundQty.set(s.skuId, (fundQty.get(s.skuId) ?? 0) + s.quantity);
    }
    const map = new Map<
      string,
      {
        skuId: string;
        skuCode: string;
        skuName: string;
        quantity: number;
        brandName?: string | null;
        category?: string;
        productTypeId?: string | null;
        metalClass?: string | null;
      }
    >();
    for (const s of storeStockRows) {
      map.set(s.skuId, {
        skuId: s.skuId,
        skuCode: s.sku,
        skuName: s.name,
        quantity: fundQty.get(s.skuId) ?? 0,
        brandName: s.brandName,
        category: s.category,
        productTypeId: s.productTypeId,
        metalClass: s.metalClass,
      });
    }
    for (const [skuId, quantity] of fundQty) {
      if (map.has(skuId) || quantity <= 0) continue;
      const hit = stock.find((s) => s.skuId === skuId);
      if (!hit) continue;
      map.set(skuId, {
        skuId,
        skuCode: hit.skuCode,
        skuName: hit.skuName,
        quantity,
      });
    }
  // END - ECO0692_ANHNT - fund-gold-same-as-inventory - 25/12/2026
    return Array.from(map.values());
  }, [stock, xferFrom, xferSkus]);
  // END - TLKV - QV SKU table rows (POS catalog + fund qty) - 30/11/2026

  const allocReadyCount = allocLines.filter((l) => l.quantity > 0).length;

  return (
    <div className={`space-y-4 ${pending ? "opacity-70" : ""}`}>
      {/* START - Cursor - P10-04 - 04/12/2026 */}
      <header className="rounded-[12px] border border-[var(--tlkv-line)] bg-white px-5 py-4 shadow-[var(--tlkv-shadow)]">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="text-xl font-semibold tracking-tight text-[var(--tlkv-text)]">
              Tài khoản Quỹ vàng nhân viên
            </h1>
            <p className="mt-1 max-w-[64ch] text-[13px] leading-5 text-[var(--tlkv-muted)]">
              Cấp vàng theo tồn Kho CH. Hệ thống tự bù pool Admin khi xác nhận. NV chỉ bán
              SKU đã được cấp.
            </p>
          </div>
          {pool ? (
            <p className="rounded-lg bg-[var(--tlkv-bg)] px-3 py-2 text-[12px] text-[var(--tlkv-muted)]">
              Pool kỹ thuật{" "}
              <span className="font-semibold text-[var(--tlkv-text)]">{pool.code}</span>
              {" · "}không nạp/rút tay
            </p>
          ) : null}
        </div>
      </header>
      {/* END - Cursor - P10-04 - 04/12/2026 */}

      {error ? (
        <p className="rounded-lg border border-[var(--tlkv-red-bar)] bg-[var(--tlkv-red-soft)] px-3 py-2 text-[13px] text-[var(--tlkv-red)]">
          {error}
        </p>
      ) : null}
      {notice ? (
        <p className="rounded-lg bg-[var(--tlkv-green-soft)] px-3 py-2 text-[13px] text-[var(--tlkv-green)]">
          {notice}
        </p>
      ) : null}

      {/* START - Cursor - P10-04 - 04/12/2026 */}
      <div className="grid gap-4 xl:grid-cols-[280px_minmax(0,1fr)]">
        {/* Left rail: accounts */}
        <aside className="flex flex-col gap-3">
          <section className="rounded-[12px] border border-[var(--tlkv-line)] bg-white p-4 shadow-[var(--tlkv-shadow)]">
            <div className="flex items-center justify-between gap-2">
              <h2 className="text-[13px] font-semibold text-[var(--tlkv-text)]">Quỹ nhân viên</h2>
              <span className="tabular-nums text-[11px] text-[var(--tlkv-faint)]">
                {staffAccounts.length}
              </span>
            </div>
            <ul className="mt-3 max-h-[420px] space-y-1 overflow-y-auto">
              {staffAccounts.map((a) => {
                const active = a.id === selectedId;
                return (
                  <li key={a.id}>
                    <button
                      type="button"
                      onClick={() => onSelectAccount(a.id)}
                      className={`w-full rounded-lg px-3 py-2.5 text-left transition-colors ${
                        active
                          ? "bg-[var(--tlkv-red-soft)] text-[var(--tlkv-red)]"
                          : "hover:bg-[var(--tlkv-bg)]"
                      }`}
                    >
                      <p className="text-[13px] font-semibold">{a.code}</p>
                      <p
                        className={`truncate text-[12px] ${
                          active ? "text-[var(--tlkv-red)]/80" : "text-[var(--tlkv-muted)]"
                        }`}
                      >
                        {a.name}
                      </p>
                      {/* START - Cursor - P10-QV-store - 11/12/2026 */}
                      {a.useStoreInventory ? (
                        <p
                          className={`mt-0.5 text-[11px] ${
                            active ? "text-[var(--tlkv-red)]/70" : "text-[var(--tlkv-faint)]"
                          }`}
                        >
                          Tồn kho CH
                        </p>
                      ) : null}
                      {/* END - Cursor - P10-QV-store - 11/12/2026 */}
                    </button>
                  </li>
                );
              })}
              {staffAccounts.length === 0 ? (
                <li className="py-8 text-center text-[13px] text-[var(--tlkv-muted)]">
                  Chưa có Quỹ vàng NV
                </li>
              ) : null}
            </ul>

            {pool ? (
              <button
                type="button"
                onClick={() => onSelectAccount(pool.id)}
                className={`mt-3 w-full rounded-lg border px-3 py-2 text-left text-[12px] ${
                  selectedId === pool.id
                    ? "border-[var(--tlkv-red)] bg-[var(--tlkv-red-soft)] text-[var(--tlkv-red)]"
                    : "border-[var(--tlkv-line)] text-[var(--tlkv-muted)] hover:bg-[var(--tlkv-bg)]"
                }`}
              >
                <span className="font-medium">{pool.code}</span>
                <span className="mt-0.5 block text-[11px]">Pool Admin · chỉ xem sổ</span>
              </button>
            ) : null}

            {canMutate ? (
              <div className="mt-3 border-t border-[var(--tlkv-line)] pt-3">
                {!showCreate ? (
                  <button
                    type="button"
                    onClick={() => setShowCreate(true)}
                    disabled={staffWithoutAccount.length === 0}
                    className="h-9 w-full rounded-lg border border-dashed border-[var(--tlkv-line)] text-[12px] font-semibold text-[var(--tlkv-text)] hover:border-[var(--tlkv-red)] hover:text-[var(--tlkv-red)] disabled:opacity-40"
                  >
                    + Tạo Quỹ vàng NV
                  </button>
                ) : (
                  <div className="space-y-2">
                    <select
                      className="h-9 w-full rounded-lg border border-[var(--tlkv-line)] px-2 text-[12px]"
                      value={staffId}
                      onChange={(e) => {
                        setStaffId(e.target.value);
                        const s = staffOptions.find((x) => x.id === e.target.value);
                        if (s) setAccountName(`${s.fullName} tài khoản quỹ vàng test`);
                      }}
                    >
                      <option value="">Chọn nhân viên…</option>
                      {staffWithoutAccount.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.fullName}
                        </option>
                      ))}
                    </select>
                    <input
                      className="h-9 w-full rounded-lg border border-[var(--tlkv-line)] px-2 text-[12px]"
                      placeholder="Tên TK"
                      value={accountName}
                      onChange={(e) => setAccountName(e.target.value)}
                    />
                    {/* START - Cursor - P10-QV-store - 11/12/2026 */}
                    <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-[var(--tlkv-line)] px-2 py-2 text-[12px] text-[var(--tlkv-text)]">
                      <input
                        type="checkbox"
                        className="mt-0.5"
                        checked={useStoreInventory}
                        onChange={(e) => setUseStoreInventory(e.target.checked)}
                      />
                      <span>Dùng tồn kho của cửa hàng</span>
                    </label>
                    {/* END - Cursor - P10-QV-store - 11/12/2026 */}
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setShowCreate(false);
                          setStaffId("");
                          setAccountName("");
                          setUseStoreInventory(false);
                        }}
                        className="h-9 flex-1 rounded-lg border border-[var(--tlkv-line)] text-[12px]"
                      >
                        Huỷ
                      </button>
                      <button
                        type="button"
                        disabled={!staffId || pending}
                        onClick={onCreateAccount}
                        className="h-9 flex-1 rounded-lg bg-[var(--tlkv-red)] text-[12px] font-semibold text-white disabled:opacity-40"
                      >
                        Tạo
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : null}
          </section>
        </aside>

        {/* Right: allocate (admin) + account detail */}
        <div className="space-y-4">
          {canMutate ? (
            <section className="rounded-[12px] border border-[var(--tlkv-line)] bg-white p-4 shadow-[var(--tlkv-shadow)]">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-[14px] font-semibold text-[var(--tlkv-text)]">
                    Cấp / thu hồi vàng
                  </h2>
                  <p className="mt-0.5 text-[12px] text-[var(--tlkv-muted)]">
                    Cộng NV theo Kho CH · Trừ NV theo tồn quỹ đã chọn
                  </p>
                </div>
                <div className="flex gap-1 rounded-lg border border-[var(--tlkv-line)] p-0.5">
                  <button
                    type="button"
                    className={`h-8 rounded-md px-3 text-[12px] font-semibold ${
                      allocDir === "IN"
                        ? "bg-[var(--tlkv-red)] text-white"
                        : "text-[var(--tlkv-muted)] hover:bg-[var(--tlkv-bg)]"
                    }`}
                    onClick={() => {
                      setAllocDir("IN");
                      setAllocLines([]);
                    }}
                  >
                    Cấp
                  </button>
                  <button
                    type="button"
                    className={`h-8 rounded-md px-3 text-[12px] font-semibold ${
                      allocDir === "OUT"
                        ? "bg-[var(--tlkv-red)] text-white"
                        : "text-[var(--tlkv-muted)] hover:bg-[var(--tlkv-bg)]"
                    }`}
                    onClick={() => {
                      setAllocDir("OUT");
                      setAllocLines([]);
                    }}
                  >
                    Thu hồi
                  </button>
                </div>
              </div>

              <div className="mt-3 grid gap-3 lg:grid-cols-[220px_minmax(0,1fr)]">
                <div className="space-y-2">
                  <label className="block text-[12px] font-medium text-[var(--tlkv-text)]">
                    Tài khoản NV
                  </label>
                  <select
                    className="h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
                    value={allocAccountId}
                    onChange={(e) => {
                      setAllocAccountId(e.target.value);
                      setAllocLines([]);
                      if (e.target.value) onSelectAccount(e.target.value);
                    }}
                  >
                    <option value="">Chọn Quỹ NV…</option>
                    {staffAccounts.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.code} · {a.name}
                      </option>
                    ))}
                  </select>
                  <input
                    className="h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
                    placeholder="Lý do (tuỳ chọn)"
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                  <button
                    type="button"
                    disabled={!allocAccountId || pending || allocReadyCount === 0}
                    onClick={onAllocate}
                    className="h-10 w-full rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white disabled:opacity-40 active:scale-[0.98]"
                  >
                    {allocReadyCount > 1
                      ? `Tạo ${allocReadyCount} yêu cầu`
                      : allocDir === "IN"
                        ? "Tạo yêu cầu cấp"
                        : "Tạo yêu cầu thu hồi"}
                  </button>
                </div>
                <div className="space-y-1.5">
                  {/* START - Cursor - fund-gold-select-all-store - 25/12/2026 */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-[12px] font-medium text-[var(--tlkv-text)]">
                      SKU · SL {allocDir === "OUT" ? "(tối đa tồn quỹ)" : "(tối đa Kho CH)"}
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      {allocDir === "IN" ? (
                        <button
                          type="button"
                          disabled={!canMutate || pending || allocInStockRows.length === 0}
                          onClick={onSelectAllStoreGold}
                          className="h-7 rounded-md border border-[var(--tlkv-red)] bg-[var(--tlkv-red-soft)] px-2.5 text-[11.5px] font-semibold text-[var(--tlkv-red)] hover:bg-[var(--tlkv-red)] hover:text-white disabled:opacity-40"
                        >
                          Chọn toàn bộ vàng ở CH ({allocInStockRows.length} SKU ·{" "}
                          {allocInStockTotalQty.toLocaleString("vi-VN")} SP)
                        </button>
                      ) : null}
                      {allocLines.length > 0 ? (
                        <button
                          type="button"
                          disabled={pending}
                          onClick={() => setAllocLines([])}
                          className="h-7 rounded-md border border-[var(--tlkv-line)] bg-white px-2.5 text-[11.5px] font-medium text-[var(--tlkv-muted)] hover:bg-[var(--tlkv-bg)] disabled:opacity-40"
                        >
                          Bỏ chọn ({allocLines.length})
                        </button>
                      ) : null}
                    </div>
                  </div>
                  {/* END - Cursor - fund-gold-select-all-store - 25/12/2026 */}
                  <GoldSkuPickTable
                    multi
                    rows={allocSkuRows}
                    productTypes={productTypes} // ECO0692_ANHNT - fund-gold-same-as-inventory - 25/12/2026
                    selectedLines={allocLines}
                    onChangeLines={setAllocLines}
                    disabled={!canMutate || pending}
                    qtyLabel={allocDir === "OUT" ? "Quỹ NV" : "Kho CH"}
                    emptyText="Không có SKU phù hợp."
                  />
                </div>
              </div>
            </section>
          ) : null}

          <FundAdjRequestCards
            refreshToken={adjRefreshToken}
            onConfirmed={() => reload(selectedId)}
          />

          <section className="rounded-[12px] border border-[var(--tlkv-line)] bg-white shadow-[var(--tlkv-shadow)]">
            <div className="flex flex-wrap items-center gap-2 border-b border-[var(--tlkv-line)] px-4 py-3">
              <div className="min-w-0 flex-1">
                {selected ? (
                  <>
                    <p className="truncate text-[14px] font-semibold text-[var(--tlkv-text)]">
                      {selected.code}
                      <span className="ml-2 font-normal text-[var(--tlkv-muted)]">
                        {selected.kind === "ADMIN_POOL" ? "Pool Admin" : selected.name}
                      </span>
                    </p>
                    {selected.kind === "STAFF" ? (
                      <p className="text-[11px] text-[var(--tlkv-faint)]">
                        {/* START - Cursor - P10-QV-store - 11/12/2026 */}
                        {selected.useStoreInventory
                          ? "Dùng tồn kho cửa hàng"
                          : "Tổng SL custody: "}
                        {!selected.useStoreInventory ? (
                          <span className="font-semibold tabular-nums text-[var(--tlkv-text)]">
                            {selectedCustodyTotal}
                          </span>
                        ) : null}
                        {/* END - Cursor - P10-QV-store - 11/12/2026 */}
                      </p>
                    ) : null}
                  </>
                ) : (
                  <p className="text-[13px] text-[var(--tlkv-muted)]">Chọn một tài khoản bên trái</p>
                )}
              </div>
              <div className="flex flex-wrap items-center gap-1">
                {TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTab(t.id)}
                    className={`h-8 rounded-md px-2.5 text-[12px] font-semibold ${
                      tab === t.id
                        ? "bg-[var(--tlkv-red)] text-white"
                        : "text-[var(--tlkv-muted)] hover:bg-[var(--tlkv-bg)]"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => reload(selectedId)}
                  className="ml-1 h-8 rounded-md border border-[var(--tlkv-line)] px-2.5 text-[12px] font-medium text-[var(--tlkv-text)]"
                >
                  Làm mới
                </button>
              </div>
            </div>

            <div className="p-4">
              {tab === "stock" ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[560px] text-left text-[13px]">
                    <thead className="text-[12px] text-[var(--tlkv-muted)]">
                      <tr className="border-b border-[var(--tlkv-line)]">
                        <th className="py-2 pr-3 font-medium">SKU</th>
                        <th className="py-2 pr-3 font-medium">Tên</th>
                        <th className="py-2 pr-3 font-medium">Quỹ vàng</th>
                        <th className="py-2 font-medium">Tồn cửa hàng</th>
                      </tr>
                    </thead>
                    <tbody>
                      {accountStock.map((row) => (
                        <tr
                          key={`${row.accountId}-${row.skuId}`}
                          className="border-b border-[var(--tlkv-line)]"
                        >
                          <td className="py-2.5 pr-3 font-medium">{row.skuCode}</td>
                          <td className="py-2.5 pr-3">{row.skuName}</td>
                          <td className="py-2.5 pr-3 font-semibold tabular-nums">
                            {row.quantity}
                          </td>
                          <td className="py-2.5 tabular-nums text-[var(--tlkv-muted)]">
                            {row.storeQuantity}
                          </td>
                        </tr>
                      ))}
                      {accountStock.length === 0 ? (
                        <tr>
                          <td
                            colSpan={4}
                            className="py-10 text-center text-[var(--tlkv-muted)]"
                          >
                            Chưa có tồn vàng trên quỹ này
                          </td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                </div>
              ) : null}

              {tab === "count" ? (
                <div className="space-y-4">
                  <p className="text-[12px] text-[var(--tlkv-muted)]">
                    Kiểm kê chỉ ghi nhận chênh lệch — không tự điều chỉnh số dư Quỹ vàng.
                  </p>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[560px] text-left text-[13px]">
                      <thead className="text-[12px] text-[var(--tlkv-muted)]">
                        <tr className="border-b border-[var(--tlkv-line)]">
                          <th className="py-2 pr-3 font-medium">SKU</th>
                          <th className="py-2 pr-3 font-medium">Hệ thống</th>
                          <th className="py-2 font-medium">Đếm thực tế</th>
                        </tr>
                      </thead>
                      <tbody>
                        {accountStock.map((row) => (
                          <tr key={`c-${row.skuId}`} className="border-b border-[var(--tlkv-line)]">
                            <td className="py-2.5 pr-3">
                              <p className="font-medium">{row.skuCode}</p>
                              <p className="text-[12px] text-[var(--tlkv-muted)]">{row.skuName}</p>
                            </td>
                            <td className="py-2.5 pr-3 tabular-nums">{row.quantity}</td>
                            <td className="py-2.5">
                              <input
                                className="h-9 w-28 rounded-lg border border-[var(--tlkv-line)] px-2 text-[13px]"
                                inputMode="numeric"
                                value={countQtyBySku[row.skuId] ?? ""}
                                onChange={(e) =>
                                  setCountQtyBySku((prev) => ({
                                    ...prev,
                                    [row.skuId]: e.target.value.replace(/[^\d]/g, ""),
                                  }))
                                }
                                disabled={!canTransfer}
                              />
                            </td>
                          </tr>
                        ))}
                        {accountStock.length === 0 ? (
                          <tr>
                            <td
                              colSpan={3}
                              className="py-8 text-center text-[var(--tlkv-muted)]"
                            >
                              Không có SKU để kiểm kê trên quỹ đã chọn
                            </td>
                          </tr>
                        ) : null}
                      </tbody>
                    </table>
                  </div>
                  <input
                    className="h-10 w-full max-w-md rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
                    placeholder="Ghi chú kiểm kê (tuỳ chọn)"
                    value={countNote}
                    onChange={(e) => setCountNote(e.target.value)}
                    disabled={!canTransfer}
                  />
                  <button
                    type="button"
                    disabled={
                      !canTransfer || !selectedId || pending || accountStock.length === 0
                    }
                    onClick={onSubmitCount}
                    className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white disabled:opacity-40"
                  >
                    Ghi kiểm kê
                  </button>

                  <div>
                    <h3 className="text-[13px] font-semibold">Lịch sử kiểm kê</h3>
                    <ul className="mt-2 space-y-2">
                      {counts.map((c) => (
                        <li
                          key={c.id}
                          className="rounded-lg border border-[var(--tlkv-line)] px-3 py-2 text-[13px]"
                        >
                          <p className="font-semibold">
                            {c.code} · {formatWhen(c.countedAt)}
                          </p>
                          <p className="text-[12px] text-[var(--tlkv-muted)]">
                            {c.accountCode} · {c.countedByEmail}
                            {c.note ? ` · ${c.note}` : ""}
                          </p>
                          <p className="mt-1 text-[12px]">
                            {c.lines
                              .map(
                                (l) =>
                                  `${l.skuCode}: HT ${l.systemQty} / Đếm ${l.countedQty} (Δ ${l.diffQty})`,
                              )
                              .join(" · ")}
                          </p>
                        </li>
                      ))}
                      {counts.length === 0 ? (
                        <li className="py-4 text-[13px] text-[var(--tlkv-muted)]">
                          Chưa có phiếu kiểm kê
                        </li>
                      ) : null}
                    </ul>
                  </div>
                </div>
              ) : null}

              {tab === "ledger" ? (
                <div className="overflow-x-auto">
                  <table className="w-full min-w-[720px] text-left text-[13px]">
                    <thead className="text-[12px] text-[var(--tlkv-muted)]">
                      <tr className="border-b border-[var(--tlkv-line)]">
                        <th className="py-2 pr-3 font-medium">Thời gian</th>
                        <th className="py-2 pr-3 font-medium">SKU</th>
                        <th className="py-2 pr-3 font-medium">Loại</th>
                        <th className="py-2 pr-3 font-medium">Chiều</th>
                        <th className="py-2 pr-3 font-medium">SL</th>
                        <th className="py-2 pr-3 font-medium">Sau</th>
                        <th className="py-2 pr-3 font-medium">Nội dung</th>
                        <th className="py-2 font-medium">Người làm</th>
                      </tr>
                    </thead>
                    <tbody>
                      {ledger.items.map((row) => (
                        <tr key={row.id} className="border-b border-[var(--tlkv-line)]">
                          <td className="whitespace-nowrap py-2.5 pr-3">
                            {formatWhen(row.occurredAt)}
                          </td>
                          <td className="py-2.5 pr-3">{row.skuCode}</td>
                          <td className="py-2.5 pr-3">
                            {TXN_LABEL[row.txnType] || row.txnType}
                          </td>
                          <td className="py-2.5 pr-3">
                            {row.direction === "IN" ? "Nhập" : "Xuất"}
                          </td>
                          <td className="py-2.5 pr-3 font-medium tabular-nums">
                            {row.quantity}
                          </td>
                          <td className="py-2.5 pr-3 tabular-nums">{row.qtyAfter}</td>
                          <td className="py-2.5 pr-3">{row.content}</td>
                          <td className="py-2.5 text-[12px] text-[var(--tlkv-muted)]">
                            {row.actorEmail}
                          </td>
                        </tr>
                      ))}
                      {ledger.items.length === 0 ? (
                        <tr>
                          <td
                            colSpan={8}
                            className="py-10 text-center text-[var(--tlkv-muted)]"
                          >
                            Chưa có biến động
                          </td>
                        </tr>
                      ) : null}
                    </tbody>
                  </table>
                </div>
              ) : null}

              {tab === "shift" ? (
                <div className="space-y-4">
                  <p className="text-[12px] text-[var(--tlkv-muted)]">
                    Tóm tắt ca theo ledger trong ngày của tài khoản đang chọn.
                  </p>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-lg border border-[var(--tlkv-line)] p-3">
                      <p className="text-[11px] text-[var(--tlkv-muted)]">Tồn đầu</p>
                      <p className="mt-1 text-[15px] font-semibold tabular-nums">
                        {shiftToday.openingHint ?? "—"}
                      </p>
                    </div>
                    <div className="rounded-lg border border-[var(--tlkv-line)] p-3">
                      <p className="text-[11px] text-[var(--tlkv-muted)]">Nhập trong ca</p>
                      <p className="mt-1 text-[15px] font-semibold tabular-nums">
                        {shiftToday.inQty}
                      </p>
                    </div>
                    <div className="rounded-lg border border-[var(--tlkv-line)] p-3">
                      <p className="text-[11px] text-[var(--tlkv-muted)]">Xuất trong ca</p>
                      <p className="mt-1 text-[15px] font-semibold tabular-nums">
                        {shiftToday.outQty}
                      </p>
                    </div>
                    <div className="rounded-lg border border-[var(--tlkv-line)] p-3">
                      <p className="text-[11px] text-[var(--tlkv-muted)]">Tồn cuối</p>
                      <p className="mt-1 text-[15px] font-semibold tabular-nums">
                        {shiftToday.closingHint ?? "—"}
                      </p>
                    </div>
                  </div>
                  <div className="overflow-x-auto">
                    <table className="w-full min-w-[560px] text-left text-[13px]">
                      <thead className="text-[12px] text-[var(--tlkv-muted)]">
                        <tr className="border-b border-[var(--tlkv-line)]">
                          <th className="py-2 pr-3 font-medium">Thời điểm</th>
                          <th className="py-2 pr-3 font-medium">SKU</th>
                          <th className="py-2 pr-3 font-medium">±</th>
                          <th className="py-2 pr-3 font-medium">SL</th>
                          <th className="py-2 font-medium">Sau</th>
                        </tr>
                      </thead>
                      <tbody>
                        {shiftToday.rows.length === 0 ? (
                          <tr>
                            <td
                              colSpan={5}
                              className="py-8 text-center text-[var(--tlkv-muted)]"
                            >
                              Chưa có biến động trong ngày cho tài khoản này.
                            </td>
                          </tr>
                        ) : (
                          shiftToday.rows.map((r) => (
                            <tr key={r.id} className="border-b border-[var(--tlkv-line)]">
                              <td className="whitespace-nowrap py-2 pr-3">
                                {formatWhen(r.occurredAt)}
                              </td>
                              <td className="py-2 pr-3">{r.skuCode}</td>
                              <td className="py-2 pr-3">{r.direction}</td>
                              <td className="py-2 pr-3 tabular-nums">{r.quantity}</td>
                              <td className="py-2 tabular-nums">{r.qtyAfter}</td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : null}

              {tab === "transfer" ? (
                <div className="space-y-4">
                  <div className="max-w-lg space-y-3">
                    <p className="text-[12px] text-[var(--tlkv-muted)]">
                      Chuyển vàng giữa hai Quỹ vàng — tạo CTCV, cập nhật tồn ngay, in A4.
                    </p>
                    <select
                      className="h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
                      value={xferFrom}
                      onChange={(e) => onXferFromChange(e.target.value)}
                      disabled={!canTransfer}
                    >
                      <option value="">Từ tài khoản…</option>
                      {staffAccounts.map((a) => (
                        <option key={`from-${a.id}`} value={a.id}>
                          {a.code} · {a.name}
                        </option>
                      ))}
                    </select>
                    <select
                      className="h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
                      value={xferTo}
                      onChange={(e) => setXferTo(e.target.value)}
                      disabled={!canTransfer}
                    >
                      <option value="">Đến tài khoản…</option>
                      {staffAccounts
                        .filter((a) => a.id !== xferFrom)
                        .map((a) => (
                          <option key={`to-${a.id}`} value={a.id}>
                            {a.code} · {a.name}
                          </option>
                        ))}
                    </select>
                    <div className="space-y-1.5">
                      <p className="text-[12px] font-medium text-[var(--tlkv-text)]">
                        Chọn vàng (search như Bán hàng)
                      </p>
                      <GoldSkuPickTable
                        rows={xferSkuRows}
                        productTypes={productTypes} // ECO0692_ANHNT - fund-gold-same-as-inventory - 25/12/2026
                        selectedSkuId={xferSkuId}
                        onSelect={setXferSkuId}
                        disabled={!canTransfer || pending || !xferFrom}
                        qtyLabel="Tồn quỹ"
                        emptyText={
                          xferFrom
                            ? "Không có SKU phù hợp."
                            : "Chọn tài khoản nguồn trước."
                        }
                      />
                    </div>
                    <input
                      className="h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
                      inputMode="numeric"
                      placeholder="Số lượng"
                      value={xferQty}
                      onChange={(e) => setXferQty(e.target.value.replace(/[^\d]/g, ""))}
                      disabled={!canTransfer}
                    />
                    <input
                      className="h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px]"
                      placeholder="Nội dung / lý do chuyển vàng"
                      value={xferContent}
                      onChange={(e) => setXferContent(e.target.value)}
                      disabled={!canTransfer}
                    />
                    <button
                      type="button"
                      disabled={
                        !canTransfer ||
                        !xferFrom ||
                        !xferTo ||
                        !xferSkuId ||
                        !xferQty ||
                        !xferContent.trim() ||
                        pending
                      }
                      onClick={onTransfer}
                      className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white disabled:opacity-40"
                    >
                      Chuyển vàng (CTCV)
                    </button>
                  </div>

                  <div>
                    <div className="flex items-center justify-between gap-3">
                      <h3 className="text-[13px] font-semibold">Danh sách chứng từ CTCV</h3>
                      <button
                        type="button"
                        onClick={() => reload()}
                        className="h-8 rounded-lg border border-[var(--tlkv-line)] px-2.5 text-[12px]"
                      >
                        Làm mới
                      </button>
                    </div>
                    <div className="mt-2 overflow-x-auto">
                      <table className="w-full min-w-[720px] text-left text-[13px]">
                        <thead className="text-[12px] text-[var(--tlkv-muted)]">
                          <tr className="border-b border-[var(--tlkv-line)]">
                            <th className="py-2 pr-3 font-medium">Mã</th>
                            <th className="py-2 pr-3 font-medium">Từ</th>
                            <th className="py-2 pr-3 font-medium">Đến</th>
                            <th className="py-2 pr-3 font-medium">SKU</th>
                            <th className="py-2 pr-3 font-medium">SL</th>
                            <th className="py-2 pr-3 font-medium">Thời gian</th>
                            <th className="py-2 font-medium">Thao tác</th>
                          </tr>
                        </thead>
                        <tbody>
                          {transfers.items.map((row) => (
                            <tr key={row.id} className="border-b border-[var(--tlkv-line)]">
                              <td className="py-2.5 pr-3 font-semibold">{row.code}</td>
                              <td className="py-2.5 pr-3">
                                {row.fromAccountCode}
                                <span className="block text-[12px] text-[var(--tlkv-muted)]">
                                  {row.fromStaffName}
                                </span>
                              </td>
                              <td className="py-2.5 pr-3">
                                {row.toAccountCode}
                                <span className="block text-[12px] text-[var(--tlkv-muted)]">
                                  {row.toStaffName}
                                </span>
                              </td>
                              <td className="py-2.5 pr-3">
                                {row.skuCode}
                                <span className="block text-[12px] text-[var(--tlkv-muted)]">
                                  {row.skuName}
                                </span>
                              </td>
                              <td className="py-2.5 pr-3 font-medium tabular-nums">
                                {row.quantity}
                              </td>
                              <td className="whitespace-nowrap py-2.5 pr-3">
                                {formatWhen(row.createdAt)}
                              </td>
                              <td className="py-2.5">
                                <button
                                  type="button"
                                  onClick={() => setPrintTransfer(row)}
                                  className="h-8 rounded-lg border border-[var(--tlkv-line)] px-2.5 text-[12px]"
                                >
                                  In A4
                                </button>
                              </td>
                            </tr>
                          ))}
                          {transfers.items.length === 0 ? (
                            <tr>
                              <td
                                colSpan={7}
                                className="py-8 text-center text-[var(--tlkv-muted)]"
                              >
                                Chưa có chứng từ CTCV
                              </td>
                            </tr>
                          ) : null}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              ) : null}
            </div>
          </section>
        </div>
      </div>
      {/* END - Cursor - P10-04 - 04/12/2026 */}

      {printTransfer ? (
        <CtcvPrintPreviewOverlay
          transfer={printTransfer}
          onClose={() => setPrintTransfer(null)}
        />
      ) : null}
    </div>
  );
}
