"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, DownloadSimple, EnvelopeSimple, Plus, Printer } from "@phosphor-icons/react";
import { ROUTES } from "@/shared/navigation/routes";
import { formatDong } from "@/shared/lib/money";
import { formatViDateTime } from "@/shared/lib/datetime";
import { ResultAlert, type ResultAlertModel } from "@/shared/ui/ResultAlert";
import { Modal } from "@/shared/ui/Modal";
import { InvoiceDocument, invoiceCertificateRowCount } from "./InvoiceDocument";
import { PrintCalibrationPanel } from "./PrintCalibrationPanel";
import { loadPrinterProfile } from "./print-storage";
import {
  createTestPrintPayload,
  DEFAULT_PRINTER_PROFILE,
  type PrinterProfile,
} from "./print-template";
import {
  confirmInvoiceGoldDelivery,
  fetchInvoiceDetail,
  voidExchangeInvoice,
  voidInvoice,
} from "./actions";
import { formatActionError } from "@/shared/lib/action-result";
import { printSalesInvoiceDocument } from "./print";
import {
  effectivePaymentStatus,
  invoiceLifecycleBadgeClass,
  invoiceLifecycleLabel,
  invoiceLifecycleStatus,
  invoiceStatusLabel,
  canPrintSalesInvoice,
  invoiceDetailPrintAction,
  paymentStatusLabel,
  fulfillmentLabel,
} from "./labels";
import type { InvoiceDetail } from "./types";
import { InvoiceDepositPanel } from "@/modules/sale-deposit/components/InvoiceDepositPanel";
import {
  InvoiceFundAuditFields,
  shouldShowInvoiceFundAudit,
} from "./components/InvoiceFundAuditFields";

export function InvoiceDetailView({
  invoice: initialInvoice,
  isAdmin = false,
  canVoidInvoice = false,
}: {
  invoice: InvoiceDetail;
  isAdmin?: boolean;
  canVoidInvoice?: boolean;
}) {
  const router = useRouter();
  const [invoice, setInvoice] = useState(initialInvoice);
  const [alert, setAlert] = useState<ResultAlertModel | null>(null);
  const [printer, setPrinter] = useState<PrinterProfile>(DEFAULT_PRINTER_PROFILE);
  const [testMode, setTestMode] = useState(false);
  const [voidOpen, setVoidOpen] = useState(false);
  const [voidReason, setVoidReason] = useState("");
  const [voidPending, startVoid] = useTransition();
  const [goldConfirmPending, setGoldConfirmPending] = useState(false);
  const detailPayStatus = effectivePaymentStatus(
    invoice.paymentStatus,
    invoice.remainingDong,
    invoice.dueDate,
    undefined,
    invoice.paidDong,
  );
  const detailLifecycle = invoiceLifecycleStatus(
    invoice.remainingDong,
    invoice.transactionType,
    invoice.fulfillmentStatus,
    detailPayStatus,
  );
  const allowSalesInvoicePrint = canPrintSalesInvoice({
    depositWorkflowStatus: invoice.depositWorkflowStatus,
    fulfillmentStatus: invoice.fulfillmentStatus,
    employeeFundEnabled: invoice.employeeFundEnabled,
    cashFundConfirmed: invoice.cashFundConfirmed,
    invoiceCompleted: detailLifecycle === "COMPLETED",
  }); // Cursor - invoice-print-after-cash-confirm - 26/12/2026
  const isVoided = invoice.status === "VOIDED" || invoice.saleStatus === "VOIDED";
  const printAction = invoiceDetailPrintAction({
    allowSalesInvoicePrint,
    voided: isVoided,
    transactionType: invoice.transactionType,
    fulfillmentStatus: invoice.fulfillmentStatus,
    remainingDong: invoice.remainingDong,
    paymentStatus: detailPayStatus,
    employeeFundEnabled: invoice.employeeFundEnabled,
  });
  const allowPrintRef = useRef(printAction !== "hidden");
  allowPrintRef.current = printAction !== "hidden";
  const printActionRef = useRef(printAction);
  printActionRef.current = printAction;
  const confirmGoldPrintRef = useRef<() => void>(() => {});

  /** Print via blank iframe at phôi 205×148 mm (not A4/Letter). */
  function printWithoutBrowserChrome() {
    printSalesInvoiceDocument();
  }

  useEffect(() => {
    setInvoice(initialInvoice);
  }, [initialInvoice]);

  useEffect(() => {
    setPrinter(loadPrinterProfile());
  }, []);

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.key === "F9") {
        event.preventDefault();
        if (!allowPrintRef.current) return;
        if (printActionRef.current === "confirm-gold") {
          confirmGoldPrintRef.current();
          return;
        }
        setTestMode(false);
        window.setTimeout(() => printWithoutBrowserChrome(), 0);
      }
    }
    function onAfterPrint() {
      setTestMode(false);
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("afterprint", onAfterPrint);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("afterprint", onAfterPrint);
    };
  }, []);

  function printInvoice() {
    if (!allowPrintRef.current) return;
    setTestMode(false);
    window.setTimeout(() => printWithoutBrowserChrome(), 0);
  }

  async function confirmGoldThenPrint() {
    if (printActionRef.current !== "confirm-gold") return;
    setGoldConfirmPending(true);
    const result = await confirmInvoiceGoldDelivery({ saleId: invoice.saleId });
    if (!result.ok) {
      setAlert({
        tone: "error",
        title: "Không xác nhận trả vàng",
        reason: formatActionError(result.message, "Không xác nhận trả vàng."),
      });
      setGoldConfirmPending(false);
      return;
    }
    const next = await fetchInvoiceDetail(invoice.invoiceNo);
    if (next.ok) setInvoice(next.data);
    setGoldConfirmPending(false);
    router.refresh();
    window.setTimeout(() => {
      setTestMode(false);
      printWithoutBrowserChrome();
    }, 50);
  }
  confirmGoldPrintRef.current = () => {
    void confirmGoldThenPrint();
  };

  function printTest() {
    setTestMode(true);
    window.setTimeout(() => printWithoutBrowserChrome(), 50);
  }

  function onConfirmVoid() {
    const reason = voidReason.trim();
    if (reason.length < 3) {
      setAlert({
        tone: "error",
        title: "Thiếu lý do hủy",
        reason: "Phải nhập lý do hủy (tối thiểu 3 ký tự).",
      });
      return;
    }
    startVoid(async () => {
      if (invoice.exchangeGroupId) {
        const result = await voidExchangeInvoice({
          exchangeGroupId: invoice.exchangeGroupId,
          reason,
        });
        if (!result.ok) {
          setAlert({
            tone: "error",
            title: "Không hủy được phiếu đổi",
            reason: formatActionError(result.message),
          });
          return;
        }
        setVoidOpen(false);
        setVoidReason("");
        setInvoice({
          ...invoice,
          status: "VOIDED",
          saleStatus: "VOIDED",
          remainingDong: 0,
          voidedAt: new Date().toISOString(),
          voidedBy: invoice.voidedBy ?? "—",
          voidReason: reason,
        });
        setAlert({
          tone: "success",
          title: `Đã hủy đổi ${result.data.exchangeNo || ""}`.trim(),
          reason: `Hủy cả cặp mua + ${invoice.invoiceNo}.`,
        });
        router.refresh();
        return;
      }

      const result = await voidInvoice({ invoiceId: invoice.id, reason });
      if (!result.ok) {
        setAlert({
          tone: "error",
          title: "Không hủy được hóa đơn",
          reason: formatActionError(result.message),
        });
        return;
      }
      setVoidOpen(false);
      setVoidReason("");
      setInvoice({
        ...invoice,
        status: "VOIDED",
        saleStatus: "VOIDED",
        remainingDong: 0,
        voidedAt: new Date().toISOString(),
        voidedBy: invoice.voidedBy ?? "—",
        voidReason: reason,
      });
      setAlert({
        tone: "success",
        title: "Đã hủy hóa đơn",
        reason: `Hóa đơn ${invoice.invoiceNo} đã hủy. Kho đã hoàn (nếu đã xuất) và dòng tiền đã ghi hoàn tiền kèm lý do.`,
      });
      router.refresh();
    });
  }

  const rowCount = invoiceCertificateRowCount(invoice);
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

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-2 print:hidden">
        <button
          type="button"
          onClick={() => router.push(ROUTES.invoices)}
          className="inline-flex h-10 items-center gap-2 rounded-lg border border-[var(--tlkv-line)] bg-white px-3 text-[13px] font-medium"
        >
          <ArrowLeft size={16} />
          Quay lại
        </button>
        <div className="flex flex-wrap gap-2">
          {canVoidInvoice && !isVoided ? (
            <button
              type="button"
              onClick={() => setVoidOpen(true)}
              className="inline-flex h-10 items-center gap-2 rounded-lg border border-[var(--tlkv-red)] bg-white px-3 text-[13px] font-semibold text-[var(--tlkv-red)]"
            >
              {invoice.exchangeGroupId ? "Hủy đổi" : "Hủy hóa đơn"}
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => router.push(ROUTES.pos)}
            className="inline-flex h-10 items-center gap-2 rounded-lg bg-[var(--tlkv-red)] px-3 text-[13px] font-semibold text-white"
          >
            <Plus size={16} weight="bold" />
            Tạo đơn hàng mới
          </button>
          {printAction === "confirm-gold" ? (
            <button
              type="button"
              disabled={goldConfirmPending}
              onClick={() => void confirmGoldThenPrint()}
              className="inline-flex h-10 items-center whitespace-nowrap rounded-lg border border-[var(--tlkv-line)] bg-white px-3 text-[13px] font-medium disabled:opacity-40"
            >
              {goldConfirmPending ? "Đang xác nhận..." : "Xác nhận trả vàng"}
            </button>
          ) : printAction === "print" ? (
            <>
              <button
                type="button"
                onClick={printInvoice}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-[var(--tlkv-line)] bg-white px-3 text-[13px] font-medium"
              >
                <Printer size={16} />
                In hóa đơn F9
              </button>
              <button
                type="button"
                onClick={printInvoice}
                className="inline-flex h-10 items-center gap-2 rounded-lg border border-[var(--tlkv-line)] bg-white px-3 text-[13px] font-medium"
              >
                <DownloadSimple size={16} />
                Tải PDF
              </button>
            </>
          ) : (
            <p className="self-center text-[12px] text-[var(--tlkv-muted)]">
              In hóa đơn sau khi Quỹ tiền xác nhận, hoặc khi hóa đơn đã hoàn thành.
            </p>
          )}
          <button
            type="button"
            onClick={() =>
              setAlert({
                tone: "error",
                title: "Chưa gửi được hóa đơn",
                reason: "Chưa kết nối nhà cung cấp email / hóa đơn điện tử.",
                detail: "Hóa đơn đã phát hành không bị tạo lại. Chỉ cần in hoặc tải PDF.",
              })
            }
            className="inline-flex h-10 items-center gap-2 rounded-lg border border-[var(--tlkv-line)] bg-white px-3 text-[13px] font-medium"
          >
            <EnvelopeSimple size={16} />
            Gửi hóa đơn
          </button>
        </div>
      </div>

      {isVoided ? (
        <div className="rounded-[12px] border border-[var(--tlkv-red)] bg-[var(--tlkv-red-soft)] px-4 py-3 text-[13px] text-[var(--tlkv-red)] print:hidden">
          <p className="font-semibold">
            {invoiceStatusLabel(invoice.status, invoice.saleStatus)}
          </p>
          {invoice.voidReason ? <p className="mt-1">Lý do: {invoice.voidReason}</p> : null}
          <p className="mt-1 text-[12px]">
            {invoice.voidedBy ? `Người hủy: ${invoice.voidedBy}` : null}
            {invoice.voidedAt ? ` · ${formatViDateTime(invoice.voidedAt)}` : null}
          </p>
        </div>
      ) : null}

      {isAdmin ? (
        <PrintCalibrationPanel
          profile={printer}
          onChange={setPrinter}
          onTestPrint={printTest}
        />
      ) : null}

      <div className="overflow-x-auto rounded-[12px] bg-white p-4 shadow-[var(--tlkv-shadow)] print:overflow-visible print:rounded-none print:bg-transparent print:p-0 print:shadow-none">
        {rowCount > 8 ? (
          <p className="mb-3 text-[12px] text-[var(--tlkv-muted)] print:hidden">
            Giấy đảm bảo vàng in tối đa 8 dòng (vàng, đá, tiền công, khoản thu thêm). Đơn này có {rowCount}{" "}
            dòng; các dòng sau dòng 8 không in trên mẫu.
          </p>
        ) : rowCount > 4 ? (
          <p className="mb-3 text-[12px] text-[var(--tlkv-muted)] print:hidden">
            Đơn có {rowCount} dòng in: chữ trong bảng được thu nhỏ để vừa 4 dòng kẻ của phôi. Kiểm tra bản in trước khi giao khách.
          </p>
        ) : null}
        <p className="mb-3 text-[12px] text-[var(--tlkv-muted)] print:hidden">
          Màn hình hiển thị đủ phôi + dữ liệu để căn. Khi in chỉ xuất lớp dữ liệu lên phôi in sẵn
          205 × 148 mm (không in nền/logo/khung).
        </p>
        {testMode ? (
          <InvoiceDocument
            payload={createTestPrintPayload()}
            printer={printer}
            showTemplateBackground
            showCalibrationMarks
          />
        ) : (
          <InvoiceDocument invoice={invoice} printer={printer} showTemplateBackground />
        )}
      </div>

      <section className="rounded-[12px] bg-white p-4 shadow-[var(--tlkv-shadow)] print:hidden">
        <h2 className="text-[14px] font-semibold">Thanh toán và giao hàng</h2>
        <p className="mt-1 text-[12px] text-[var(--tlkv-muted)]">
          {isVoided
            ? "Hóa đơn đã hủy — không thu thêm / giao hàng / chỉnh sửa."
            : "Trạng thái tổng hợp tự động từ thanh toán × trả vàng. Hóa đơn chưa hoàn thành vẫn thu thêm / giao hàng được."}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {isVoided ? (
            <span className="inline-flex rounded-full bg-[var(--tlkv-red-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--tlkv-red)]">
              Đã hủy
            </span>
          ) : (
            <span
              className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ${invoiceLifecycleBadgeClass(lifecycle)}`}
            >
              {invoiceLifecycleLabel(lifecycle)}
            </span>
          )}
          <span className="text-[12px] text-[var(--tlkv-muted)]">
            TT: {paymentStatusLabel(payStatus)}
          </span>
        </div>
        <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 text-[13px] md:grid-cols-3">
          <div>
            <dt className="text-[var(--tlkv-muted)]">Tổng</dt>
            <dd className="font-semibold">{formatDong(invoice.totalDong)}</dd>
          </div>
          <div>
            <dt className="text-[var(--tlkv-muted)]">Đã thanh toán</dt>
            <dd className="font-semibold">{formatDong(invoice.paidDong)}</dd>
          </div>
          <div>
            <dt className="text-[var(--tlkv-muted)]">Còn lại</dt>
            <dd className="font-semibold text-[var(--tlkv-red)]">
              {formatDong(invoice.remainingDong)}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--tlkv-muted)]">Hẹn trả tiền</dt>
            <dd className="font-medium">
              {invoice.dueDate
                ? new Date(`${invoice.dueDate}T00:00:00`).toLocaleDateString("vi-VN")
                : "-"}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--tlkv-muted)]">Hẹn trả hàng</dt>
            <dd className="font-medium">
              {invoice.pickupDueAt
                ? new Date(invoice.pickupDueAt).toLocaleString("vi-VN")
                : "-"}
            </dd>
          </div>
          <div>
            <dt className="text-[var(--tlkv-muted)]">Hàng</dt>
            <dd className="font-medium">
              {fulfillmentLabel(invoice.transactionType, invoice.fulfillmentStatus)}
            </dd>
          </div>
          {/* START - Cursor - invoice-staff-display - 24/12/2026 */}
          <div>
            <dt className="text-[var(--tlkv-muted)]">NV đứng quầy</dt>
            <dd className="font-medium">{invoice.operatorName || "-"}</dd>
          </div>
          <div>
            <dt className="text-[var(--tlkv-muted)]">Nhân viên đăng nhập</dt>
            <dd className="font-medium">
              {invoice.actorEmail.split("@")[0] ?? invoice.actorEmail}
            </dd>
          </div>
          {shouldShowInvoiceFundAudit(invoice) ? (
            <div className="col-span-2 md:col-span-3">
              <InvoiceFundAuditFields invoice={invoice} />
            </div>
          ) : null}
          {/* END - Cursor - invoice-staff-display - 24/12/2026 */}
        </dl>
        {invoice.charges.length > 0 ? (
          <ul className="mt-3 space-y-1 text-[13px]">
            {invoice.charges.map((charge) => (
              <li key={charge.id} className="flex justify-between gap-3">
                <span>
                  {charge.name}
                  {charge.reason ? ` (${charge.reason})` : ""}
                </span>
                <span className="font-medium">{formatDong(charge.amountDong)}</span>
              </li>
            ))}
          </ul>
        ) : null}
        {invoice.vouchers && invoice.vouchers.length > 0 ? (
          <ul className="mt-3 space-y-1 border-t border-[var(--tlkv-line)] pt-3 text-[13px]">
            {/* Cursor - p18-voucher-type2-type4 - 24/12/2026 */}
            {invoice.vouchers.map((voucher, index) => (
              <li key={`${voucher.code}-${voucher.targetSku ?? index}`} className="flex justify-between gap-3">
                <span className="min-w-0">
                  Voucher <span className="font-mono font-semibold">{voucher.code}</span>{" "}
                  <span className="text-[var(--tlkv-muted)]">
                    {voucher.name}
                    {voucher.targetSku ? ` · ${voucher.targetSku}` : ""}
                  </span>
                </span>
                <span className="shrink-0 font-medium text-green-700">
                  -{formatDong(voucher.discountDong)}
                </span>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      {invoice.depositWorkflowStatus ? (
        <div className="print:hidden">
          <InvoiceDepositPanel
            saleId={invoice.saleId}
            remainingDong={invoice.remainingDong}
            onReloadInvoice={() => {
              window.location.reload();
            }}
          />
        </div>
      ) : null}

      {voidOpen ? (
        <Modal
          title={
            invoice.exchangeGroupId
              ? `Hủy đổi · ${invoice.invoiceNo}`
              : `Hủy hóa đơn ${invoice.invoiceNo}`
          }
          onClose={() => (voidPending ? undefined : setVoidOpen(false))}
          footer={
            <>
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
                className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white disabled:opacity-40"
              >
                {voidPending ? "Đang hủy..." : "Xác nhận hủy"}
              </button>
            </>
          }
        >
          <p className="text-[13px] text-[var(--tlkv-muted)]">
            {invoice.exchangeGroupId
              ? "Hủy đồng thời phiếu mua + đơn hàng cùng nhóm đổi. Không hủy một phía."
              : "Hủy là giao dịch bù trừ: hoàn kho (nếu đã xuất), ghi chi hoàn tiền trên sổ quỹ kèm lý do, và ghi nhật ký hệ thống. Không chỉnh sửa nội dung hóa đơn đã phát hành."}
          </p>
          <label className="mt-3 block text-[12px] font-semibold text-[var(--tlkv-muted)]">
            Lý do hủy
            <textarea
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              rows={3}
              className="mt-1 w-full rounded-lg border border-[var(--tlkv-line)] px-3 py-2 text-[13px] outline-none focus:border-[var(--tlkv-red)]"
              placeholder="VD: Nhập nhầm sản phẩm / khách hủy giao dịch..."
            />
          </label>
        </Modal>
      ) : null}

      {alert ? (
        <ResultAlert alert={alert} onClose={() => setAlert(null)}>
          <button
            type="button"
            onClick={() => setAlert(null)}
            className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white"
          >
            Đã hiểu
          </button>
        </ResultAlert>
      ) : null}
    </div>
  );
}
