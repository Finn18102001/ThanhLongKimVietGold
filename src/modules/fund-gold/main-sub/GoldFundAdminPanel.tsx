"use client";

// START - Cursor - P24 - 26/12/2026
import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { CheckCircle } from "@phosphor-icons/react";
import {
  markGoldFundDiscrepanciesSeen,
  refreshGoldFundDiscrepancies,
  resolveGoldFundDiscrepancy,
} from "./actions";
import { formatSignedQty, formatWhen } from "./format";
import type { GoldDiscrepancy, GoldDiscrepancyPage, GoldDiscrepancyResolution } from "./types";

const LIMIT = 10;
const RESOLUTION_LABEL: Record<GoldDiscrepancyResolution, string> = {
  COUNTED_OK: "Đã đếm đủ vàng",
  MISSING_IN_OUT: "Do xuất nhập chưa đủ",
  OTHER: "Lý do khác",
};

export function GoldFundAdminPanel({
  canResolve,
  initialOpen,
  initialHistory,
  children,
}: {
  canResolve: boolean;
  initialOpen: GoldDiscrepancyPage;
  initialHistory: GoldDiscrepancyPage;
  children: ReactNode;
}) {
  const router = useRouter();
  const [tab, setTab] = useState<"open" | "history" | "ledger">("open");
  const [openPage, setOpenPage] = useState(initialOpen);
  const [historyPage, setHistoryPage] = useState(initialHistory);
  const [selected, setSelected] = useState<GoldDiscrepancy | null>(null);
  const [resolving, setResolving] = useState(false);
  const [resolutionType, setResolutionType] = useState<GoldDiscrepancyResolution>("COUNTED_OK");
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, startLoad] = useTransition();
  const markedRef = useRef(false);

  useEffect(() => {
    if (markedRef.current) return;
    markedRef.current = true;
    void markGoldFundDiscrepanciesSeen().then((res) => {
      if (res.ok) router.refresh();
    });
  }, [router]);

  function load(status: "OPEN" | "RESOLVED", offset = 0) {
    startLoad(async () => {
      const res = await refreshGoldFundDiscrepancies({ status, limit: LIMIT, offset });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      if (status === "OPEN") setOpenPage(res.data);
      else setHistoryPage(res.data);
    });
  }

  function submitResolve() {
    if (!selected) return;
    setError(null);
    startLoad(async () => {
      const res = await resolveGoldFundDiscrepancy({
        id: selected.id,
        resolutionType,
        reason,
      });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      setNotice(`Đã giải quyết ${selected.code}.`);
      setResolving(false);
      setSelected(null);
      setReason("");
      load("OPEN", 0);
      load("RESOLVED", 0);
      router.refresh();
    });
  }

  const page = tab === "history" ? historyPage : openPage;

  return (
    <div className="space-y-4">
      <section className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)]">
        <h1 className="text-[20px] font-semibold tracking-tight">Quỹ vàng</h1>
        <div className="mt-4 flex flex-wrap gap-1">
          {(
            [
              ["open", "Kiểm tra lệch tồn"],
              ["history", "Lịch sử"],
              ["ledger", "Sổ quỹ NV"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={`h-8 rounded-md px-2.5 text-[12px] font-semibold ${
                tab === id ? "bg-[var(--tlkv-red)] text-white" : "text-[var(--tlkv-muted)] hover:bg-[var(--tlkv-bg)]"
              }`}
            >
              {label}
              {id === "open" && openPage.total > 0 ? ` (${openPage.total})` : ""}
            </button>
          ))}
        </div>
      </section>

      {error ? <p className="text-[13px] text-[var(--tlkv-red)]">{error}</p> : null}
      {notice ? <p className="text-[13px] text-[var(--tlkv-green)]">{notice}</p> : null}

      {tab === "ledger" ? children : null}

      {tab !== "ledger" ? (
        <section className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)]">
          <div className="flex items-center justify-between gap-3">
            <h2 className="text-[15px] font-semibold">
              {tab === "open" ? "Phiên đang lệch" : "Lịch sử giải quyết"}
            </h2>
            {tab === "open" && canResolve ? (
              <button
                type="button"
                disabled={!selected}
                onClick={() => setResolving(true)}
                className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white disabled:opacity-40"
              >
                Giải quyết
              </button>
            ) : null}
          </div>
          {loading ? (
            <p className="py-10 text-center text-[13px] text-[var(--tlkv-muted)]">Đang tải...</p>
          ) : page.items.length === 0 ? (
            <div className="flex flex-col items-center gap-2 py-12 text-[var(--tlkv-muted)]">
              <CheckCircle size={30} className="text-[var(--tlkv-green)]" />
              <p className="text-[13px]">{tab === "open" ? "Không còn phiên lệch." : "Chưa có lịch sử."}</p>
            </div>
          ) : (
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[720px] text-left text-[13px]">
                <thead className="text-[12px] text-[var(--tlkv-muted)]">
                  <tr className="border-b border-[var(--tlkv-line)]">
                    <th className="py-2 pr-3 font-medium">Phiếu</th>
                    <th className="py-2 pr-3 font-medium">Người sở hữu</th>
                    <th className="py-2 pr-3 font-medium">Lệch TS</th>
                    <th className="py-2 pr-3 font-medium">Lệch TT</th>
                    <th className="py-2 pr-3 font-medium">Lệch khác</th>
                    <th className="py-2 font-medium">Thời điểm</th>
                  </tr>
                </thead>
                <tbody>
                  {page.items.map((row) => (
                    <tr
                      key={row.id}
                      onClick={() => tab === "open" && canResolve && setSelected(row)}
                      className={`border-b border-[var(--tlkv-line)] ${
                        selected?.id === row.id ? "bg-[var(--tlkv-red-soft)]" : ""
                      } ${tab === "open" && canResolve ? "cursor-pointer" : ""}`}
                    >
                      <td className="py-2 pr-3 font-medium">{row.code}</td>
                      <td className="py-2 pr-3">{row.ownerName || row.ownerEmail}</td>
                      <td className="py-2 pr-3 tabular-nums">{formatSignedQty(row.diffJewelry)}</td>
                      <td className="py-2 pr-3 tabular-nums">{formatSignedQty(row.diffInvestment)}</td>
                      <td className="py-2 pr-3 tabular-nums">{formatSignedQty(row.diffOther)}</td>
                      <td className="py-2">{formatWhen(row.sessionOpenedAt)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </section>
      ) : null}

      {resolving && selected ? (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[rgb(17_24_39/0.45)] p-4">
          <div className="w-full max-w-md rounded-[12px] bg-white p-5 shadow-[0_24px_60px_rgb(31_41_55/0.18)]">
            <h3 className="text-[15px] font-semibold">Giải quyết {selected.code}</h3>
            <div className="mt-4 grid gap-2">
              {(Object.keys(RESOLUTION_LABEL) as GoldDiscrepancyResolution[]).map((key) => (
                <label key={key} className="flex items-center gap-2 text-[13px]">
                  <input
                    type="radio"
                    name="gold-resolution"
                    checked={resolutionType === key}
                    onChange={() => setResolutionType(key)}
                  />
                  {RESOLUTION_LABEL[key]}
                </label>
              ))}
            </div>
            {resolutionType !== "COUNTED_OK" ? (
              <label className="mt-3 grid gap-1 text-[13px] font-medium">
                Lý do
                <textarea
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  className="min-h-[80px] rounded-lg border border-[var(--tlkv-line)] px-3 py-2 text-[13px] font-normal"
                />
              </label>
            ) : null}
            <div className="mt-4 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setResolving(false)}
                className="h-10 rounded-lg border border-[var(--tlkv-line)] px-4 text-[13px] font-medium"
              >
                Hủy
              </button>
              <button
                type="button"
                disabled={loading}
                onClick={submitResolve}
                className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white disabled:opacity-40"
              >
                Hoàn tất
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
// END - Cursor - P24 - 26/12/2026
