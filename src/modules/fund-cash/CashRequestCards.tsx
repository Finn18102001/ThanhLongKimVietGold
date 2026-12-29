"use client";

import { useMemo, useRef, useState, useTransition } from "react"; // ECO0692_ANHNT - yc-reject-error - 28/12/2026
import { useRouter } from "next/navigation"; // ECO0692_ANHNT - P26 - 28/12/2026
import { useFundOpeningGate } from "@/app/(admin)/_fund-session/FundOpeningProvider";
import { MagnifyingGlass } from "@phosphor-icons/react";
// START - ECO0692_ANHNT - P26 - 28/12/2026
import { checkCashFundInvoicePrint } from "@/modules/invoice/actions";
import { invoiceDetailPath } from "@/shared/navigation/routes";
// END - ECO0692_ANHNT - P26 - 28/12/2026
import { formatGoldAgeSellDisplay } from "@/shared/lib/gold-age";
import { formatDong } from "@/shared/lib/money";
import { formatActionError } from "@/shared/lib/action-result";
import { DongInput } from "@/shared/ui/DongInput";
import { Modal } from "@/shared/ui/Modal";
import {
  confirmCashRequest,
  refreshCashRequests,
  rejectCashRequest,
} from "./actions";
import { formatMoneyKind, formatPaymentMethod, moneyKindFromPaymentMethod } from "./money-kind";
import { YcPrintPreviewOverlay } from "./YcPrintPreviewOverlay";
import type { CashRequestKind, CashRequestListPage, CashRequestRow } from "./types";

type ConfirmMethod = "CASH" | "TRANSFER" | "CARD";
type ConfirmPayMode = "FULL" | "PARTIAL";

function formatWhen(iso: string | null): string {
  if (!iso) return "-";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("vi-VN", { hour12: false });
}

const STATUS_LABEL: Record<string, string> = {
  PENDING: "Chờ xác nhận",
  CONFIRMED: "Đã xác nhận",
  REJECTED: "Từ chối / Đã hủy",
  REVERSED: "Đã đảo (hủy HĐ)",
};

/**
 * Card grid for Quỹ tiền clerk on Bán/Mua — compact summary, detail on click.
 * UI-first: template admin cards; confirm/reject wired but hard-test may focus layout.
 */
export function CashRequestCards({
  kind,
  title,
  subtitle,
  initialRequests,
  canAct,
  embedded = false,
}: {
  kind: CashRequestKind;
  title: string;
  subtitle: string;
  initialRequests: CashRequestListPage;
  canAct: boolean;
  /** true = khối trong /fund-cash; false = full shell Bán/Mua */
  embedded?: boolean;
}) {
  const [requests, setRequests] = useState(initialRequests);
  const [statusFilter, setStatusFilter] = useState("PENDING");
  const [methodFilter, setMethodFilter] = useState("");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<CashRequestRow | null>(null);
  const [printRow, setPrintRow] = useState<CashRequestRow | null>(null);
  const [confirmMethod, setConfirmMethod] = useState<ConfirmMethod>("CASH");
  const [confirmPayMode, setConfirmPayMode] = useState<ConfirmPayMode>("FULL");
  const [confirmAmount, setConfirmAmount] = useState(0);
  const [rejectReason, setRejectReason] = useState("");
  const rejectReasonRef = useRef<HTMLTextAreaElement>(null); // ECO0692_ANHNT - yc-reject-error - 28/12/2026
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // START - ECO0692_ANHNT - P26 - 28/12/2026
  const router = useRouter();
  const { ensureSessionOpen } = useFundOpeningGate();
  const [printableInvoiceNo, setPrintableInvoiceNo] = useState<string | null>(null);

  function canPrintSaleInvoice(row: CashRequestRow): boolean {
    return (
      row.kind === "THU" &&
      row.sourceType === "sale" &&
      row.status === "CONFIRMED" &&
      Boolean(row.sourceCode)
    );
  }

  function onPrintInvoice(invoiceNo: string) {
    startTransition(async () => {
      setError(null);
      const res = await checkCashFundInvoicePrint(invoiceNo);
      if (!res.ok) {
        setError(formatActionError(res.message));
        return;
      }
      router.push(invoiceDetailPath(res.data.invoiceNo));
    });
  }
  // END - ECO0692_ANHNT - P26 - 28/12/2026

  function openSelected(row: CashRequestRow) {
    setSelected(row);
    const provisional =
      row.paymentMethod === "TRANSFER" || row.paymentMethod === "CARD"
        ? row.paymentMethod
        : "CASH";
    setConfirmMethod(provisional);
    setConfirmPayMode("FULL");
    setConfirmAmount(row.amountDong);
    setRejectReason("");
    setError(null); // ECO0692_ANHNT - yc-reject-error - 28/12/2026
  }

  const cards = useMemo(() => {
    const q = query.trim().toLowerCase();
    return requests.items.filter((row) => {
      if (row.kind !== kind) return false;
      if (statusFilter && row.status !== statusFilter) return false;
      if (methodFilter && row.paymentMethod.toUpperCase() !== methodFilter) return false;
      if (!q) return true;
      const hay = [
        row.code,
        row.sourceCode,
        row.customerName,
        row.relatedStaffName,
        row.paymentMethod,
        String(row.amountDong),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [requests.items, kind, statusFilter, methodFilter, query]);

  function reload(status?: string, method?: string) {
    startTransition(async () => {
      const res = await refreshCashRequests({
        status: status === undefined ? statusFilter || null : status || null,
        paymentMethod: method === undefined ? methodFilter || null : method || null,
      });
      if (!res.ok) {
        setError(formatActionError(res.message));
        return;
      }
      setRequests(res.data);
    });
  }

  function onConfirm(row: CashRequestRow) {
    if (!canAct || !row.canConfirm) return;
    const paymentMethod = confirmMethod;
    const payMode = confirmPayMode;
    const amountDong = confirmPayMode === "PARTIAL" ? confirmAmount : null;
    setSelected(null);
    void (async () => {
      setError(null);
      setNotice(null);
      setPrintableInvoiceNo(null); // ECO0692_ANHNT - P26 - 28/12/2026
      const sessionOk = await ensureSessionOpen();
      if (!sessionOk) return;
      startTransition(async () => {
        const res = await confirmCashRequest(row.id, {
          paymentMethod,
          payMode,
          amountDong,
        });
        if (!res.ok) {
          setError(formatActionError(res.message));
          reload();
          return;
        }
        setNotice(
          `Đã xác nhận ${res.data.code} (${formatMoneyKind(res.data.moneyKind)}${
            res.data.sourcePaymentStatus ? ` · ${res.data.sourcePaymentStatus}` : ""
          }).`,
        );
        // START - ECO0692_ANHNT - P26 - 28/12/2026
        if (
          row.sourceType === "sale" &&
          row.sourceCode &&
          String(res.data.sourcePaymentStatus ?? "").toUpperCase() === "PAID"
        ) {
          setPrintableInvoiceNo(row.sourceCode);
        }
        // END - ECO0692_ANHNT - P26 - 28/12/2026
        reload();
      });
    })();
  }

  function onReject(row: CashRequestRow) {
    if (!canAct || !row.canReject) return;
    const reason = rejectReason.trim();
    if (!reason) {
      setError("Từ chối YC bắt buộc nhập lý do (sẽ hủy HĐ/phiếu mua gắn).");
      rejectReasonRef.current?.focus(); // ECO0692_ANHNT - yc-reject-error - 28/12/2026
      return;
    }
    setSelected(null);
    void (async () => {
      setError(null);
      setNotice(null);
      const sessionOk = await ensureSessionOpen();
      if (!sessionOk) return;
      startTransition(async () => {
        const res = await rejectCashRequest({
          requestId: row.id,
          reason,
        });
        if (!res.ok) {
          setError(formatActionError(res.message));
          return;
        }
        setNotice(`Đã từ chối ${res.data.code} và hủy chứng từ gắn (nếu còn).`);
        reload();
      });
    })();
  }

  const shellClass = embedded
    ? `rounded-[12px] bg-white p-4 shadow-[var(--tlkv-shadow)] ${pending ? "opacity-80" : ""}`
    : `-mx-6 -my-5 flex min-h-[calc(100dvh-8rem)] flex-col bg-[var(--tlkv-bg)] ${pending ? "opacity-80" : ""}`;
  const innerClass = embedded
    ? "space-y-4"
    : "flex flex-1 min-h-0 flex-col gap-4 overflow-y-auto px-6 py-4";

  return (
    <div className={shellClass}>
      <div className={innerClass}>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className={embedded ? "text-[15px] font-semibold" : "text-[18px] font-semibold"}>
              {title}
            </h1>
            <p className="mt-1 text-[12px] text-[var(--tlkv-muted)]">{subtitle}</p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <select
              className="h-10 rounded-lg border border-[var(--tlkv-line)] bg-white px-3 text-[13px]"
              value={statusFilter}
              onChange={(e) => {
                setStatusFilter(e.target.value);
                reload(e.target.value, methodFilter);
              }}
            >
              <option value="PENDING">Chờ xác nhận</option>
              <option value="CONFIRMED">Đã xác nhận</option>
              <option value="REJECTED">Từ chối / Đã hủy</option>
              <option value="">Tất cả trạng thái</option>
            </select>
            <select
              className="h-10 rounded-lg border border-[var(--tlkv-line)] bg-white px-3 text-[13px]"
              value={methodFilter}
              onChange={(e) => {
                setMethodFilter(e.target.value);
                reload(statusFilter, e.target.value);
              }}
              aria-label="Hình thức thanh toán"
            >
              <option value="">Tất cả hình thức TT</option>
              <option value="CASH">Tiền mặt</option>
              <option value="TRANSFER">Chuyển khoản</option>
              <option value="CARD">Thẻ</option>
            </select>
            <button
              type="button"
              onClick={() => reload()}
              className="h-10 rounded-lg border border-[var(--tlkv-line)] bg-white px-3 text-[13px] font-medium"
            >
              Làm mới
            </button>
          </div>
        </div>

        <label className="relative max-w-xl">
          <MagnifyingGlass
            size={16}
            className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--tlkv-faint)]"
          />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Tìm mã YC / hóa đơn / khách…"
            className="h-10 w-full rounded-full border border-[var(--tlkv-line)] bg-white pr-3 pl-9 text-[13px] outline-none focus:border-[var(--tlkv-red)]"
          />
        </label>

        {error ? <p className="text-[13px] text-[var(--tlkv-red)]">{error}</p> : null}
        {/* START - ECO0692_ANHNT - P26 - 28/12/2026 */}
        {notice ? (
          <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-white px-3 py-2 text-[13px] shadow-[var(--tlkv-shadow)]">
            <p>{notice}</p>
            {printableInvoiceNo ? (
              <button
                type="button"
                disabled={pending}
                onClick={() => onPrintInvoice(printableInvoiceNo)}
                className="h-9 rounded-lg bg-[var(--tlkv-red)] px-3 text-[13px] font-semibold text-white disabled:opacity-40"
              >
                In hóa đơn {printableInvoiceNo}
              </button>
            ) : null}
          </div>
        ) : null}
        {/* END - ECO0692_ANHNT - P26 - 28/12/2026 */}

        {cards.length === 0 ? (
          <div className="rounded-[12px] bg-white p-8 text-center text-[13px] text-[var(--tlkv-muted)] shadow-[var(--tlkv-shadow)]">
            Không có phiếu {kind === "THU" ? "thu" : "chi"} phù hợp bộ lọc.
          </div>
        ) : (
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {cards.map((row) => (
              <button
                key={row.id}
                type="button"
                onClick={() => openSelected(row)}
                className="rounded-[12px] border border-[var(--tlkv-line)] bg-white p-4 text-left shadow-[var(--tlkv-shadow)] transition hover:border-[var(--tlkv-red)]"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-[14px] font-semibold text-[var(--tlkv-red)]">{row.code}</p>
                  <span
                    className={`rounded px-2 py-0.5 text-[11px] font-semibold ${
                      row.status === "PENDING"
                        ? "bg-[var(--tlkv-amber-soft)] text-[var(--tlkv-amber)]"
                        : row.status === "CONFIRMED"
                          ? "bg-[var(--tlkv-green-soft)] text-[var(--tlkv-green)]"
                          : "bg-[var(--tlkv-bg)] text-[var(--tlkv-muted)]"
                    }`}
                  >
                    {STATUS_LABEL[row.status] ?? row.status}
                  </span>
                </div>
                <p className="mt-2 text-[13px] font-medium">
                  {row.sourceCode || row.sourceId.slice(0, 8)}
                </p>
                <p className="mt-1 text-[13px] text-[var(--tlkv-muted)]">
                  {row.customerName || "— khách —"}
                </p>
                {/* START - Cursor - yc-creator-account - 26/12/2026 */}
                <p
                  className="mt-1 truncate text-[11px] text-[var(--tlkv-faint)]"
                  title={row.requestedByEmail || undefined}
                >
                  Lập: {row.requestedByEmail || "—"}
                </p>
                {/* END - Cursor - yc-creator-account - 26/12/2026 */}
                <p className="mt-3 text-[16px] font-semibold tabular-nums">
                  {formatDong(row.amountDong)}
                </p>
                <p className="mt-1 text-[12px] text-[var(--tlkv-muted)]">
                  {formatPaymentMethod(row.paymentMethod)} →{" "}
                  {formatMoneyKind(moneyKindFromPaymentMethod(row.paymentMethod))}
                </p>
                <p className="mt-1 text-[11px] text-[var(--tlkv-faint)]">{formatWhen(row.createdAt)}</p>
              </button>
            ))}
          </div>
        )}
      </div>

      {selected ? (
        <Modal
          title={selected.code}
          onClose={() => setSelected(null)}
          footer={
            <>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="h-10 rounded-lg border border-[var(--tlkv-line)] px-4 text-[13px] font-medium"
              >
                Đóng
              </button>
              <button
                type="button"
                onClick={() => setPrintRow(selected)}
                className="h-10 rounded-lg border border-[var(--tlkv-line)] px-4 text-[13px] font-medium"
              >
                In phiếu
              </button>
              {/* START - ECO0692_ANHNT - P26 - 28/12/2026 */}
              {canPrintSaleInvoice(selected) ? (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => onPrintInvoice(String(selected.sourceCode))}
                  className="h-10 rounded-lg border border-[var(--tlkv-line)] px-4 text-[13px] font-medium disabled:opacity-40"
                >
                  In hóa đơn
                </button>
              ) : null}
              {/* END - ECO0692_ANHNT - P26 - 28/12/2026 */}
              {canAct && selected.canReject ? (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => onReject(selected)}
                  className="h-10 rounded-lg border border-[var(--tlkv-line)] px-4 text-[13px] font-medium disabled:opacity-40"
                >
                  Từ chối
                </button>
              ) : null}
              {canAct && selected.canConfirm ? (
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => onConfirm(selected)}
                  className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white disabled:opacity-40"
                >
                  Xác nhận
                </button>
              ) : null}
            </>
          }
        >
          <dl className="grid grid-cols-1 gap-3 text-[13px] sm:grid-cols-2">
            <div>
              <dt className="text-[var(--tlkv-muted)]">Loại</dt>
              <dd className="font-semibold">{selected.kind === "THU" ? "THU TIỀN" : "CHI TIỀN"}</dd>
            </div>
            <div>
              <dt className="text-[var(--tlkv-muted)]">Trạng thái</dt>
              <dd className="font-semibold">{STATUS_LABEL[selected.status]}</dd>
            </div>
            <div>
              <dt className="text-[var(--tlkv-muted)]">Hóa đơn / phiếu</dt>
              <dd className="font-semibold">{selected.sourceCode || selected.sourceId}</dd>
            </div>
            <div>
              <dt className="text-[var(--tlkv-muted)]">Số tiền YC</dt>
              <dd className="font-semibold tabular-nums">{formatDong(selected.amountDong)}</dd>
            </div>
            <div>
              <dt className="text-[var(--tlkv-muted)]">Hình thức / ghi quỹ (tạm)</dt>
              <dd className="font-semibold">
                {formatPaymentMethod(selected.paymentMethod)} →{" "}
                {formatMoneyKind(moneyKindFromPaymentMethod(selected.paymentMethod))}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--tlkv-muted)]">Khách</dt>
              <dd>{selected.customerName || "-"}</dd>
            </div>
            <div>
              <dt className="text-[var(--tlkv-muted)]">CCCD</dt>
              <dd>{selected.customerCccd || "-"}</dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-[var(--tlkv-muted)]">NV / Quỹ vàng liên quan</dt>
              <dd>
                {[selected.relatedStaffName, selected.relatedGoldAccountCode]
                  .filter(Boolean)
                  .join(" · ") || "-"}
              </dd>
            </div>
            <div className="sm:col-span-2">
              <dt className="text-[var(--tlkv-muted)]">Nội dung</dt>
              <dd>{selected.content || "-"}</dd>
            </div>
          </dl>
          {canAct && selected.canConfirm ? (
            <div className="mt-4 space-y-3 border-t border-[var(--tlkv-line)] pt-3">
              <fieldset>
                <legend className="text-[13px] font-semibold">Hình thức thanh toán</legend>
                <div className="mt-1 grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { value: "CASH" as const, label: "Tiền mặt" },
                      { value: "TRANSFER" as const, label: "Chuyển khoản" },
                      { value: "CARD" as const, label: "Thẻ" },
                    ] as const
                  ).map((opt) => {
                    const active = confirmMethod === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setConfirmMethod(opt.value)}
                        className={`h-9 rounded-lg text-[12px] font-semibold ${
                          active
                            ? "bg-[var(--tlkv-red)] text-white"
                            : "border border-[var(--tlkv-line)] hover:bg-[var(--tlkv-bg)]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
                <p className="mt-1 text-[11px] text-[var(--tlkv-muted)]">
                  Ghi quỹ: {formatMoneyKind(moneyKindFromPaymentMethod(confirmMethod))}
                </p>
              </fieldset>
              <fieldset>
                <legend className="text-[13px] font-semibold">
                  {selected.kind === "THU" ? "Trạng thái thu" : "Trạng thái chi"}
                </legend>
                <div className="mt-1 grid grid-cols-2 gap-1.5">
                  {(
                    [
                      { value: "FULL" as const, label: "Đủ" },
                      { value: "PARTIAL" as const, label: selected.kind === "THU" ? "Đặt cọc" : "Một phần" },
                    ] as const
                  ).map((opt) => {
                    const active = confirmPayMode === opt.value;
                    return (
                      <button
                        key={opt.value}
                        type="button"
                        onClick={() => setConfirmPayMode(opt.value)}
                        className={`h-9 rounded-lg text-[12px] font-semibold ${
                          active
                            ? "bg-[var(--tlkv-red)] text-white"
                            : "border border-[var(--tlkv-line)] hover:bg-[var(--tlkv-bg)]"
                        }`}
                      >
                        {opt.label}
                      </button>
                    );
                  })}
                </div>
              </fieldset>
              {confirmPayMode === "PARTIAL" ? (
                <label className="block text-[13px]">
                  Số tiền xác nhận (VND)
                  <DongInput
                    value={confirmAmount > 0 ? String(confirmAmount) : ""}
                    onValueChange={(digits) => setConfirmAmount(digits ? Number(digits) : 0)}
                    className="mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] outline-none focus:border-[var(--tlkv-red)]"
                  />
                </label>
              ) : null}
            </div>
          ) : null}
          {canAct && selected.canReject ? (
            <label className="mt-3 block text-[13px]">
              Lý do từ chối (bắt buộc - hủy HĐ/phiếu mua gắn)
              <textarea
                ref={rejectReasonRef} // ECO0692_ANHNT - yc-reject-error - 28/12/2026
                value={rejectReason}
                onChange={(e) => setRejectReason(e.target.value)}
                rows={2}
                className="mt-1 w-full rounded-lg border border-[var(--tlkv-line)] px-3 py-2 text-[13px] outline-none focus:border-[var(--tlkv-red)]"
                placeholder="Nhập lý do từ chối…"
              />
            </label>
          ) : null}
          {/* START - ECO0692_ANHNT - yc-reject-error - 28/12/2026 */}
          {error ? <p className="mt-3 text-[13px] text-[var(--tlkv-red)]">{error}</p> : null}
          {/* END - ECO0692_ANHNT - yc-reject-error - 28/12/2026 */}
          {selected.lines.length > 0 ? (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-[12px]">
                <thead className="text-[var(--tlkv-muted)]">
                  <tr className="border-b border-[var(--tlkv-line)]">
                    <th className="py-2 pr-2 font-medium">Hàng</th>
                    <th className="py-2 pr-2 font-medium">HL</th>
                    <th className="py-2 pr-2 font-medium">KL</th>
                    <th className="py-2 font-medium">Thành tiền</th>
                  </tr>
                </thead>
                <tbody>
                  {selected.lines.map((line, i) => (
                    <tr key={`${selected.id}-line-${i}`} className="border-b border-[var(--tlkv-line)]">
                      <td className="py-2 pr-2">{line.name}</td>
                      <td className="py-2 pr-2">
                        {line.purity ? formatGoldAgeSellDisplay(line.purity) : "—"}
                      </td>
                      <td className="py-2 pr-2">{line.weight ?? "—"}</td>
                      <td className="py-2 tabular-nums">
                        {line.amountDong != null ? formatDong(line.amountDong) : "—"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
        </Modal>
      ) : null}

      {printRow ? (
        <YcPrintPreviewOverlay request={printRow} onClose={() => setPrintRow(null)} />
      ) : null}
    </div>
  );
}
