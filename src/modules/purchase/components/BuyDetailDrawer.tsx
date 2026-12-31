"use client";

import { useEffect, useRef, useState } from "react";
import { X } from "@phosphor-icons/react";
import { formatDong } from "@/shared/lib/money";
import { formatViDateTime } from "@/shared/lib/datetime";
import { formatActionError, type ActionResult } from "@/shared/lib/action-result";
import { Modal } from "@/shared/ui/Modal";
import { ResultAlert, type ResultAlertModel } from "@/shared/ui/ResultAlert";
import { YcPrintPreviewOverlay } from "@/modules/fund-cash/YcPrintPreviewOverlay";
import type { CashRequestRow } from "@/modules/fund-cash/types";
import {
  cancelBuyAwaitingPayment,
  checkBuyFundRequestStatus,
  completeBuyMelt,
  confirmBuyInvoiceAndComplete,
  confirmBuyMelt,
  getBuy,
  issueBuyFundRequest,
  issueMeltCommitment,
  loadBuyFundRequestForPrint,
  loadBuyFundRequestForPrintByBuy,
  setBuyMeltWeights,
  setBuyStone,
  startBuyMelting,
  uploadBuyFile,
  voidBuy,
  voidExchange,
} from "../actions";
import {
  formatChi,
  formatStoneDetail,
  paymentMethodLabel,
  paymentStatusLabel,
  receiveAccountKindLabel,
} from "../labels";
import {
  buyItemHasStone,
  type BuyAttachmentDocKind,
  type BuyDetail,
  type BuyStoneItemPayload,
  type MeltWeightItemPayload,
  type PaymentMethod,
} from "../types";
import {
  canPrintBuyInvoiceFromFlow,
  canPrintCommitmentFromFlow,
  isBuyInMeltWorkflow,
} from "../workflowLabels";
import { BuyAttachmentsPanel } from "./BuyAttachmentsPanel";
import { BuyLabelPrintButton } from "./BuyLabelPrintButton";
import { BuyWorkflowPanel } from "./BuyWorkflowPanel";
import { Form02Document } from "./Form02Document";
import { MeltCommitmentDocument } from "./MeltCommitmentDocument";
import { PurchaseVoucherDocument } from "./PurchaseVoucherDocument";
import { printPurchaseDocument } from "../print";

type PrintDocKind = "commitment" | "form02" | "invoice";
type DetailTab = "overview" | "docs";

/**
 * Buy detail drawer for invoice directory (and reusable embed).
 * Opens in place — does not navigate away from /invoices.
 */
export function BuyDetailDrawer({
  buy: initial,
  onClose,
  onUpdated,
  canVoidBuy = false,
}: {
  buy: BuyDetail;
  onClose: () => void;
  onUpdated?: (next: BuyDetail) => void;
  /** Same allow-list as invoice void (UI gate; BE enforces). */
  canVoidBuy?: boolean;
}) {
  const [buy, setBuy] = useState({
    ...initial,
    attachments: initial.attachments ?? [],
    charges: initial.charges ?? [],
  });
  const [tab, setTab] = useState<DetailTab>("overview");
  const [pending, setPending] = useState(false);
  const [uploadPending, setUploadPending] = useState(false);
  const [alert, setAlert] = useState<ResultAlertModel | null>(null);
  const [printDoc, setPrintDoc] = useState<PrintDocKind>(
    canPrintBuyInvoiceFromFlow(initial) ? "invoice" : "commitment",
  );
  const [voidOpen, setVoidOpen] = useState(false);
  const [voidReason, setVoidReason] = useState("");
  const [voidError, setVoidError] = useState<string | null>(null);
  const [cancelAwaitingOpen, setCancelAwaitingOpen] = useState(false);
  const [cancelAwaitingReason, setCancelAwaitingReason] = useState("");
  const [cancelAwaitingError, setCancelAwaitingError] = useState<string | null>(null);
  const [employeeFundEnabled, setEmployeeFundEnabled] = useState(false);
  const [fundCanConfirmInvoice, setFundCanConfirmInvoice] = useState(true);
  const [fundRequestCode, setFundRequestCode] = useState<string | null>(null);
  const [fundRequestStatus, setFundRequestStatus] = useState<string | null>(null);
  const [fundStatusMessage, setFundStatusMessage] = useState<string | null>(null);
  const [ycPrintRow, setYcPrintRow] = useState<CashRequestRow | null>(null);
  const workflowKey = useRef<string | null>(null);
  const canShowVoid = canVoidBuy && buy.status === "COMPLETED";
  // Hủy khi chưa QT confirm: chưa In phiếu (null) hoặc YC PENDING. Clear/cancel buy; có YC thì reject YC.
  const canShowCancelAwaiting =
    employeeFundEnabled &&
    buy.status === "PROCESSING" &&
    (buy.workflowStatus === "INVOICE_ISSUED" || buy.workflowStatus === "FORM02_READY") &&
    fundRequestStatus !== "CONFIRMED" &&
    fundRequestStatus !== "REJECTED";

  async function refreshFundStatus() {
    const res = await checkBuyFundRequestStatus(buy.id);
    if (!res.ok) return;
    setEmployeeFundEnabled(res.data.fundFlagOn);
    setFundRequestCode(res.data.requestCode);
    setFundRequestStatus(res.data.requestStatus);
    setFundCanConfirmInvoice(res.data.canConfirmInvoice);
    setFundStatusMessage(
      res.data.canConfirmInvoice
        ? "Quỹ tiền đã xác nhận — có thể xác nhận Phiếu 02."
        : res.data.requestStatus
          ? "Đang chờ Quỹ tiền xác nhận."
          : "Chưa in phiếu YC-CHI.",
    );
  }

  useEffect(() => {
    if (
      buy.workflowStatus === "INVOICE_ISSUED" ||
      buy.workflowStatus === "FORM02_READY"
    ) {
      void refreshFundStatus();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- refresh when step changes
  }, [buy.id, buy.workflowStatus]);

  async function onReprintFundSlip() {
    setPending(true);
    try {
      const printRes = await loadBuyFundRequestForPrintByBuy(buy.id);
      if (!printRes.ok) {
        setAlert({
          tone: "error",
          title: "Không in lại phiếu YC-CHI",
          reason: formatActionError(printRes.message, "Không tải được phiếu yêu cầu chi."),
        });
        return;
      }
      setYcPrintRow(printRes.data);
    } finally {
      setPending(false);
    }
  }

  async function onIssueFundSlip() {
    setPending(true);
    try {
      const res = await issueBuyFundRequest(buy.id);
      if (!res.ok) {
        setAlert({ tone: "error", title: "Không in phiếu YC-CHI", reason: res.message });
        return;
      }
      setEmployeeFundEnabled(true);
      setFundRequestCode(res.data.code);
      setFundRequestStatus(res.data.status);
      setFundCanConfirmInvoice(res.data.status === "CONFIRMED");
      const printRes = await loadBuyFundRequestForPrint(res.data.requestId);
      if (printRes.ok) {
        setYcPrintRow(printRes.data); // xem trước rồi In — không auto print
      }
    } finally {
      setPending(false);
    }
  }

  async function runWorkflow(
    action: () => Promise<ActionResult<BuyDetail>>,
    opts?: { print?: PrintDocKind; successTitle?: string },
  ): Promise<boolean> {
    if (pending) return false;
    if (!workflowKey.current) workflowKey.current = crypto.randomUUID();
    setPending(true);
    try {
      const result = await action();
      if (!result.ok) {
        setAlert({
          tone: "error",
          title: "Không cập nhật được quy trình",
          reason: formatActionError(result.message, "Lỗi không xác định."),
        });
        workflowKey.current = crypto.randomUUID();
        return false;
      }
      const next = result.data;
      setBuy({ ...next, attachments: next.attachments ?? [] });
      onUpdated?.(next);
      workflowKey.current = null;
      if (opts?.print) setPrintDoc(opts.print);
      if (opts?.successTitle) {
        setAlert({ tone: "success", title: opts.successTitle, reason: next.buyNo });
      }
      return true;
    } catch (err) {
      setAlert({
        tone: "error",
        title: "Không cập nhật được quy trình",
        reason: formatActionError(err, "Lỗi không xác định."),
      });
      workflowKey.current = crypto.randomUUID();
      return false;
    } finally {
      setPending(false);
    }
  }

  function printDocument(kind: PrintDocKind) {
    if (kind === "invoice" && !canPrintBuyInvoiceFromFlow(buy)) return;
    if (
      kind === "commitment" &&
      !canPrintCommitmentFromFlow(String(buy.workflowStatus), buy.skipMelt)
    ) {
      return;
    }
    setPrintDoc(kind);
    printPurchaseDocument();
  }

  async function onUploadWorkflowFile(file: File, docKind: BuyAttachmentDocKind) {
    if (uploadPending) return;
    setUploadPending(true);
    try {
      const fd = new FormData();
      fd.set("buyId", buy.id);
      fd.set("docKind", docKind);
      fd.set("file", file);
      const result = await uploadBuyFile(fd);
      if (!result.ok) {
        setAlert({
          tone: "error",
          title: "Không tải được file",
          reason: formatActionError(result.message),
        });
        return;
      }
      setBuy({ ...result.data, attachments: result.data.attachments ?? [] });
      onUpdated?.(result.data);
      setAlert({
        tone: "success",
        title: docKind === "PURITY_TEST" ? "Đã upload phiếu kiểm tra HL" : "Đã đính kèm tài liệu",
        reason: result.data.buyNo,
      });
    } finally {
      setUploadPending(false);
    }
  }

  async function onConfirmVoid() {
    const reason = voidReason.trim();
    if (reason.length < 3) {
      setVoidError("Phải nhập lý do hủy (tối thiểu 3 ký tự).");
      return;
    }
    if (pending) return;
    setPending(true);
    setVoidError(null);
    try {
      if (buy.exchangeGroupId) {
        const result = await voidExchange({
          exchangeGroupId: buy.exchangeGroupId,
          reason,
        });
        if (!result.ok) {
          setVoidError(formatActionError(result.message, "Không hủy được phiếu đổi"));
          return;
        }
        const next = await getBuy(buy.id);
        setBuy({ ...next, attachments: next.attachments ?? [], charges: next.charges ?? [] });
        onUpdated?.(next);
        setVoidOpen(false);
        setVoidReason("");
        setAlert({
          tone: "success",
          title: `Đã hủy đổi ${result.data.exchangeNo || ""}`.trim(),
          reason:
            "Hủy cả phiếu mua + đơn hàng cùng nhóm đổi. Kho/custody và tiền YC NET được đảo theo AS-IS void.",
        });
        return;
      }

      const result = await voidBuy({ buyId: buy.id, reason });
      if (!result.ok) {
        setVoidError(formatActionError(result.message, "Không hủy được phiếu mua"));
        return;
      }
      const next = result.data;
      setBuy({ ...next, attachments: next.attachments ?? [] });
      onUpdated?.(next);
      setVoidOpen(false);
      setVoidReason("");
      setAlert({
        tone: "success",
        title: "Đã hủy phiếu mua",
        reason:
          "Phiếu chuyển sang Đã hủy. Công nợ được đóng. Kho được hoàn nếu hàng mua vẫn còn tồn. Tiền đã chi được hoàn vào quỹ nếu có thanh toán.",
      });
    } catch (err) {
      setVoidError(formatActionError(err, "Hủy phiếu thất bại."));
    } finally {
      setPending(false);
    }
  }

  async function onConfirmCancelAwaiting() {
    const reason = cancelAwaitingReason.trim();
    if (reason.length < 3) {
      setCancelAwaitingError("Phải nhập lý do hủy (tối thiểu 3 ký tự).");
      return;
    }
    if (pending) return;
    setPending(true);
    setCancelAwaitingError(null);
    try {
      const result = await cancelBuyAwaitingPayment({ buyId: buy.id, reason });
      if (!result.ok) {
        const msg = formatActionError(
          result.message,
          "Không hủy được phiếu mua chờ thanh toán",
        );
        setCancelAwaitingOpen(false);
        setCancelAwaitingReason("");
        setAlert({ tone: "error", title: "Không hủy được", reason: msg });
        const refreshed = await getBuy(buy.id);
        setBuy({ ...refreshed, attachments: refreshed.attachments ?? [] });
        onUpdated?.(refreshed);
        await refreshFundStatus();
        return;
      }
      const next = result.data;
      setBuy({ ...next, attachments: next.attachments ?? [] });
      onUpdated?.(next);
      setCancelAwaitingOpen(false);
      setCancelAwaitingReason("");
      setAlert({
        tone: "success",
        title: "Đã hủy phiếu mua",
        reason:
          fundRequestStatus === "PENDING"
            ? `${next.buyNo} · đã hủy yêu cầu thanh toán (YC-CHI).`
            : `${next.buyNo} · chưa phát hành YC - đã hủy phiếu mua.`,
      });
    } catch (err) {
      setCancelAwaitingError(formatActionError(err, "Hủy phiếu thất bại."));
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <div className="fixed inset-0 z-40 flex justify-end bg-black/30 print:hidden">
        <div className="flex h-full w-full max-w-[920px] flex-col bg-[var(--tlkv-bg)] shadow-xl">
          <header className="flex items-start justify-between gap-3 border-b border-[var(--tlkv-line)] bg-white px-4 py-3">
            <div>
              <p className="text-[15px] font-semibold">{buy.buyNo}</p>
              <p className="text-[12px] text-[var(--tlkv-muted)]">
                {buy.customerName} · {paymentStatusLabel(buy.paymentStatus)} ·{" "}
                {formatDong(buy.totalDong)}
              </p>
              <div className="mt-2 flex gap-1">
                <TabBtn active={tab === "overview"} onClick={() => setTab("overview")}>
                  Chi tiết
                </TabBtn>
                <TabBtn active={tab === "docs"} onClick={() => setTab("docs")}>
                  Tài liệu liên quan
                  {(buy.attachments?.length ?? 0) > 0
                    ? ` (${buy.attachments.length})`
                    : ""}
                </TabBtn>
              </div>
            </div>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-[var(--tlkv-muted)] hover:bg-[var(--tlkv-bg)]"
              aria-label="Đóng"
            >
              <X size={18} />
            </button>
          </header>

          <div className="grid flex-1 gap-3 overflow-y-auto p-4 lg:grid-cols-[1fr_300px]">
            <div className="space-y-3 rounded-[12px] border border-[var(--tlkv-line)] bg-white p-3">
              {tab === "docs" ? (
                <BuyAttachmentsPanel
                  buy={buy}
                  onUpdated={(next) => {
                    setBuy({ ...next, attachments: next.attachments ?? [] });
                    onUpdated?.(next);
                  }}
                />
              ) : (
                <>
                  <dl className="grid grid-cols-2 gap-2 text-[12px] sm:grid-cols-3">
                    <Info label="Khách" value={buy.customerName} />
                    <Info label="CCCD" value={buy.customerCitizenId || "—"} />
                    <Info label="SĐT" value={buy.customerPhone || "—"} />
                    <Info label="Hình thức" value={paymentMethodLabel(buy.paymentMethod)} />
                    <Info label="Đã chi" value={formatDong(buy.paidDong)} />
                    <Info label="Còn lại" value={formatDong(buy.remainingDong)} />
                    {/* Cursor - invoice-staff-display - 24/12/2026 */}
                    <Info
                      label="Nhân viên thực hiện"
                      value={
                        buy.actorEmail
                          ? (buy.actorEmail.split("@")[0] ?? buy.actorEmail)
                          : "—"
                      }
                    />
                  </dl>

                  <table className="w-full text-left text-[12px]">
                    <thead>
                      <tr className="border-b border-[var(--tlkv-line)] text-[var(--tlkv-muted)]">
                        <th className="py-1.5 font-medium">SP</th>
                        <th className="py-1.5 font-medium">Trước</th>
                        <th className="py-1.5 font-medium">Sau</th>
                        <th className="py-1.5 text-right font-medium">Tiền</th>
                      </tr>
                    </thead>
                    <tbody>
                      {buy.items.map((item) => (
                        <tr key={item.id} className="border-b border-[var(--tlkv-line)]">
                          <td className="py-2">
                            {item.productName}
                            {buyItemHasStone(item) ? (
                              <span className="block text-[11px] text-[var(--tlkv-muted)]">
                                Đá {formatStoneDetail(item)} · {formatDong(item.stonePriceDong)}
                              </span>
                            ) : null}
                          </td>
                          <td className="py-2">
                            {formatChi(
                              item.weightBeforeChi > 0 ? item.weightBeforeChi : item.weightChi,
                            )}
                          </td>
                          <td className="py-2">
                            {item.weightAfterChi != null ? formatChi(item.weightAfterChi) : "—"}
                          </td>
                          <td className="py-2 text-right font-medium">
                            {formatDong(item.totalPriceDong)}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>

                  {(buy.charges?.length ?? 0) > 0 ? (
                    <ul className="space-y-1 text-[12px]">
                      <li className="font-semibold text-[var(--tlkv-text)]">Khoản thu thêm</li>
                      {buy.charges.map((c) => (
                        <li
                          key={c.id}
                          className="flex justify-between gap-2 border-b border-[var(--tlkv-line)] py-1"
                        >
                          <span>
                            {c.name}
                            {c.reason ? (
                              <span className="text-[var(--tlkv-muted)]"> · {c.reason}</span>
                            ) : null}
                          </span>
                          <span className="font-medium">{formatDong(c.amountDong)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}

                  {buy.payments.length > 0 ? (
                    <ul className="space-y-1 text-[12px]">
                      {buy.payments.map((p) => (
                        <li
                          key={p.id}
                          className="flex justify-between gap-2 border-b border-[var(--tlkv-line)] py-1"
                        >
                          <span>
                            {formatViDateTime(p.paidAt)} · {paymentMethodLabel(p.paymentMethod)}
                            {receiveAccountKindLabel(p.receiveAccountKind)
                              ? ` · ${receiveAccountKindLabel(p.receiveAccountKind)}`
                              : ""}
                          </span>
                          <span className="font-medium">{formatDong(p.amountDong)}</span>
                        </li>
                      ))}
                    </ul>
                  ) : null}

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() => setTab("docs")}
                      className="h-9 rounded-lg border border-[var(--tlkv-line)] px-3 text-[12px] font-medium"
                    >
                      Tài liệu ({buy.attachments?.length ?? 0})
                    </button>
                    <BuyLabelPrintButton buy={buy} />
                    {canShowVoid ? (
                      <button
                        type="button"
                        onClick={() => {
                          setVoidOpen(true);
                          setVoidError(null);
                        }}
                        className="h-9 rounded-lg border border-[var(--tlkv-red)] px-3 text-[12px] font-semibold text-[var(--tlkv-red)]"
                      >
                        {buy.exchangeGroupId ? "Hủy đổi" : "Hủy phiếu mua"}
                      </button>
                    ) : null}
                    {canShowCancelAwaiting ? (
                      <button
                        type="button"
                        disabled={pending}
                        onClick={() => {
                          setCancelAwaitingOpen(true);
                          setCancelAwaitingError(null);
                          setCancelAwaitingReason("");
                        }}
                        className="h-9 rounded-lg border border-[var(--tlkv-red)] px-3 text-[12px] font-semibold text-[var(--tlkv-red)] disabled:opacity-40"
                      >
                        Hủy yêu cầu
                      </button>
                    ) : null}
                    {buy.status === "VOIDED" || buy.status === "CANCELLED" ? (
                      <span className="inline-flex h-9 items-center rounded-lg bg-[var(--tlkv-slate-soft)] px-3 text-[12px] font-semibold text-[var(--tlkv-slate)]">
                        Đã hủy
                      </span>
                    ) : null}
                  </div>

                  {buy.status === "VOIDED" || buy.voidedAt ? (
                    <section className="rounded-[12px] border border-[var(--tlkv-red)]/40 bg-[var(--tlkv-red-soft)]/50 p-3">
                      <p className="text-[12px] font-semibold text-[var(--tlkv-red)]">Lý do hủy</p>
                      <p className="mt-1 text-[13px] text-[var(--tlkv-text)]">
                        {buy.voidReason?.trim() || "Không ghi nhận lý do."}
                      </p>
                      {(buy.voidedBy || buy.voidedAt) && (
                        <p className="mt-2 text-[11px] text-[var(--tlkv-muted)]">
                          {buy.voidedBy ? `Người hủy: ${buy.voidedBy}` : null}
                          {buy.voidedAt ? ` · ${formatViDateTime(buy.voidedAt)}` : null}
                        </p>
                      )}
                    </section>
                  ) : null}
                </>
              )}
            </div>

            {isBuyInMeltWorkflow(buy) ||
            buy.workflowStatus === "COMPLETED" ||
            buy.status === "COMPLETED" ? (
              <BuyWorkflowPanel
                buy={buy}
                pending={pending}
                uploadPending={uploadPending}
                employeeFundEnabled={employeeFundEnabled}
                fundCanConfirmInvoice={fundCanConfirmInvoice}
                fundRequestCode={fundRequestCode}
                fundRequestStatus={fundRequestStatus}
                fundStatusMessage={fundStatusMessage}
                onIssueFundSlip={() => void onIssueFundSlip()}
                onReprintFundSlip={() => void onReprintFundSlip()}
                onCheckFundStatus={() => void refreshFundStatus()}
                onIssueCommitment={() =>
                  void runWorkflow(
                    () =>
                      issueMeltCommitment({
                        buyId: buy.id,
                        idempotencyKey: workflowKey.current || undefined,
                      }),
                    { print: "commitment", successTitle: "Đã tạo phiếu cam kết nấu" },
                  )
                }
                onStartMelt={() =>
                  void runWorkflow(
                    () =>
                      startBuyMelting({
                        buyId: buy.id,
                        idempotencyKey: workflowKey.current || undefined,
                      }),
                    { successTitle: "Đã chuyển sang nấu vàng" },
                  )
                }
                onSetWeights={(items: MeltWeightItemPayload[]) =>
                  void runWorkflow(
                    () =>
                      setBuyMeltWeights({
                        buyId: buy.id,
                        items,
                        idempotencyKey: workflowKey.current || undefined,
                      }),
                    { successTitle: "Đã lưu khối lượng sau nấu" },
                  )
                }
                onSetStone={(items: BuyStoneItemPayload[]) =>
                  runWorkflow(
                    () =>
                      setBuyStone({
                        buyId: buy.id,
                        items,
                        idempotencyKey: workflowKey.current || undefined,
                      }),
                    { successTitle: "Đã lưu thông tin đá" },
                  )
                }
                onUploadFile={(file, docKind) => onUploadWorkflowFile(file, docKind)}
                onConfirmAgree={() =>
                  void runWorkflow(
                    () =>
                      confirmBuyMelt({
                        buyId: buy.id,
                        agree: true,
                        idempotencyKey: workflowKey.current || undefined,
                        paymentMethod: buy.paymentMethod as PaymentMethod,
                        dueDate: buy.dueDate,
                      }),
                    {
                      successTitle: "Đã đồng ý — tạo hóa đơn mua",
                    },
                  )
                }
                onConfirmCancel={() =>
                  void runWorkflow(
                    () =>
                      confirmBuyMelt({
                        buyId: buy.id,
                        agree: false,
                        idempotencyKey: workflowKey.current || undefined,
                      }),
                    { successTitle: "Đã hủy giao dịch theo yêu cầu khách" },
                  )
                }
                onConfirmInvoice={() =>
                  void runWorkflow(
                    () =>
                      confirmBuyInvoiceAndComplete({
                        buyId: buy.id,
                        idempotencyKey: workflowKey.current || undefined,
                      }),
                    {
                      print: "form02",
                      successTitle: "Đã hoàn thành — Phiếu 02 + ghi nhận kho / dòng tiền",
                    },
                  )
                }
                onComplete={() =>
                  void runWorkflow(
                    () =>
                      completeBuyMelt({
                        buyId: buy.id,
                        idempotencyKey: workflowKey.current || undefined,
                      }),
                    {
                      successTitle: "Đã hoàn thành — ghi nhận kho / dòng tiền",
                    },
                  )
                }
                onPrintCommitment={() => printDocument("commitment")}
                onPrintForm02={() => printDocument("form02")}
                onPrintInvoice={() => printDocument("invoice")}
              />
            ) : null}
          </div>
        </div>
      </div>

      {ycPrintRow ? (
        <YcPrintPreviewOverlay request={ycPrintRow} onClose={() => setYcPrintRow(null)} />
      ) : null}

      {voidOpen ? (
        <Modal
          title={buy.exchangeGroupId ? `Hủy đổi · ${buy.buyNo}` : `Hủy phiếu ${buy.buyNo}`}
          onClose={() => setVoidOpen(false)}
        >
          <p className="text-[13px] text-[var(--tlkv-muted)]">
            {buy.exchangeGroupId
              ? "Hủy đồng thời phiếu mua + đơn hàng cùng nhóm đổi (Q8). Không hủy một phía."
              : "Bút toán bù: hoàn tiền đã chi vào quỹ và trừ vàng khỏi kho. Không xóa lịch sử giao dịch."}
          </p>
          <label className="mt-3 block text-[12px] font-medium">
            Lý do hủy
            <textarea
              value={voidReason}
              onChange={(e) => setVoidReason(e.target.value)}
              rows={3}
              className="mt-1 w-full rounded-lg border border-[var(--tlkv-line)] px-3 py-2 text-[13px]"
              placeholder="test flow"
            />
          </label>
          {voidError ? <p className="mt-2 text-[12px] text-[var(--tlkv-red)]">{voidError}</p> : null}
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setVoidOpen(false)}
              className="h-9 rounded-lg border border-[var(--tlkv-line)] px-3 text-[12px]"
              disabled={pending}
            >
              Đóng
            </button>
            <button
              type="button"
              onClick={() => void onConfirmVoid()}
              className="h-9 rounded-lg bg-[var(--tlkv-red)] px-3 text-[12px] font-semibold text-white disabled:opacity-60"
              disabled={pending}
            >
              {pending ? "Đang hủy..." : "Xác nhận hủy"}
            </button>
          </div>
        </Modal>
      ) : null}

      {cancelAwaitingOpen ? (
        <Modal
          title={`Hủy ${buy.buyNo}`}
          onClose={() => {
            if (!pending) {
              setCancelAwaitingOpen(false);
              setCancelAwaitingError(null);
            }
          }}
        >
          <label className="block text-[12px] font-medium">
            Lý do hủy (bắt buộc)
            <textarea
              value={cancelAwaitingReason}
              onChange={(e) => setCancelAwaitingReason(e.target.value)}
              rows={3}
              className="mt-1 w-full rounded-lg border border-[var(--tlkv-line)] px-3 py-2 text-[13px]"
              placeholder="Nhập lý do hủy đơn chờ thanh toán"
            />
          </label>
          {cancelAwaitingError ? (
            <p className="mt-2 text-[12px] text-[var(--tlkv-red)]">{cancelAwaitingError}</p>
          ) : null}
          <div className="mt-4 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setCancelAwaitingOpen(false);
                setCancelAwaitingError(null);
              }}
              className="h-9 rounded-lg border border-[var(--tlkv-line)] px-3 text-[12px]"
              disabled={pending}
            >
              Đóng
            </button>
            <button
              type="button"
              onClick={() => void onConfirmCancelAwaiting()}
              className="h-9 rounded-lg bg-[var(--tlkv-red)] px-3 text-[12px] font-semibold text-white disabled:opacity-60"
              disabled={pending}
            >
              {pending ? "Đang hủy..." : "Xác nhận hủy"}
            </button>
          </div>
        </Modal>
      ) : null}

      {alert ? (
        <ResultAlert
          alert={alert}
          onClose={() => {
            setAlert(null);
            void (async () => {
              try {
                const refreshed = await getBuy(buy.id);
                setBuy({ ...refreshed, attachments: refreshed.attachments ?? [] });
                onUpdated?.(refreshed);
                if (
                  refreshed.workflowStatus === "INVOICE_ISSUED" ||
                  refreshed.workflowStatus === "FORM02_READY"
                ) {
                  await refreshFundStatus();
                }
              } catch {
                /* keep */
              }
            })();
          }}
        />
      ) : null}

      <div className="hidden print:block">
        {printDoc === "commitment" ? (
          <MeltCommitmentDocument buy={buy} />
        ) : printDoc === "form02" ? (
          <Form02Document buy={buy} />
        ) : (
          <PurchaseVoucherDocument buy={buy} />
        )}
      </div>
    </>
  );
}

function TabBtn({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold ${
        active
          ? "bg-[var(--tlkv-red-soft)] text-[var(--tlkv-red)]"
          : "text-[var(--tlkv-muted)] hover:bg-[var(--tlkv-bg)]"
      }`}
    >
      {children}
    </button>
  );
}

function Info({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-[var(--tlkv-line)] px-2.5 py-2">
      <dt className="text-[10px] text-[var(--tlkv-muted)]">{label}</dt>
      <dd className="mt-0.5 font-medium">{value}</dd>
    </div>
  );
}
