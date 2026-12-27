"use client";

// START - ECO0692_ANHNT - P22 - 25/12/2026
import { useRouter } from "next/navigation";
import { useState } from "react";
import { PencilSimple, Plus } from "@phosphor-icons/react";
import { formatActionError } from "@/shared/lib/action-result";
import { ResultAlert, type ResultAlertModel } from "@/shared/ui/ResultAlert";
import { closeBranch } from "./actions";
import { BranchFormModal } from "./components/BranchFormModal";
import type { BranchList, BranchRow } from "./types";

function statusBadge(row: BranchRow, ready: boolean) {
  if (!row.isActive) {
    return { label: "Ngừng hoạt động", className: "bg-stone-100 text-stone-500" };
  }
  if (!row.isMain && !ready) {
    return { label: "Chưa mở vận hành", className: "bg-[var(--tlkv-amber-soft)] text-[var(--tlkv-amber)]" };
  }
  return { label: "Hoạt động", className: "bg-emerald-50 text-emerald-700" };
}

export function BranchDirectory({ data, canMutate }: { data: BranchList; canMutate: boolean }) {
  const router = useRouter();
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<BranchRow | null>(null);
  const [closing, setClosing] = useState<BranchRow | null>(null);
  const [alert, setAlert] = useState<ResultAlertModel | null>(null);

  function onSaved() {
    setCreating(false);
    setEditing(null);
    router.refresh();
  }

  return (
    <div className="space-y-4">
      {alert ? <ResultAlert alert={alert} onClose={() => setAlert(null)} /> : null}
      <section className="flex flex-wrap items-center justify-between gap-3 rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)]">
        <h1 className="text-[18px] font-semibold">Quản lý cơ sở</h1>
        {canMutate ? (
          <button
            type="button"
            onClick={() => setCreating(true)}
            disabled={!data.ready}
            title={data.ready ? undefined : "Chưa mở tạo cơ sở mới"}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[var(--tlkv-red)] px-3 text-[13px] font-semibold text-white active:scale-[0.98] disabled:opacity-40"
          >
            <Plus size={14} weight="bold" />
            Thêm cơ sở
          </button>
        ) : null}
      </section>

      <section className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)]">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[900px] text-left text-[13px]">
            <thead className="text-[12px] text-[var(--tlkv-muted)]">
              <tr className="border-b border-[var(--tlkv-line)]">
                <th className="py-2 pr-3 font-medium">Cơ sở</th>
                <th className="py-2 pr-3 font-medium">Tiền tố chứng từ</th>
                <th className="py-2 pr-3 font-medium">Địa chỉ</th>
                <th className="py-2 pr-3 font-medium">Hotline</th>
                <th className="py-2 pr-3 text-right font-medium">Nhân viên</th>
                <th className="py-2 pr-3 text-right font-medium">Quản lý cơ sở</th>
                <th className="py-2 pr-3 font-medium">Trạng thái</th>
                {canMutate ? <th className="py-2 font-medium">Thao tác</th> : null}
              </tr>
            </thead>
            <tbody>
              {data.items.length === 0 ? (
                <tr>
                  <td colSpan={canMutate ? 8 : 7} className="py-10 text-center text-[var(--tlkv-muted)]">
                    Chưa có cơ sở.
                  </td>
                </tr>
              ) : (
                data.items.map((row) => {
                  const badge = statusBadge(row, data.ready);
                  return (
                    <tr key={row.id} className="border-b border-[var(--tlkv-line)] last:border-b-0">
                      <td className="py-3 pr-3">
                        <span className="block font-medium">{row.name}</span>
                        <span className="text-[12px] text-[var(--tlkv-muted)]">{row.code}</span>
                      </td>
                      <td className="py-3 pr-3 font-mono text-[12px]">{row.docPrefix ?? "—"}</td>
                      <td className="py-3 pr-3">{row.address || "—"}</td>
                      <td className="py-3 pr-3 tabular-nums">{row.hotline || "—"}</td>
                      <td className="py-3 pr-3 text-right tabular-nums">
                        {row.activeStaffCount}/{row.staffCount}
                      </td>
                      <td className="py-3 pr-3 text-right tabular-nums">{row.managerCount}</td>
                      <td className="py-3 pr-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ${badge.className}`}
                        >
                          {badge.label}
                        </span>
                      </td>
                      {canMutate ? (
                        <td className="py-3">
                          <div className="flex flex-wrap gap-1">
                          <button
                            type="button"
                            onClick={() => setEditing(row)}
                            className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--tlkv-line)] px-2 text-[12px] hover:bg-[var(--tlkv-bg)]"
                          >
                            <PencilSimple size={14} />
                            Sửa
                          </button>
                          {!row.isMain && row.isActive ? (
                            <button
                              type="button"
                              onClick={() => setClosing(row)}
                              className="inline-flex h-8 items-center rounded-md border border-[var(--tlkv-line)] px-2 text-[12px] hover:bg-[var(--tlkv-bg)]"
                            >
                              Ngừng
                            </button>
                          ) : null}
                          </div>
                        </td>
                      ) : null}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </section>

      {creating ? <BranchFormModal onClose={() => setCreating(false)} onSaved={onSaved} /> : null}
      {editing ? (
        <BranchFormModal initial={editing} onClose={() => setEditing(null)} onSaved={onSaved} />
      ) : null}
      {closing ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/35 p-4">
          <div className="w-full max-w-md rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)]">
            <h2 className="text-[16px] font-semibold">Ngừng {closing.name}</h2>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="h-9 rounded-lg border px-3 text-[13px]" onClick={() => setClosing(null)}>
                Hủy
              </button>
              <button
                type="button"
                className="h-9 rounded-lg bg-[var(--tlkv-red)] px-3 text-[13px] font-semibold text-white"
                onClick={() => {
                  const id = closing.id;
                  const name = closing.name;
                  setClosing(null);
                  void closeBranch(id).then((result) => {
                    if (!result.ok) {
                      setAlert({
                        tone: "error",
                        title: "Không ngừng được cơ sở",
                        reason: formatActionError(result.message, "Không ngừng được cơ sở"),
                      });
                      return;
                    }
                    setAlert({ tone: "success", title: "Đã ngừng cơ sở", reason: name });
                    router.refresh();
                  });
                }}
              >
                Ngừng cơ sở
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
// END - ECO0692_ANHNT - P22 - 25/12/2026
