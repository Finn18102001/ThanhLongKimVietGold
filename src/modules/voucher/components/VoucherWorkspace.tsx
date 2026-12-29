"use client";

import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { formatDong } from "@/shared/lib/money";
import { toggleVoucherActive } from "../actions";
import {
  VOUCHER_APPLY_GROUPS,
  VOUCHER_APPLY_GROUP_LABELS,
  VOUCHER_DISCOUNT_SCOPES,
  VOUCHER_DISCOUNT_SCOPE_LABELS,
  VOUCHER_DISCOUNT_TYPE_LABELS,
  VOUCHER_STATUS_LABELS,
  VOUCHER_USAGE_SCOPE_LABELS,
  VOUCHER_USAGE_SCOPES,
  formatVoucherAmountRange, // Cursor - p18-voucher-amount-range - 23/12/2026
  isSpreadVoucher, // Cursor - p18-voucher-type2-type4 - 24/12/2026
  resolveVoucherDisplayStatus,
  type VoucherApplyGroup,
  type VoucherDiscountScope,
  type VoucherDisplayStatus,
  type VoucherRecord,
  type VoucherUsageScope,
} from "../types";
import { VoucherFormModal } from "./VoucherFormModal";

const STATUS_BADGE: Record<VoucherDisplayStatus, string> = {
  ACTIVE: "bg-emerald-50 text-emerald-700",
  INACTIVE: "bg-slate-100 text-slate-600",
  SCHEDULED: "bg-amber-50 text-amber-700",
  EXPIRED: "bg-red-50 text-[var(--tlkv-red)]",
};

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString("vi-VN", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function VoucherWorkspace({
  initialVouchers,
  canMutate = true,
}: {
  initialVouchers: VoucherRecord[];
  canMutate?: boolean;
}) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [search, setSearch] = useState("");
  const [groupFilter, setGroupFilter] = useState<"" | VoucherApplyGroup>("");
  const [scopeFilter, setScopeFilter] = useState<"" | VoucherDiscountScope>("");
  const [usageFilter, setUsageFilter] = useState<"" | VoucherUsageScope>("");
  const [statusFilter, setStatusFilter] = useState<"" | VoucherDisplayStatus>("");
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<VoucherRecord | null>(null);
  const [feedback, setFeedback] = useState<{ tone: "ok" | "err"; text: string } | null>(null);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = new Date();
    return initialVouchers.filter((v) => {
      if (q && !v.code.toLowerCase().includes(q) && !v.name.toLowerCase().includes(q)) {
        return false;
      }
      if (groupFilter && v.applyGroup !== groupFilter) return false;
      if (scopeFilter && v.discountScope !== scopeFilter) return false;
      if (usageFilter && v.usageScope !== usageFilter) return false;
      const st = resolveVoucherDisplayStatus(v, now);
      if (statusFilter && st !== statusFilter) return false;
      return true;
    });
  }, [initialVouchers, search, groupFilter, scopeFilter, usageFilter, statusFilter]);

  function handleToggle(v: VoucherRecord) {
    setFeedback(null);
    startTransition(async () => {
      const res = await toggleVoucherActive(v.id, !v.isActive);
      if (!res.ok) {
        setFeedback({ tone: "err", text: res.message });
        return;
      }
      setFeedback({
        tone: "ok",
        text: `${v.code}: đã ${res.data.isActive ? "kích hoạt" : "ngừng hoạt động"}.`,
      });
      router.refresh();
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[20px] font-bold">Quản lý mã giảm giá</h1>
        {canMutate ? (
        <button
          type="button"
          onClick={() => {
            setEditing(null);
            setModalOpen(true);
          }}
          className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white"
        >
          + Tạo voucher
        </button>
        ) : null}
      </div>

      {feedback ? (
        <div
          className={`rounded-lg px-3 py-2 text-[13px] ${
            feedback.tone === "ok"
              ? "bg-emerald-50 text-emerald-800"
              : "bg-red-50 text-[var(--tlkv-red)]"
          }`}
        >
          {feedback.text}
        </div>
      ) : null}

      <div className="rounded-[14px] bg-white p-4 shadow-[var(--tlkv-shadow)]">
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-6">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Tìm theo mã hoặc tên chương trình..."
            className="h-9 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] outline-none focus:border-[var(--tlkv-red)] lg:col-span-2"
          />
          <select
            value={groupFilter}
            onChange={(e) => setGroupFilter(e.target.value as "" | VoucherApplyGroup)}
            className="h-9 rounded-lg border border-[var(--tlkv-line)] bg-white px-2.5 text-[13px]"
          >
            <option value="">Tất cả nhóm</option>
            {VOUCHER_APPLY_GROUPS.map((g) => (
              <option key={g} value={g}>
                {VOUCHER_APPLY_GROUP_LABELS[g]}
              </option>
            ))}
          </select>
          <select
            value={scopeFilter}
            onChange={(e) => setScopeFilter(e.target.value as "" | VoucherDiscountScope)}
            className="h-9 rounded-lg border border-[var(--tlkv-line)] bg-white px-2.5 text-[13px]"
          >
            <option value="">Tất cả hình thức</option>
            {VOUCHER_DISCOUNT_SCOPES.map((s) => (
              <option key={s} value={s}>
                {VOUCHER_DISCOUNT_SCOPE_LABELS[s]}
              </option>
            ))}
          </select>
          <select
            value={usageFilter}
            onChange={(e) => setUsageFilter(e.target.value as "" | VoucherUsageScope)}
            className="h-9 rounded-lg border border-[var(--tlkv-line)] bg-white px-2.5 text-[13px]"
          >
            <option value="">Tất cả phạm vi</option>
            {VOUCHER_USAGE_SCOPES.map((scope) => (
              <option key={scope} value={scope}>
                {VOUCHER_USAGE_SCOPE_LABELS[scope]}
              </option>
            ))}
          </select>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value as "" | VoucherDisplayStatus)}
            className="h-9 rounded-lg border border-[var(--tlkv-line)] bg-white px-2.5 text-[13px]"
          >
            <option value="">Tất cả trạng thái</option>
            {(Object.keys(VOUCHER_STATUS_LABELS) as VoucherDisplayStatus[]).map((st) => (
              <option key={st} value={st}>
                {VOUCHER_STATUS_LABELS[st]}
              </option>
            ))}
          </select>
        </div>

        <div className="mt-4 overflow-x-auto">
          <table className="w-full text-left text-[13px]">
            <thead>
              <tr className="border-b border-[var(--tlkv-line)] text-[12px] text-[var(--tlkv-muted)]">
                <th className="py-2 pr-3 font-medium">Mã voucher</th>
                <th className="py-2 pr-3 font-medium">Tên chương trình</th>
                <th className="py-2 pr-3 font-medium">Phạm vi</th>
                <th className="py-2 pr-3 font-medium">Nhóm áp dụng</th>
                <th className="py-2 pr-3 font-medium">Hình thức giảm</th>
                <th className="py-2 pr-3 font-medium">Phương thức</th>
                <th className="py-2 pr-3 text-right font-medium">Mức giảm</th>
                <th className="py-2 pr-3 font-medium">Khoảng tiền</th>
                <th className="py-2 pr-3 font-medium">Hiệu lực</th>
                <th className="py-2 pr-3 font-medium">Trạng thái</th>
                <th className="py-2 text-right font-medium">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {filtered.length === 0 ? (
                <tr>
                  <td colSpan={11} className="py-8 text-center text-[var(--tlkv-muted)]">
                    Chưa có voucher nào khớp bộ lọc.
                  </td>
                </tr>
              ) : (
                filtered.map((v) => {
                  const status = resolveVoucherDisplayStatus(v);
                  return (
                    <tr
                      key={v.id}
                      className="border-b border-[var(--tlkv-line)]/60 hover:bg-[var(--tlkv-bg)]/50"
                    >
                      <td className="py-2.5 pr-3 font-mono font-semibold">{v.code}</td>
                      <td className="py-2.5 pr-3">
                        <div className="font-medium">{v.name}</div>
                        {v.description ? (
                          <div className="text-[11px] text-[var(--tlkv-muted)]">
                            {v.description}
                          </div>
                        ) : null}
                      </td>
                      <td className="py-2.5 pr-3">
                        {VOUCHER_USAGE_SCOPE_LABELS[v.usageScope]}
                        {v.usageScope === "BUY" && v.invoiceWindowMonths != null ? (
                          <div className="text-[11px] text-[var(--tlkv-muted)]">
                            HĐ {v.invoiceWindowMonths} tháng
                          </div>
                        ) : null}
                      </td>
                      <td className="py-2.5 pr-3">
                        {VOUCHER_APPLY_GROUP_LABELS[v.applyGroup]}
                      </td>
                      <td className="py-2.5 pr-3">
                        {VOUCHER_DISCOUNT_SCOPE_LABELS[v.discountScope]}
                        {/* START - Cursor - p18-voucher-type2-type4 - 24/12/2026 */}
                        {isSpreadVoucher(v) ? (
                          <div className="text-[11px] text-[var(--tlkv-muted)]">% chênh lệch bán - mua</div>
                        ) : null}
                        {/* END - Cursor - p18-voucher-type2-type4 - 24/12/2026 */}
                      </td>
                      <td className="py-2.5 pr-3">
                        {VOUCHER_DISCOUNT_TYPE_LABELS[v.discountType]}
                      </td>
                      <td className="py-2.5 pr-3 text-right font-semibold tabular-nums">
                        {v.discountType === "PERCENT" ? (
                          <div>
                            <div>{v.discountValue}%</div>
                            {v.maxDiscountAmountDong != null ? (
                              <div className="text-[11px] font-normal text-[var(--tlkv-muted)]">
                                Tối đa {formatDong(v.maxDiscountAmountDong)}
                              </div>
                            ) : null}
                          </div>
                        ) : (
                          formatDong(v.discountValue)
                        )}
                      </td>
                      {/* START - Cursor - p18-voucher-amount-range - 23/12/2026 */}
                      <td className="py-2.5 pr-3 text-[12px] tabular-nums text-[var(--tlkv-muted)]">
                        {formatVoucherAmountRange(v, formatDong) ?? "Không giới hạn"}
                      </td>
                      {/* END - Cursor - p18-voucher-amount-range - 23/12/2026 */}
                      <td className="py-2.5 pr-3 text-[12px] text-[var(--tlkv-muted)]">
                        <div>{formatDateTime(v.startsAt)}</div>
                        <div>→ {formatDateTime(v.endsAt)}</div>
                      </td>
                      <td className="py-2.5 pr-3">
                        <span
                          className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-medium ${STATUS_BADGE[status]}`}
                        >
                          {VOUCHER_STATUS_LABELS[status]}
                        </span>
                      </td>
                      <td className="py-2.5 text-right">
                        {canMutate ? (
                        <div className="flex justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => {
                              setEditing(v);
                              setModalOpen(true);
                            }}
                            className="rounded-md border border-[var(--tlkv-line)] px-2.5 py-1 text-[12px] hover:bg-[var(--tlkv-bg)]"
                          >
                            Sửa
                          </button>
                          <button
                            type="button"
                            disabled={pending}
                            onClick={() => handleToggle(v)}
                            className="rounded-md border border-[var(--tlkv-line)] px-2.5 py-1 text-[12px] hover:bg-[var(--tlkv-bg)] disabled:opacity-50"
                          >
                            {v.isActive ? "Ngừng" : "Kích hoạt"}
                          </button>
                        </div>
                        ) : (
                          <span className="text-[12px] text-[var(--tlkv-muted)]">Chỉ xem</span>
                        )}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen ? (
        <VoucherFormModal
          editing={editing}
          onClose={() => setModalOpen(false)}
          onSaved={() => {
            setModalOpen(false);
            setFeedback({
              tone: "ok",
              text: editing ? "Đã cập nhật voucher." : "Đã tạo voucher mới.",
            });
            router.refresh();
          }}
        />
      ) : null}
    </div>
  );
}
