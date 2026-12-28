"use client";

// START - ECO0692_ANHNT - P26 - 28/12/2026
import { useEffect, useMemo, useState, useTransition } from "react";
import { Plus, Trash } from "@phosphor-icons/react";
import { loadGoldDiscrepancySkuOptions, resolveGoldFundDiscrepancy } from "./actions";
import { formatSignedQty, formatWhen, GROUP_LABEL } from "./format";
import type {
  GoldDiscrepancy,
  GoldDiscrepancyBasis,
  GoldDiscrepancyResolution,
  GoldDiscrepancySkuOption,
  GoldFundGroup,
} from "./types";

export const GOLD_RESOLUTION_LABEL: Record<GoldDiscrepancyResolution, string> = {
  COUNTED_OK: "Đã đếm đủ vàng",
  MISSING_IN_OUT: "Do xuất nhập chưa đủ",
  OTHER: "Lý do khác",
};

export const GOLD_BASIS_LABEL: Record<GoldDiscrepancyBasis, string> = {
  SYSTEM: "Số tồn hệ thống đúng",
  COUNTED: "Số nhân viên đếm đúng",
};

export const GOLD_PHASE_LABEL = { OPENING: "Mở ca", CLOSING: "Đóng ca" } as const;

const GROUPS: GoldFundGroup[] = ["JEWELRY", "INVESTMENT", "OTHER"];

type Line = GoldDiscrepancySkuOption & { qty: string };

function parseQty(raw: string): number | null {
  if (!/^-?\d+$/.test(raw.trim())) return null;
  const n = Number(raw.trim());
  return Number.isSafeInteger(n) && n !== 0 ? n : null;
}

export function GoldDiscrepancyResolveModal({
  item,
  onClose,
  onDone,
}: {
  item: GoldDiscrepancy;
  onClose: () => void;
  onDone: (code: string) => void;
}) {
  const [type, setType] = useState<GoldDiscrepancyResolution | null>(null);
  const [basis, setBasis] = useState<GoldDiscrepancyBasis | null>(null);
  const [reason, setReason] = useState("");
  const [lines, setLines] = useState<Line[]>([]);
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState<GoldDiscrepancySkuOption[]>([]);
  const [optionsError, setOptionsError] = useState<string | null>(null);
  const [searching, setSearching] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    let cancelled = false;
    const timer = setTimeout(async () => {
      setSearching(true);
      const res = await loadGoldDiscrepancySkuOptions({ id: item.id, query });
      if (cancelled) return;
      setSearching(false);
      if (!res.ok) {
        setOptionsError(res.message);
        return;
      }
      setOptionsError(null);
      setOptions(res.data);
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [item.id, query]);

  const diff: Record<GoldFundGroup, number> = {
    JEWELRY: item.diffJewelry,
    INVESTMENT: item.diffInvestment,
    OTHER: item.diffOther,
  };

  const sums = useMemo(() => {
    const out: Record<GoldFundGroup, number> = { JEWELRY: 0, INVESTMENT: 0, OTHER: 0 };
    for (const l of lines) out[l.group] += parseQty(l.qty) ?? 0;
    return out;
  }, [lines]);

  const lineIds = new Set(lines.map((l) => l.skuId));
  const visibleOptions = options.filter((o) => !lineIds.has(o.skuId)).slice(0, 30);
  const linesValid = lines.length > 0 && lines.every((l) => parseQty(l.qty) != null);
  const sumsMatch = GROUPS.every((g) => sums[g] === diff[g]);
  const canSubmit =
    linesValid &&
    sumsMatch &&
    type != null &&
    (type !== "COUNTED_OK" || basis != null) &&
    reason.trim().length > 0;

  const basisTotals: Record<GoldDiscrepancyBasis, [number, number, number]> = {
    SYSTEM: [item.systemJewelry, item.systemInvestment, item.systemOther],
    COUNTED: [item.countedJewelry, item.countedInvestment, item.countedOther],
  };

  function addLine(o: GoldDiscrepancySkuOption) {
    setLines((prev) => [...prev, { ...o, qty: "" }]);
  }

  function setQty(skuId: string, qty: string) {
    const clean = qty.replace(/[^\d-]/g, "").replace(/(?!^)-/g, "");
    setLines((prev) => prev.map((l) => (l.skuId === skuId ? { ...l, qty: clean } : l)));
  }

  function submit() {
    if (!canSubmit || type == null) return;
    setError(null);
    start(async () => {
      const res = await resolveGoldFundDiscrepancy({
        id: item.id,
        resolutionType: type,
        basis: type === "COUNTED_OK" ? basis : null,
        reason,
        lines: lines.map((l) => ({ skuId: l.skuId, quantity: parseQty(l.qty) ?? 0 })),
      });
      if (!res.ok) {
        setError(res.message);
        return;
      }
      onDone(item.code);
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[rgb(17_24_39/0.45)] p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="gold-resolve-title"
        className="flex max-h-[92dvh] w-full max-w-[860px] flex-col overflow-hidden rounded-[12px] bg-white shadow-[0_24px_60px_rgb(31_41_55/0.18)]"
      >
        <div className="flex items-start justify-between gap-4 border-b border-[var(--tlkv-line)] px-5 py-4">
          <div className="min-w-0">
            <h3 id="gold-resolve-title" className="text-[15px] font-semibold">
              Giải quyết {item.code}
            </h3>
            <p className="mt-0.5 text-[12.5px] text-[var(--tlkv-muted)]">
              {item.ownerName || item.ownerEmail} · {GOLD_PHASE_LABEL[item.phase]} · {formatWhen(item.createdAt)}
            </p>
          </div>
        </div>

        <div className="space-y-5 overflow-y-auto px-5 py-4">
          <div className="grid grid-cols-3 gap-3">
            {GROUPS.map((g) => {
              const ok = sums[g] === diff[g];
              return (
                <div key={g} className="rounded-lg border border-[var(--tlkv-line)] px-3 py-2.5">
                  <p className="text-[12px] text-[var(--tlkv-muted)]">{GROUP_LABEL[g]}</p>
                  <p className="mt-0.5 text-[15px] font-semibold tabular-nums">Lệch {formatSignedQty(diff[g])}</p>
                  <p
                    className={`text-[12.5px] tabular-nums ${ok ? "text-[var(--tlkv-green)]" : "text-[var(--tlkv-red)]"}`}
                  >
                    Chi tiết {formatSignedQty(sums[g])} {ok ? "· Khớp" : `· Còn ${formatSignedQty(diff[g] - sums[g])}`}
                  </p>
                </div>
              );
            })}
          </div>

          <div className="grid gap-2">
            <p className="text-[13px] font-medium">Chi tiết lệch theo sản phẩm</p>
            {lines.length > 0 ? (
              <div className="overflow-x-auto rounded-lg border border-[var(--tlkv-line)]">
                <table className="w-full min-w-[640px] text-left text-[13px]">
                  <thead className="text-[12px] text-[var(--tlkv-muted)]">
                    <tr className="border-b border-[var(--tlkv-line)]">
                      <th className="px-3 py-2 font-medium">SKU</th>
                      <th className="px-3 py-2 font-medium">Tên</th>
                      <th className="px-3 py-2 font-medium">Nhóm</th>
                      <th className="px-3 py-2 text-right font-medium">Quỹ / Kho</th>
                      <th className="px-3 py-2 text-right font-medium">SL lệch</th>
                      <th className="w-10 px-2 py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {lines.map((l) => {
                      const invalid = l.qty !== "" && parseQty(l.qty) == null;
                      return (
                        <tr key={l.skuId} className="border-b border-[var(--tlkv-line)] last:border-0">
                          <td className="px-3 py-1.5 font-medium">{l.skuCode}</td>
                          <td className="max-w-[220px] truncate px-3 py-1.5">{l.skuName}</td>
                          <td className="px-3 py-1.5">{GROUP_LABEL[l.group]}</td>
                          <td className="px-3 py-1.5 text-right tabular-nums">
                            {l.fundQty} / {l.storeQty}
                          </td>
                          <td className="px-3 py-1.5 text-right">
                            <input
                              aria-label={`Số lượng lệch ${l.skuCode}`}
                              inputMode="numeric"
                              value={l.qty}
                              onChange={(e) => setQty(l.skuId, e.target.value)}
                              placeholder="+/-"
                              className={`h-9 w-24 rounded-lg border px-2 text-right text-[13px] font-semibold tabular-nums outline-none focus:border-[var(--tlkv-red)] ${
                                invalid ? "border-[var(--tlkv-red)]" : "border-[var(--tlkv-line)]"
                              }`}
                            />
                          </td>
                          <td className="px-2 py-1.5">
                            <button
                              type="button"
                              aria-label={`Bỏ ${l.skuCode}`}
                              onClick={() => setLines((prev) => prev.filter((x) => x.skuId !== l.skuId))}
                              className="flex h-8 w-8 items-center justify-center rounded-md text-[var(--tlkv-muted)] hover:bg-[var(--tlkv-bg)] hover:text-[var(--tlkv-red)]"
                            >
                              <Trash size={16} />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            ) : null}
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Tìm SKU hoặc tên sản phẩm"
              className="h-10 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] outline-none focus:border-[var(--tlkv-red)]"
            />
            <ul className="max-h-[200px] space-y-0.5 overflow-y-auto rounded-lg border border-[var(--tlkv-line)] p-1.5">
              {optionsError ? (
                <li className="px-2.5 py-3 text-[13px] text-[var(--tlkv-red)]">{optionsError}</li>
              ) : visibleOptions.length === 0 ? (
                <li className="px-2.5 py-3 text-center text-[13px] text-[var(--tlkv-muted)]">
                  {searching ? "Đang tải..." : "Không có sản phẩm phù hợp"}
                </li>
              ) : (
                visibleOptions.map((o) => (
                  <li key={o.skuId}>
                    <button
                      type="button"
                      onClick={() => addLine(o)}
                      className="flex w-full items-center gap-3 rounded-md px-2.5 py-1.5 text-left text-[13px] hover:bg-[var(--tlkv-bg)]"
                    >
                      <Plus size={14} className="shrink-0 text-[var(--tlkv-muted)]" />
                      <span className="w-[140px] shrink-0 truncate font-medium">{o.skuCode}</span>
                      <span className="min-w-0 flex-1 truncate">{o.skuName}</span>
                      <span className="shrink-0 text-[12px] text-[var(--tlkv-muted)]">{GROUP_LABEL[o.group]}</span>
                      <span className="w-[90px] shrink-0 text-right text-[12px] text-[var(--tlkv-muted)] tabular-nums">
                        {o.fundQty} / {o.storeQty}
                      </span>
                    </button>
                  </li>
                ))
              )}
            </ul>
          </div>

          <fieldset className="grid gap-2">
            <legend className="mb-1 text-[13px] font-medium">Cách giải quyết</legend>
            {(Object.keys(GOLD_RESOLUTION_LABEL) as GoldDiscrepancyResolution[]).map((k) => (
              <label
                key={k}
                className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-[13px] ${
                  type === k ? "border-[var(--tlkv-red)] bg-[var(--tlkv-red-soft)]" : "border-[var(--tlkv-line)]"
                }`}
              >
                <input
                  type="radio"
                  name="gold-resolution"
                  checked={type === k}
                  onChange={() => setType(k)}
                  className="accent-[var(--tlkv-red)]"
                />
                <span className="font-medium">{GOLD_RESOLUTION_LABEL[k]}</span>
              </label>
            ))}
          </fieldset>

          {type === "COUNTED_OK" ? (
            <fieldset className="grid gap-2 pl-6">
              <legend className="mb-1 text-[13px] font-medium">Số đúng</legend>
              {(Object.keys(GOLD_BASIS_LABEL) as GoldDiscrepancyBasis[]).map((b) => (
                <label
                  key={b}
                  className={`flex cursor-pointer items-center gap-2.5 rounded-lg border px-3 py-2.5 text-[13px] ${
                    basis === b ? "border-[var(--tlkv-red)] bg-[var(--tlkv-red-soft)]" : "border-[var(--tlkv-line)]"
                  }`}
                >
                  <input
                    type="radio"
                    name="gold-resolution-basis"
                    checked={basis === b}
                    onChange={() => setBasis(b)}
                    className="accent-[var(--tlkv-red)]"
                  />
                  <span className="font-medium">{GOLD_BASIS_LABEL[b]}</span>
                  <span className="ml-auto text-right text-[12px] text-[var(--tlkv-muted)] tabular-nums">
                    TS {basisTotals[b][0]} · TT {basisTotals[b][1]} · Khác {basisTotals[b][2]}
                  </span>
                </label>
              ))}
            </fieldset>
          ) : null}

          <div className="grid gap-2">
            <label htmlFor="gold-resolve-reason" className="text-[13px] font-medium">
              Lý do
            </label>
            <textarea
              id="gold-resolve-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={3}
              className="rounded-lg border border-[var(--tlkv-line)] px-3 py-2 text-[13px] outline-none focus:border-[var(--tlkv-red)]"
            />
          </div>

          {error ? (
            <p role="alert" className="rounded-lg bg-[var(--tlkv-red-soft)] px-3 py-2 text-[13px] text-[var(--tlkv-red)]">
              {error}
            </p>
          ) : null}
        </div>

        <div className="flex justify-end gap-2 border-t border-[var(--tlkv-line)] px-5 py-3.5">
          <button
            type="button"
            onClick={onClose}
            className="h-10 rounded-lg border border-[var(--tlkv-line)] px-4 text-[13px] font-medium hover:bg-[var(--tlkv-bg)]"
          >
            Hủy
          </button>
          <button
            type="button"
            disabled={!canSubmit || pending}
            onClick={submit}
            className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white hover:bg-[var(--tlkv-red-hover)] active:scale-[0.98] disabled:opacity-40"
          >
            {pending ? "Đang lưu..." : "Xác nhận giải quyết"}
          </button>
        </div>
      </div>
    </div>
  );
}
// END - ECO0692_ANHNT - P26 - 28/12/2026
