"use client";

import { useState, useTransition } from "react";
import { Printer, X } from "@phosphor-icons/react";
import { formatDong, formatDongInWords } from "@/shared/lib/money";
import { formatViDateTime } from "@/shared/lib/datetime";
import { displayAsPiece, formatWeightChiOrPiece } from "@/shared/lib/weight-display";
import { invoiceDetailPath } from "@/shared/navigation/routes";
import { DongInput } from "@/shared/ui/DongInput";
import { Modal } from "@/shared/ui/Modal";
import { ResultAlert, type ResultAlertModel } from "@/shared/ui/ResultAlert";
import {
  collectSalePayment,
  cancelInvoicePreorder,
  confirmInvoiceGoldDelivery,
  fulfillInvoicePreorder,
  fetchInvoiceDetail,
  voidExchangeInvoice,
  voidInvoice,
} from "../actions";
import { formatActionError } from "@/shared/lib/action-result";
import {
  effectivePaymentStatus,
  formatChi,
  formatInvoicePhone,
  fulfillmentLabel,
  invoiceLifecycleBadgeClass,
  invoiceLifecycleLabel,
  invoiceLifecycleStatus,
  isInvoiceIncomplete,
  canPrintSalesInvoice,
  invoiceDetailPrintAction,
  paymentBadgeClass,
  paymentLabel,
  receiveAccountKindLabel,
  paymentStatusBadgeClass,
  paymentStatusLabel,
  transactionTypeLabel,
} from "../labels";
import type { InvoiceDetail, PaymentStatus } from "../types";
import { InvoiceDepositPanel } from "@/modules/sale-deposit/components/InvoiceDepositPanel";
import { InvoiceFundAuditFields } from "./InvoiceFundAuditFields";

const FIELD =
  "mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] outline-none focus:border-[var(--tlkv-red)]";

export function InvoiceDrawer({
  invoice,
  onClose,
  onUpdated,
  canVoidInvoice = false,
}: {
  invoice: InvoiceDetail;
  onClose: () => void;
  onUpdated?: (next: InvoiceDetail) => void;
  canVoidInvoice?: boolean;
}) {
  const staffName = invoice.actorEmail.split("@")[0] ?? invoice.actorEmail;
  const phone = formatInvoicePhone(invoice.customerPhone);
  const payStatus = effectivePaymentStatus(
    invoice.paymentStatus,
    invoice.remainingDong,
    invoice.dueDate,
    undefined,
    invoice.paidDong,
  );
  const lifecycle = invoiceLifecycleStatus(
    invoice.remainingDong,
    invoice.transactionType,
    invoice.fulfillmentStatus,
    payStatus,
  );
  const incomplete = isInvoiceIncomplete(lifecycle);
  const allowSalesInvoicePrint = canPrintSalesInvoice({
    depositWorkflowStatus: invoice.depositWorkflowStatus,
    fulfillmentStatus: invoice.fulfillmentStatus,
    employeeFundEnabled: invoice.employeeFundEnabled,
    cashFundConfirmed: invoice.cashFundConfirmed,
    invoiceCompleted: lifecycle === "COMPLETED",
  });
  const isVoided = invoice.status === "VOIDED" || invoice.saleStatus === "VOIDED";
  const printAction = invoiceDetailPrintAction({
    allowSalesInvoicePrint,
    voided: isVoided,
    transactionType: invoice.transactionType,
    fulfillmentStatus: invoice.fulfillmentStatus,
    remainingDong: invoice.remainingDong,
    paymentStatus: payStatus,
    employeeFundEnabled: invoice.employeeFundEnabled,
  });
  const pendingDeliverQty = invoice.lines.reduce(
    (sum, line) => sum + Math.max(0, line.quantity - (line.qtyDelivered ?? 0)),
    0,
  );
  const deliverableQty = invoice.lines.reduce((sum, line) => {
    const remain = Math.max(0, line.quantity - (line.qtyDelivered ?? 0));
    return sum + Math.min(remain, Math.max(0, line.stockQty ?? 0));
  }, 0);
  const canFulfillPreorder = deliverableQty > 0;
  const shortStockLines = invoice.lines.filter((line) => {
    const remain = Math.max(0, line.quantity - (line.qtyDelivered ?? 0));
    return remain > 0 && (line.stockQty ?? 0) < remain;
  });
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [alert, setAlert] = useState<ResultAlertModel | null>(null);
  const [voidOpen, setVoidOpen] = useState(false);
  const [voidReason, setVoidReason] = useState("");
  const [voidPending, startVoid] = useTransition();
  const [amountText, setAmountText] = useState(
    invoice.remainingDong > 0 ? String(invoice.remainingDong) : "",
  );
  const [method, setMethod] = useState<"CASH" | "TRANSFER" | "CARD">(
    (invoice.paymentMethod as "CASH" | "TRANSFER" | "CARD") || "CASH",
  );
  const [note, setNote] = useState("");
  const [receiveAccountKind, setReceiveAccountKind] = useState<"" | "COMPANY" | "PERSONAL">("");
  const [receiveAccountNote, setReceiveAccountNote] = useState("");

  function openPrintView() {
    window.open(invoiceDetailPath(invoice.invoiceNo), "_blank", "noopener,noreferrer");
  }

  async function onConfirmGoldThenPrint() {
    const printTab = window.open("about:blank", "_blank");
    setPending(true);
    setError(null);
    const result = await confirmInvoiceGoldDelivery({ saleId: invoice.saleId });
    if (!result.ok) {
      printTab?.close();
      setAlert({
        tone: "error",
        title: "Không xác nhận trả vàng",
        reason: formatActionError(result.message, "Không xác nhận trả vàng."),
      });
      setPending(false);
      return;
    }
    const next = await fetchInvoiceDetail(invoice.invoiceNo);
    if (next.ok) onUpdated?.(next.data);
    setPending(false);
    const path = invoiceDetailPath(invoice.invoiceNo);
    if (printTab) printTab.location.href = path;
    else window.open(path, "_blank", "noopener,noreferrer");
  }

  function onConfirmVoid() {
    const reason = voidReason.trim();
    if (reason.length < 3) {
      setError("Phải nhập lý do hủy (tối thiểu 3 ký tự).");
      return;
    }
    startVoid(async () => {
      if (invoice.exchangeGroupId) {
        const result = await voidExchangeInvoice({
          exchangeGroupId: invoice.exchangeGroupId,
          reason,
        });
        if (!result.ok) {
          setError(formatActionError(result.message, "Không hủy được phiếu đổi."));
          return;
        }
        setVoidOpen(false);
        setVoidReason("");
        const next: InvoiceDetail = {
          ...invoice,
          status: "VOIDED",
          saleStatus: "VOIDED",
          remainingDong: 0,
          voidedAt: new Date().toISOString(),
          voidedBy: invoice.voidedBy ?? "—",
          voidReason: reason,
        };
        onUpdated?.(next);
        setAlert({
          tone: "success",
          title: `Đã hủy đổi ${result.data.exchangeNo || ""}`.trim(),
          reason: `Hủy cả cặp mua + ${invoice.invoiceNo}.`,
        });
        return;
      }

      const result = await voidInvoice({ invoiceId: invoice.id, reason });
      if (!result.ok) {
        setError(formatActionError(result.message, "Không hủy được hóa đơn."));
        return;
      }
      setVoidOpen(false);
      setVoidReason("");
      const next: InvoiceDetail = {
        ...invoice,
        status: "VOIDED",
        saleStatus: "VOIDED",
        remainingDong: 0,
        voidedAt: new Date().toISOString(),
        voidedBy: invoice.voidedBy ?? "—",
        voidReason: reason,
      };
      onUpdated?.(next);
      setAlert({
        tone: "success",
        title: "Đã hủy hóa đơn",
        reason: `Hóa đơn ${invoice.invoiceNo} đã hủy. Kho đã hoàn (nếu đã xuất) và dòng tiền đã ghi hoàn tiền kèm lý do.`,
      });
    });
  }

  async function onCollect() {
    const amount = amountText ? Number(amountText) : 0;
    if (!Number.isInteger(amount) || amount <= 0) {
      setError("Nhập số tiền thu hợp lệ (VND nguyên).");
      return;
    }
    if (amount > invoice.remainingDong) {
      setError(`Không vượt số còn lại (${formatDong(invoice.remainingDong)}).`);
      return;
    }
    if (method === "TRANSFER") {
      if (receiveAccountKind !== "COMPANY" && receiveAccountKind !== "PERSONAL") {
        setError("Chuyển khoản phải chọn tài khoản công ty hoặc cá nhân.");
        return;
      }
      if (receiveAccountKind === "PERSONAL" && !receiveAccountNote.trim()) {
        setError("Tài khoản cá nhân cần thông tin nhận diện.");
        return;
      }
    }
    setPending(true);
    setError(null);
    const result = await collectSalePayment({
      saleId: invoice.saleId,
      amountDong: amount,
      paymentMethod: method,
      note: note || undefined,
      dueDate: invoice.dueDate,
      receiveAccountKind: method === "TRANSFER" ? receiveAccountKind || null : null,
      receiveAccountNote:
        method === "TRANSFER" && receiveAccountKind === "PERSONAL"
          ? receiveAccountNote.trim() || null
          : null,
    });
    if (!result.ok) {
      setError(formatActionError(result.message, "Thu tiền thất bại."));
      setPending(false);
      return;
    }
    const data = result.data;
    onUpdated?.({
      ...invoice,
      paidDong: data.paidDong,
      remainingDong: data.remainingDong,
      paymentStatus: data.paymentStatus as PaymentStatus,
      dueDate: data.dueDate,
      payments: [
        ...invoice.payments,
        {
          id: crypto.randomUUID(),
          saleId: invoice.saleId,
          amountDong: amount,
          paymentMethod: method,
          paidAt: new Date().toISOString(),
          actorEmail: invoice.actorEmail,
          note: note || null,
          receivedByName: null,
          receiveAccountKind:
            method === "TRANSFER" &&
            (receiveAccountKind === "COMPANY" || receiveAccountKind === "PERSONAL")
              ? receiveAccountKind
              : null,
          receiveAccountNote:
            method === "TRANSFER" && receiveAccountKind === "PERSONAL"
              ? receiveAccountNote.trim() || null
              : null,
        },
      ],
    });
    setAmountText(data.remainingDong > 0 ? String(data.remainingDong) : "");
    setNote("");
    setPending(false);
  }

  async function onFulfill() {
    setPending(true);
    setError(null);
    const result = await fulfillInvoicePreorder({ saleId: invoice.saleId });
    if (!result.ok) {
      setError(formatActionError(result.message, "Giao hàng thất bại."));
      setPending(false);
      return;
    }
    onUpdated?.({
      ...invoice,
      fulfillmentStatus: result.data.fulfillmentStatus,
      remainingDong: result.data.remainingDong,
      paymentStatus: result.data.paymentStatus as PaymentStatus,
    });
    setPending(false);
  }

  async function onCancelOrder() {
    setPending(true);
    setError(null);
    const result = await cancelInvoicePreorder({ saleId: invoice.saleId });
    if (!result.ok) {
      setError(formatActionError(result.message, "Hủy đặt hàng thất bại."));
      setPending(false);
      return;
    }
    onUpdated?.({
      ...invoice,
      fulfillmentStatus: result.data.fulfillmentStatus,
    });
    setPending(false);
  }

  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <button
        type="button"
        aria-label="Đóng chi tiết"
        onClick={onClose}
        className="absolute inset-0 bg-black/25"
      />
      <aside className="relative flex h-full w-full max-w-[440px] flex-col bg-white shadow-[-12px_0_40px_rgb(31_41_55/0.12)]">
        <div className="flex items-center justify-between border-b border-[var(--tlkv-line)] px-5 py-3.5">
          <h2 className="text-[16px] font-semibold">Chi tiết hóa đơn</h2>
          <button
            type="button"
            aria-label="Đóng"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--tlkv-muted)] hover:bg-[var(--tlkv-bg)]"
          >
            <X size={16} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[18px] font-bold text-[var(--tlkv-red)]">{invoice.invoiceNo}</p>
              <p className="mt-1 text-[12px] text-[var(--tlkv-muted)]">Mã bán {invoice.saleNo}</p>
            </div>
            {isVoided ? (
              <span className="rounded-full bg-[var(--tlkv-red-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--tlkv-red)]">
                Đã hủy
              </span>
            ) : (
              <span
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${invoiceLifecycleBadgeClass(lifecycle)}`}
              >
                {invoiceLifecycleLabel(lifecycle)}
              </span>
            )}
          </div>
          <div className="mt-2 flex flex-wrap gap-1">
            <span className="rounded-full bg-[var(--tlkv-slate-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--tlkv-slate)]">
              {transactionTypeLabel(invoice.transactionType)}
            </span>
            <span className="rounded-full bg-[var(--tlkv-amber-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--tlkv-amber)]">
              {fulfillmentLabel(invoice.transactionType, invoice.fulfillmentStatus)}
            </span>
            {!isVoided ? (
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${paymentStatusBadgeClass(payStatus)}`}
              >
                {paymentStatusLabel(payStatus)}
              </span>
            ) : null}
          </div>
          {isVoided ? (
            <p className="mt-2 rounded-lg border border-[var(--tlkv-red)]/30 bg-[var(--tlkv-red-soft)] px-2.5 py-1.5 text-[11px] text-[var(--tlkv-red)]">
              Hóa đơn đã hủy — khóa thu thêm / giao hàng / chỉnh sửa. Chỉ xem và in.
            </p>
          ) : !incomplete ? (
            <p className="mt-2 rounded-lg border border-[var(--tlkv-green)]/30 bg-[var(--tlkv-green-soft)] px-2.5 py-1.5 text-[11px] text-[var(--tlkv-green)]">
              Hóa đơn đã hoàn thành - khóa thu thêm / giao hàng. Chỉ in và xem.
            </p>
          ) : null}
          <p className="mt-2 text-[13px] text-[var(--tlkv-muted)]">
            {formatViDateTime(invoice.issuedAt)}
          </p>

          <section className="mt-4 rounded-[12px] border border-[var(--tlkv-line)] p-3">
            <p className="text-[12px] font-semibold text-[var(--tlkv-muted)]">Thông tin khách hàng</p>
            <p className="mt-1 text-[14px] font-semibold">{invoice.customerName}</p>
            <p className="text-[13px] text-[var(--tlkv-muted)]">
              {invoice.customerNo ?? "-"}
              {invoice.isWalkIn ? " · Khách vãng lai" : phone ? ` · ${phone}` : ""}
            </p>
            <p className="mt-1 text-[12px] text-[var(--tlkv-muted)]">
              Địa chỉ: {invoice.customerAddress || "-"}
            </p>
          </section>

          <section className="mt-3 rounded-[12px] border border-[var(--tlkv-line)] p-3">
            <p className="text-[12px] font-semibold text-[var(--tlkv-muted)]">Thông tin thanh toán</p>
            <div className="mt-2 flex items-center justify-between text-[13px]">
              <span>Trạng thái TT</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${paymentStatusBadgeClass(payStatus)}`}
              >
                {paymentStatusLabel(payStatus)}
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[13px]">
              <span>Hình thức</span>
              <span
                className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${paymentBadgeClass(invoice.paymentMethod)}`}
              >
                {paymentLabel(invoice.paymentMethod)}
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[13px]">
              <span>Tổng HĐ</span>
              <span className="font-medium">{formatDong(invoice.totalDong)}</span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[13px]">
              <span>Đã thanh toán</span>
              <span className="font-medium">{formatDong(invoice.paidDong)}</span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[13px]">
              <span>Còn lại</span>
              <span className="font-semibold text-[var(--tlkv-red)]">
                {formatDong(invoice.remainingDong)}
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[13px]">
              <span>Hẹn trả</span>
              <span className="font-medium">
                {invoice.dueDate
                  ? new Date(`${invoice.dueDate}T00:00:00`).toLocaleDateString("vi-VN")
                  : "-"}
              </span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[13px]">
              <span>NV đứng quầy</span>
              <span className="font-medium">{invoice.operatorName || "-"}</span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[13px]">
              <span>Nhân viên đăng nhập</span>
              <span className="font-medium">{staffName}</span>
            </div>
            <div className="mt-1.5 flex items-center justify-between text-[13px]">
              <span>Hẹn trả hàng</span>
              <span className="font-medium">
                {invoice.pickupDueAt
                  ? formatViDateTime(invoice.pickupDueAt)
                  : "-"}
              </span>
            </div>
            <p className="mt-2 text-[12px] text-[var(--tlkv-muted)]">
              Ghi chú: {invoice.note || "-"}
            </p>
            <InvoiceFundAuditFields invoice={invoice} />
          </section>

          {invoice.depositWorkflowStatus ? (
            <InvoiceDepositPanel
              saleId={invoice.saleId}
              remainingDong={invoice.remainingDong}
              onReloadInvoice={() => {
                void fetchInvoiceDetail(invoice.invoiceNo).then((next) => {
                  if (next.ok) onUpdated?.(next.data);
                });
              }}
            />
          ) : null}

          {invoice.transactionType === "PREORDER" &&
          !invoice.depositWorkflowStatus &&
          !isVoided &&
          invoice.fulfillmentStatus !== "FULFILLED" &&
          invoice.fulfillmentStatus !== "CANCELLED" ? (
            <section className="mt-3 rounded-[12px] border border-[var(--tlkv-line)] p-3">
              <p className="text-[12px] font-semibold text-[var(--tlkv-muted)]">Giao hàng đặt trước</p>
              <p className="mt-1 text-[12px] text-[var(--tlkv-muted)]">
                Kho chưa trừ. Giao hàng sẽ trừ tồn một lần. Hủy đặt không hoàn tiền tự động.
              </p>
              {shortStockLines.length > 0 ? (
                <div className="mt-2 rounded-lg bg-[var(--tlkv-amber-soft)] px-2.5 py-2 text-[12px] text-[var(--tlkv-amber)]">
                  <p className="font-semibold">
                    {canFulfillPreorder
                      ? `Chỉ giao được ${deliverableQty}/${pendingDeliverQty} món (thiếu tồn).`
                      : "Chưa đủ tồn để giao — nhập hàng trước."}
                  </p>
                  <ul className="mt-1 space-y-0.5">
                    {shortStockLines.map((line) => {
                      const remain = Math.max(0, line.quantity - (line.qtyDelivered ?? 0));
                      return (
                        <li key={`${line.skuId}-${line.name}`}>
                          {line.name}: còn giao {remain}, tồn {line.stockQty ?? 0}
                          {line.itemStatus === "BACKORDER" ? " · đặt hàng" : ""}
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ) : null}
              {error ? (
                <p className="mt-2 text-[12px] text-[var(--tlkv-red)]">{error}</p>
              ) : null}
              <div className="mt-3 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={pending}
                  onClick={() => void onCancelOrder()}
                  className="h-10 rounded-lg border border-[var(--tlkv-line)] text-[13px] font-medium disabled:opacity-40"
                >
                  Hủy đặt
                </button>
                <button
                  type="button"
                  disabled={pending || !canFulfillPreorder}
                  onClick={() => void onFulfill()}
                  className="h-10 rounded-lg bg-[var(--tlkv-red)] text-[13px] font-semibold text-white disabled:opacity-40"
                >
                  {pending ? "Đang giao..." : "Giao hàng"}
                </button>
              </div>
            </section>
          ) : null}

          {!isVoided && invoice.remainingDong > 0 && !invoice.employeeFundEnabled ? ( // Cursor - invoice-collect-wait-yc-confirm - 26/12/2026
            <section className="mt-3 rounded-[12px] border border-[var(--tlkv-amber)]/40 bg-[var(--tlkv-amber-soft)]/40 p-3">
              <p className="text-[12px] font-semibold text-[var(--tlkv-amber)]">Thu tiền còn lại</p>
              <label className="mt-2 block text-[13px]">
                Số tiền thu (VND)
                <DongInput value={amountText} onValueChange={setAmountText} className={FIELD} />
              </label>
              <label className="mt-2 block text-[13px]">
                Hình thức
                <select
                  value={method}
                  onChange={(e) => {
                    const next = e.target.value as "CASH" | "TRANSFER" | "CARD";
                    setMethod(next);
                    if (next !== "TRANSFER") {
                      setReceiveAccountKind("");
                      setReceiveAccountNote("");
                    }
                  }}
                  className={FIELD}
                >
                  <option value="CASH">Tiền mặt</option>
                  <option value="TRANSFER">Chuyển khoản</option>
                  <option value="CARD">Thẻ</option>
                </select>
              </label>
              {method === "TRANSFER" ? (
                <>
                  <label className="mt-2 block text-[13px]">
                    Tài khoản nhận (TLKV)
                    <select
                      value={receiveAccountKind}
                      onChange={(e) =>
                        setReceiveAccountKind(e.target.value as "" | "COMPANY" | "PERSONAL")
                      }
                      className={FIELD}
                    >
                      <option value="">Chọn…</option>
                      <option value="COMPANY">Công ty</option>
                      <option value="PERSONAL">Cá nhân</option>
                    </select>
                  </label>
                  {receiveAccountKind === "PERSONAL" ? (
                    <label className="mt-2 block text-[13px]">
                      Nhận diện TK cá nhân
                      <input
                        value={receiveAccountNote}
                        onChange={(e) => setReceiveAccountNote(e.target.value)}
                        className={FIELD}
                        placeholder="Tên chủ TK / số TK"
                      />
                    </label>
                  ) : null}
                </>
              ) : null}
              <label className="mt-2 block text-[13px]">
                Ghi chú
                <input
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className={FIELD}
                  placeholder="Tùy chọn"
                />
              </label>
              {error ? <p className="mt-2 text-[12px] text-[var(--tlkv-red)]">{error}</p> : null}
              <button
                type="button"
                disabled={pending}
                onClick={() => void onCollect()}
                className="mt-3 h-10 w-full rounded-lg bg-[var(--tlkv-red)] text-[13px] font-semibold text-white disabled:opacity-40"
              >
                {pending ? "Đang thu..." : "Xác nhận thu tiền"}
              </button>
            </section>
          ) : null}

          <section className="mt-3 rounded-[12px] border border-[var(--tlkv-line)] p-3">
            <p className="text-[12px] font-semibold text-[var(--tlkv-muted)]">Lịch sử thanh toán</p>
            {invoice.payments.length === 0 ? (
              <p className="mt-2 text-[12px] text-[var(--tlkv-muted)]">Chưa có lần thu nào.</p>
            ) : (
              <ul className="mt-2 space-y-2">
                {invoice.payments.map((p) => (
                  <li
                    key={p.id}
                    className="flex items-start justify-between gap-2 border-b border-[var(--tlkv-line)] pb-2 text-[12px] last:border-b-0 last:pb-0"
                  >
                    <div>
                      <p className="font-medium">{formatDong(p.amountDong)}</p>
                      <p className="text-[var(--tlkv-muted)]">
                        {paymentLabel(p.paymentMethod)}
                        {receiveAccountKindLabel(p.receiveAccountKind)
                          ? ` · ${receiveAccountKindLabel(p.receiveAccountKind)}`
                          : ""}{" "}
                        · {formatViDateTime(p.paidAt)}
                      </p>
                      {p.receiveAccountNote ? (
                        <p className="text-[var(--tlkv-muted)]">{p.receiveAccountNote}</p>
                      ) : null}
                      {p.note ? <p className="text-[var(--tlkv-muted)]">{p.note}</p> : null}
                    </div>
                    <span className="shrink-0 text-[var(--tlkv-muted)]">
                      {p.receivedByName || (p.actorEmail.split("@")[0] ?? p.actorEmail)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <table className="mt-4 w-full text-left text-[12px]">
            <thead className="text-[11px] text-[var(--tlkv-muted)]">
              <tr className="border-b border-[var(--tlkv-line)]">
                <th className="py-2 font-medium">STT</th>
                <th className="py-2 font-medium">Sản phẩm</th>
                <th className="py-2 text-right font-medium">KL/SL</th>
                <th className="py-2 text-right font-medium">Thành tiền</th>
              </tr>
            </thead>
            <tbody>
              {invoice.lines.map((line, index) => (
                <tr key={`${line.skuId}-${index}`} className="border-b border-[var(--tlkv-line)] last:border-b-0">
                  <td className="py-2 align-top">{index + 1}</td>
                  <td className="py-2 pr-2">
                    <p className="font-medium">{line.name}</p>
                    <p className="text-[11px] text-[var(--tlkv-muted)]">{line.sku}</p>
                    {line.goldAmountDong == null ? (
                      <p className="text-[11px] text-[var(--tlkv-muted)]">
                        {/* Cursor - no-hl-piece-display - 16/12/2026 */}
                        {!displayAsPiece(line.weightChi, line.purityRaw ?? line.purity, {
                          metalClass: line.metalClass,
                          receiveMetalKind: line.receiveMetalKind,
                          measuredWeightChi: line.measuredWeightChi, // Cursor - silver-chi-by-weight - 18/12/2026
                        }) && line.weightChi > 0
                          ? `${formatDong(Math.round(line.unitPriceDong / line.weightChi))}/chỉ`
                          : formatDong(line.unitPriceDong)}
                      </p>
                    ) : (
                      <p className="text-[11px] text-[var(--tlkv-muted)]">
                        Vàng {formatDong(line.goldAmountDong)}
                        {line.stoneWeightChi > 0 || line.stonePriceDong > 0
                          ? ` · Đá ${line.stoneWeightChi > 0 ? `${formatChi(line.stoneWeightChi)}, ` : ""}${line.stoneQuantity > 0 ? `${line.stoneQuantity} viên × ${formatDong(line.stoneUnitPriceDong)} = ` : ""}${formatDong(line.stonePriceDong)}`
                          : ""}
                        {(line.laborFinalDong ?? 0) !== 0 ? ` · Công ${formatDong(line.laborFinalDong ?? 0)}` : ""}
                        {" / chiếc"}
                      </p>
                    )}
                  </td>
                  <td className="py-2 text-right align-top">
                    <p>{line.quantity}</p>
                    <p className="text-[11px] text-[var(--tlkv-muted)]">
                      {/* Cursor - silver-only-piece-display - 16/12/2026 */}
                      {formatWeightChiOrPiece(line.weightChi, line.purityRaw ?? line.purity, {
                        metalClass: line.metalClass,
                        receiveMetalKind: line.receiveMetalKind,
                        measuredWeightChi: line.measuredWeightChi, // Cursor - silver-chi-by-weight - 18/12/2026
                      })}
                    </p>
                  </td>
                  <td className="py-2 text-right align-top font-medium">
                    {formatDong(line.totalPriceDong)}
                  </td>
                </tr>
              ))}
              {invoice.charges.map((charge) => (
                <tr key={charge.id} className="border-b border-[var(--tlkv-line)] last:border-b-0">
                  <td className="py-2 align-top">+</td>
                  <td className="py-2 pr-2">
                    <p className="font-medium">{charge.name}</p>
                    {charge.reason ? (
                      <p className="text-[11px] text-[var(--tlkv-muted)]">{charge.reason}</p>
                    ) : null}
                  </td>
                  <td className="py-2 text-right align-top">1</td>
                  <td className="py-2 text-right align-top font-medium">
                    {formatDong(charge.amountDong)}
                  </td>
                </tr>
              ))}
              {/* Cursor - p18-voucher-type2-type4 - 24/12/2026 */}
              {(invoice.vouchers ?? []).map((voucher, index) => (
                <tr key={`${voucher.code}-${voucher.targetSku ?? index}`} className="border-b border-[var(--tlkv-line)] last:border-b-0">
                  <td className="py-2 align-top">−</td>
                  <td colSpan={2} className="w-0 py-2 pr-2">
                    <p className="font-medium">
                      Voucher <span className="font-mono">{voucher.code}</span>
                    </p>
                    <p className="text-[11px] text-[var(--tlkv-muted)]">
                      {voucher.name}
                      {voucher.targetSku ? ` · ${voucher.targetSku}` : ""}
                    </p>
                  </td>
                  <td className="py-2 text-right align-top font-medium whitespace-nowrap text-green-700">
                    -{formatDong(voucher.discountDong)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="mt-4 space-y-1 text-[13px]">
            <div className="flex justify-between">
              <span>Tổng đơn</span>
              <span>{formatDong(invoice.totalDong)}</span>
            </div>
            <div className="flex justify-between">
              <span>Còn lại</span>
              <span className="font-medium text-[var(--tlkv-red)]">
                {formatDong(invoice.remainingDong)}
              </span>
            </div>
            <div className="mt-2 flex items-start justify-between border-t border-[var(--tlkv-line)] pt-2">
              <span className="font-semibold">Đã thanh toán</span>
              <div className="text-right">
                <p className="text-[20px] leading-none font-bold text-[var(--tlkv-red)]">
                  {formatDong(invoice.paidDong)}
                </p>
                <p className="mt-1 max-w-[220px] text-[11px] text-[var(--tlkv-muted)]">
                  {formatDongInWords(invoice.paidDong)}
                </p>
              </div>
            </div>
          </div>

          {isVoided ? (
            <section className="mt-4 rounded-[12px] border border-[var(--tlkv-red)]/40 bg-[var(--tlkv-red-soft)]/50 p-3">
              <p className="text-[12px] font-semibold text-[var(--tlkv-red)]">Lý do hủy</p>
              <p className="mt-1 text-[13px] text-[var(--tlkv-text)]">
                {invoice.voidReason?.trim() || "Không ghi nhận lý do."}
              </p>
              <p className="mt-2 text-[12px] text-[var(--tlkv-muted)]">
                Không thu thêm / giao hàng / chỉnh sửa. Chỉ xem lịch sử và in.
              </p>
              {(invoice.voidedBy || invoice.voidedAt) && (
                <p className="mt-1 text-[11px] text-[var(--tlkv-muted)]">
                  {invoice.voidedBy ? `Người hủy: ${invoice.voidedBy}` : null}
                  {invoice.voidedAt ? ` · ${formatViDateTime(invoice.voidedAt)}` : null}
                </p>
              )}
            </section>
          ) : null}
        </div>

        <div className="flex flex-wrap gap-2 border-t border-[var(--tlkv-line)] px-5 py-3">
          {canVoidInvoice && !isVoided ? (
            <button
              type="button"
              disabled={pending || voidPending}
              onClick={() => {
                setError(null);
                setVoidOpen(true);
              }}
              className="inline-flex h-10 flex-1 items-center justify-center rounded-lg border border-[var(--tlkv-red)] bg-white text-[13px] font-semibold text-[var(--tlkv-red)] disabled:opacity-40"
            >
              {invoice.exchangeGroupId ? "Hủy đổi" : "Hủy hóa đơn"}
            </button>
          ) : null}
          {printAction === "confirm-gold" ? (
            <button
              type="button"
              disabled={pending}
              onClick={() => void onConfirmGoldThenPrint()}
              className="inline-flex h-10 flex-1 items-center justify-center whitespace-nowrap rounded-lg border border-[var(--tlkv-line)] px-2 text-[13px] font-medium hover:bg-[var(--tlkv-bg)] disabled:opacity-40"
            >
              {pending ? "Đang xác nhận..." : "Xác nhận trả vàng"}
            </button>
          ) : printAction === "print" ? (
            <button
              type="button"
              onClick={openPrintView}
              className="inline-flex h-10 flex-1 items-center justify-center gap-1.5 rounded-lg border border-[var(--tlkv-line)] text-[13px] font-medium hover:bg-[var(--tlkv-bg)]"
            >
              <Printer size={16} />
              In hóa đơn
            </button>
          ) : (
            <p className="flex-1 self-center text-[12px] text-[var(--tlkv-muted)]">
              In hóa đơn sau khi Quỹ tiền xác nhận, hoặc khi hóa đơn đã hoàn thành.
            </p>
          )}
          <button
            type="button"
            onClick={onClose}
            className="h-10 flex-1 rounded-lg bg-[var(--tlkv-red)] text-[13px] font-semibold text-white"
          >
            Đóng
          </button>
        </div>
      </aside>

      {voidOpen ? (
        <Modal
          title={
            invoice.exchangeGroupId
              ? `Hủy đổi · ${invoice.invoiceNo}`
              : `Hủy hóa đơn ${invoice.invoiceNo}`
          }
          onClose={() => (voidPending ? undefined : setVoidOpen(false))}
          footer={
            <div className="flex justify-end gap-2">
              <button
                type="button"
                disabled={voidPending}
                onClick={() => setVoidOpen(false)}
                className="h-10 rounded-lg border border-[var(--tlkv-line)] px-4 text-[13px] font-medium"
              >
                Đóng
              </button>
              <button
                type="button"
                disabled={voidPending}
                onClick={onConfirmVoid}
                className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white disabled:opacity-50"
              >
                {voidPending ? "Đang hủy..." : "Xác nhận hủy"}
              </button>
            </div>
          }
        >
          <p className="text-[13px] text-[var(--tlkv-muted)]">
            {invoice.exchangeGroupId
              ? "Hủy đồng thời phiếu mua + đơn hàng cùng nhóm đổi. Không hủy một phía."
              : "Hủy là giao dịch bù trừ: hoàn kho (nếu đã xuất), ghi chi hoàn tiền trên sổ quỹ kèm lý do, và ghi nhật ký hệ thống. Không chỉnh sửa nội dung hóa đơn đã phát hành."}
          </p>
          <label className="mt-3 block text-[12px] font-medium">
            Lý do hủy
            <textarea
              value={voidReason}
              onChange={(event) => setVoidReason(event.target.value)}
              rows={3}
              disabled={voidPending}
              className="mt-1 w-full rounded-lg border border-[var(--tlkv-line)] px-3 py-2 text-[13px] outline-none focus:border-[var(--tlkv-red)]"
              placeholder="Ví dụ: khách đổi ý, nhập sai sản phẩm..."
            />
          </label>
        </Modal>
      ) : null}

      {alert ? <ResultAlert alert={alert} onClose={() => setAlert(null)} /> : null}
    </div>
  );
}

/** Skeleton drawer while `fetchInvoiceDetail` runs after «Xem». */
export function InvoiceDrawerSkeleton({
  invoiceNo,
  onClose,
}: {
  invoiceNo?: string | null;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-40 flex justify-end">
      <button
        type="button"
        aria-label="Đóng chi tiết"
        onClick={onClose}
        className="absolute inset-0 bg-black/25"
      />
      <aside
        role="dialog"
        aria-modal="true"
        aria-busy="true"
        aria-label="Đang tải chi tiết hóa đơn"
        className="relative flex h-full w-full max-w-[440px] flex-col bg-white shadow-[-12px_0_40px_rgb(31_41_55/0.12)]"
      >
        <div className="flex items-center justify-between border-b border-[var(--tlkv-line)] px-5 py-3.5">
          <h2 className="text-[16px] font-semibold">Chi tiết hóa đơn</h2>
          <button
            type="button"
            aria-label="Đóng"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-[var(--tlkv-muted)] hover:bg-[var(--tlkv-bg)]"
          >
            <X size={16} />
          </button>
        </div>
        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {invoiceNo ? (
            <p className="text-[18px] font-bold text-[var(--tlkv-red)]">{invoiceNo}</p>
          ) : (
            <div className="h-7 w-36 animate-pulse rounded-md bg-[var(--tlkv-line)]/45" />
          )}
          <div className="h-3 w-44 animate-pulse rounded-md bg-[var(--tlkv-line)]/35" />
          <div className="mt-4 space-y-2">
            <div className="h-16 animate-pulse rounded-[12px] bg-[var(--tlkv-line)]/30" />
            <div className="h-16 animate-pulse rounded-[12px] bg-[var(--tlkv-line)]/30" />
            <div className="h-24 animate-pulse rounded-[12px] bg-[var(--tlkv-line)]/25" />
            <div className="h-32 animate-pulse rounded-[12px] bg-[var(--tlkv-line)]/25" />
          </div>
          <p className="pt-2 text-[13px] text-[var(--tlkv-muted)]">Đang tải chi tiết…</p>
        </div>
      </aside>
    </div>
  );
}
