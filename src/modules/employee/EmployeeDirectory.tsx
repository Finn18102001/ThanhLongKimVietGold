"use client";

import { useMemo, useState, useTransition } from "react";
import { Key, MagnifyingGlass, Plus, Prohibit, Trash, UserCheck } from "@phosphor-icons/react";
import { formatActionError } from "@/shared/lib/action-result";
import { formatViDateOnly } from "@/shared/lib/datetime";
import { ResultAlert, type ResultAlertModel } from "@/shared/ui/ResultAlert";
import { deleteStaff, searchStaff, setStaffActive } from "./actions";
import { ROLE_LABEL, roleBadgeClass, staffInitials } from "./labels";
import type { StaffListPage, StaffRecord, StaffRole } from "./types";
import { STAFF_ROLES, isCrossBranchRole } from "./types"; // ECO0692_ANHNT - P22 - 25/12/2026
import { EmployeeFormModal } from "./components/EmployeeFormModal";
import type { Branch } from "@/modules/branch/types"; // ECO0692_ANHNT - P22 - 25/12/2026

type RowAction = "toggle" | "delete";

export function EmployeeDirectory({
  initial,
  canMutate = true,
  // START - ECO0692_ANHNT - P22 - 25/12/2026
  branches,
  defaultBranchId,
  branchesReady,
  managerOnly = false,
  // END - ECO0692_ANHNT - P22 - 25/12/2026
}: {
  initial: StaffListPage;
  canMutate?: boolean;
  // START - ECO0692_ANHNT - P22 - 25/12/2026
  branches: Branch[];
  defaultBranchId: string | null;
  branchesReady: boolean;
  managerOnly?: boolean;
  // END - ECO0692_ANHNT - P22 - 25/12/2026
}) {
  const [page, setPage] = useState(initial);
  const [query, setQuery] = useState("");
  const [role, setRole] = useState<"" | StaffRole>("");
  const [activeFilter, setActiveFilter] = useState<"" | "1" | "0">("");
  const [branchFilter, setBranchFilter] = useState(""); // ECO0692_ANHNT - P22 - 25/12/2026
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<StaffRecord | null>(null);
  const [passwordFor, setPasswordFor] = useState<StaffRecord | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [alert, setAlert] = useState<ResultAlertModel | null>(null);
  const [pending, startTransition] = useTransition();
  const [busyKey, setBusyKey] = useState<string | null>(null);

  const activeCount = useMemo(
    () => page.items.filter((row) => row.isActive).length,
    [page.items],
  );

  function refresh(next?: {
    query?: string;
    role?: "" | StaffRole;
    activeFilter?: "" | "1" | "0";
    offset?: number;
    branchId?: string; // ECO0692_ANHNT - P22 - 25/12/2026
  }) {
    const nextQuery = next?.query ?? query;
    const nextRole = next?.role ?? role;
    const nextActive = next?.activeFilter ?? activeFilter;
    const nextBranch = next?.branchId ?? branchFilter; // ECO0692_ANHNT - P22 - 25/12/2026
    startTransition(async () => {
      const result = await searchStaff({
        query: nextQuery,
        role: nextRole || null,
        active: nextActive === "" ? null : nextActive === "1",
        limit: page.limit || 50,
        offset: next?.offset ?? 0,
        branchId: nextBranch || null, // ECO0692_ANHNT - P22 - 25/12/2026
      });
      if (!result.ok) {
        setError(formatActionError(result.message, "Không tải được danh sách nhân viên"));
        return;
      }
      setPage(result.data);
      setError(null);
    });
  }

  async function toggleActive(row: StaffRecord) {
    const key = `${row.id}:toggle`;
    if (busyKey) return;
    setBusyKey(key);
    try {
      const result = await setStaffActive(row.id, !row.isActive);
      if (!result.ok) {
        setAlert({
          tone: "error",
          title: "Không đổi được trạng thái",
          reason: formatActionError(result.message, "Thao tác thất bại"),
        });
        return;
      }
      refresh();
    } catch (err) {
      setAlert({
        tone: "error",
        title: "Không đổi được trạng thái",
        reason: formatActionError(err, "Thao tác thất bại"),
      });
    } finally {
      setBusyKey(null);
    }
  }

  async function removeStaff(row: StaffRecord) {
    if (!window.confirm(`Xóa nhân viên ${row.fullName}? Tài khoản đăng nhập cũng sẽ bị xóa.`)) {
      return;
    }
    const key = `${row.id}:delete`;
    if (busyKey) return;
    setBusyKey(key);
    try {
      const result = await deleteStaff(row.id);
      if (!result.ok) {
        setAlert({
          tone: "error",
          title: "Xóa thất bại",
          reason: formatActionError(result.message, "Không xóa được nhân viên"),
        });
        return;
      }
      refresh();
    } catch (err) {
      setAlert({
        tone: "error",
        title: "Xóa thất bại",
        reason: formatActionError(err, "Không xóa được nhân viên"),
      });
    } finally {
      setBusyKey(null);
    }
  }

  function isBusy(rowId: string, action: RowAction) {
    return busyKey === `${rowId}:${action}`;
  }

  const anyRowBusy = Boolean(busyKey);

  return (
    <div className="space-y-4">
      <section className="rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)]">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-[18px] font-semibold">Nhân viên</h1>
            <p className="mt-1 text-[13px] text-[var(--tlkv-muted)]">
              Tạo / sửa / xóa / bật tắt / đổi mật khẩu: chỉ Quản trị (ADMIN). Quản trị chỉ xem được
              xem danh sách. Không xóa được nhân viên đã gắn hóa đơn hoặc giao dịch — hãy tắt tài
              khoản; lịch sử nghiệp vụ không bị xóa.
            </p>
          </div>
          {canMutate ? (
            <button
              type="button"
              onClick={() => setCreating(true)}
              disabled={anyRowBusy}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-[var(--tlkv-red)] px-3 text-[13px] font-semibold text-white disabled:opacity-40"
            >
              <Plus size={14} weight="bold" />
              Thêm nhân viên
            </button>
          ) : (
            <p className="rounded-lg bg-[var(--tlkv-bg)] px-3 py-2 text-[12px] text-[var(--tlkv-muted)]">
              Chỉ xem — không tạo/sửa nhân viên.
            </p>
          )}
        </div>

        <div className={`mt-4 grid grid-cols-1 gap-2 ${managerOnly ? "lg:grid-cols-[minmax(0,1fr)_180px_180px]" : "lg:grid-cols-[minmax(0,1fr)_180px_180px_180px]"}`}>{/* ECO0692_ANHNT - P22 - 25/12/2026 */}
          <label className="relative">
            <MagnifyingGlass
              size={16}
              className="pointer-events-none absolute top-1/2 left-3 -translate-y-1/2 text-[var(--tlkv-faint)]"
            />
            <input
              value={query}
              onChange={(event) => {
                const value = event.target.value;
                setQuery(value);
                refresh({ query: value, offset: 0 });
              }}
              placeholder="Tìm theo tên, email, số điện thoại hoặc mã NV"
              className="h-10 w-full rounded-lg border border-[var(--tlkv-line)] pr-3 pl-9 text-[13px] outline-none focus:border-[var(--tlkv-red)]"
            />
          </label>
          <select
            value={role}
            onChange={(event) => {
              const value = event.target.value as "" | StaffRole;
              setRole(value);
              refresh({ role: value, offset: 0 });
            }}
            className="h-10 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] outline-none focus:border-[var(--tlkv-red)]"
          >
            <option value="">Vai trò: Tất cả</option>
            {STAFF_ROLES.map((value) => (
              <option key={value} value={value}>
                {ROLE_LABEL[value]}
              </option>
            ))}
          </select>
          <select
            value={activeFilter}
            onChange={(event) => {
              const value = event.target.value as "" | "1" | "0";
              setActiveFilter(value);
              refresh({ activeFilter: value, offset: 0 });
            }}
            className="h-10 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] outline-none focus:border-[var(--tlkv-red)]"
          >
            <option value="">Trạng thái: Tất cả</option>
            <option value="1">Đang hoạt động</option>
            <option value="0">Đã tắt</option>
          </select>
          {/* START - ECO0692_ANHNT - P22 - 25/12/2026 */}
          {managerOnly ? null : (
          <select
            value={branchFilter}
            onChange={(event) => {
              const value = event.target.value;
              setBranchFilter(value);
              refresh({ branchId: value, offset: 0 });
            }}
            className="h-10 rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] outline-none focus:border-[var(--tlkv-red)]"
          >
            <option value="">Cơ sở: Tất cả</option>
            {branches.map((branch) => (
              <option key={branch.id} value={branch.id}>
                {branch.name}
              </option>
            ))}
          </select>
          )}
          {/* END - ECO0692_ANHNT - P22 - 25/12/2026 */}
        </div>
      </section>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-3">
        <div className="rounded-[12px] bg-white p-4 shadow-[var(--tlkv-shadow)]">
          <p className="text-[12px] text-[var(--tlkv-muted)]">Tổng nhân viên</p>
          <p className="mt-1 text-[22px] font-semibold">{page.total}</p>
        </div>
        <div className="rounded-[12px] bg-white p-4 shadow-[var(--tlkv-shadow)]">
          <p className="text-[12px] text-[var(--tlkv-muted)]">Đang hoạt động (trang này)</p>
          <p className="mt-1 text-[22px] font-semibold">{activeCount}</p>
        </div>
        <div className="rounded-[12px] bg-white p-4 shadow-[var(--tlkv-shadow)] sm:col-span-1 col-span-2">
          <p className="text-[12px] text-[var(--tlkv-muted)]">Vai trò</p>
          <p className="mt-1 text-[13px] font-medium">Quản trị / Chỉ xem / Quản lý cơ sở / Nhân viên</p>{/* ECO0692_ANHNT - P22 - 25/12/2026 */}
        </div>
      </section>

      <section
        className={`relative rounded-[12px] bg-white p-5 shadow-[var(--tlkv-shadow)] ${pending || anyRowBusy ? "opacity-60" : ""}`}
      >
        {pending || anyRowBusy ? (
          <p className="mb-3 text-[13px] text-[var(--tlkv-muted)]">
            {anyRowBusy ? "Đang xử lý thao tác..." : "Đang tải danh sách..."}
          </p>
        ) : null}
        {error ? <p className="mb-3 text-[13px] text-[var(--tlkv-red)]">{error}</p> : null}
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-[13px]">
            <thead className="text-[12px] text-[var(--tlkv-muted)]">
              <tr className="border-b border-[var(--tlkv-line)]">
                <th className="py-2 pr-3 font-medium">Nhân viên</th>
                <th className="py-2 pr-3 font-medium">Vai trò</th>
                <th className="py-2 pr-3 font-medium">Cơ sở</th>{/* ECO0692_ANHNT - P22 - 25/12/2026 */}
                <th className="py-2 pr-3 font-medium">Email</th>
                <th className="py-2 pr-3 font-medium">Điện thoại</th>
                <th className="py-2 pr-3 font-medium">Trạng thái</th>
                <th className="py-2 pr-3 font-medium">Cập nhật</th>
                <th className="py-2 font-medium">Thao tác</th>
              </tr>
            </thead>
            <tbody>
              {page.items.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-[var(--tlkv-muted)]">{/* ECO0692_ANHNT - P22 - 25/12/2026 */}
                    Chưa có nhân viên khớp bộ lọc.
                  </td>
                </tr>
              ) : (
                page.items.map((row) => {
                  const toggling = isBusy(row.id, "toggle");
                  const deleting = isBusy(row.id, "delete");
                  const rowLocked = anyRowBusy;
                  const canMutateRow = canMutate && (!managerOnly || row.role === "STAFF");
                  return (
                    <tr key={row.id} className="border-b border-[var(--tlkv-line)] last:border-b-0">
                      <td className="py-3 pr-3">
                        <div className="flex items-center gap-2.5">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[var(--tlkv-red-soft)] text-[11px] font-bold text-[var(--tlkv-red)]">
                            {staffInitials(row.fullName)}
                          </span>
                          <span>
                            <span className="block font-medium">{row.fullName}</span>
                            <span className="text-[12px] text-[var(--tlkv-muted)]">{row.staffNo}</span>
                          </span>
                        </div>
                      </td>
                      <td className="py-3 pr-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ${roleBadgeClass(row.role)}`}
                        >
                          {ROLE_LABEL[row.role]}
                        </span>
                      </td>
                      {/* START - ECO0692_ANHNT - P22 - 25/12/2026 */}
                      <td className="py-3 pr-3">
                        {isCrossBranchRole(row.role) ? "Tất cả cơ sở" : row.branchName || "—"}
                      </td>
                      {/* END - ECO0692_ANHNT - P22 - 25/12/2026 */}
                      <td className="py-3 pr-3">{row.email}</td>
                      <td className="py-3 pr-3">{row.phone || "—"}</td>
                      <td className="py-3 pr-3">
                        <span
                          className={`inline-flex rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                            row.isActive
                              ? "bg-emerald-50 text-emerald-700"
                              : "bg-stone-100 text-stone-500"
                          }`}
                        >
                          {row.isActive ? "Hoạt động" : "Đã tắt"}
                        </span>
                      </td>
                      <td className="py-3 pr-3 text-[var(--tlkv-muted)]">
                        {formatViDateOnly(row.updatedAt)}
                      </td>
                      <td className="py-3">
                        {canMutateRow ? (
                          <div className="flex flex-wrap gap-1">
                            <button
                              type="button"
                              disabled={rowLocked}
                              onClick={() => setEditing(row)}
                              className="h-8 rounded-md border border-[var(--tlkv-line)] px-2 text-[12px] hover:bg-[var(--tlkv-bg)] disabled:opacity-40"
                            >
                              Sửa
                            </button>
                            <button
                              type="button"
                              title="Đổi mật khẩu"
                              disabled={rowLocked}
                              onClick={() => setPasswordFor(row)}
                              className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--tlkv-line)] px-2 text-[12px] hover:bg-[var(--tlkv-bg)] disabled:opacity-40"
                            >
                              <Key size={14} />
                            </button>
                            <button
                              type="button"
                              title={row.isActive ? "Tắt" : "Bật"}
                              disabled={rowLocked}
                              onClick={() => void toggleActive(row)}
                              className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--tlkv-line)] px-2 text-[12px] hover:bg-[var(--tlkv-bg)] disabled:opacity-40"
                            >
                              {toggling ? (
                                <span className="text-[11px]">...</span>
                              ) : row.isActive ? (
                                <Prohibit size={14} />
                              ) : (
                                <UserCheck size={14} />
                              )}
                            </button>
                            <button
                              type="button"
                              title="Xóa"
                              disabled={rowLocked}
                              onClick={() => void removeStaff(row)}
                              className="inline-flex h-8 items-center gap-1 rounded-md border border-[var(--tlkv-line)] px-2 text-[12px] text-[var(--tlkv-red)] hover:bg-[var(--tlkv-red-soft)] disabled:opacity-40"
                            >
                              {deleting ? <span className="text-[11px]">...</span> : <Trash size={14} />}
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
      </section>

      {creating ? (
        <EmployeeFormModal
          title="Thêm nhân viên"
          mode="create"
          branches={branches} // ECO0692_ANHNT - P22 - 25/12/2026
          defaultBranchId={defaultBranchId} // ECO0692_ANHNT - P22 - 25/12/2026
          branchesReady={branchesReady} // ECO0692_ANHNT - P22 - 25/12/2026
          managerOnly={managerOnly}
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false);
            refresh();
          }}
        />
      ) : null}
      {editing ? (
        <EmployeeFormModal
          title="Sửa nhân viên"
          mode="edit"
          branches={branches} // ECO0692_ANHNT - P22 - 25/12/2026
          defaultBranchId={defaultBranchId} // ECO0692_ANHNT - P22 - 25/12/2026
          branchesReady={branchesReady} // ECO0692_ANHNT - P22 - 25/12/2026
          managerOnly={managerOnly}
          initial={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            refresh();
          }}
        />
      ) : null}
      {passwordFor ? (
        <EmployeeFormModal
          title={`Đổi mật khẩu — ${passwordFor.fullName}`}
          mode="password"
          initial={passwordFor}
          branches={branches} // ECO0692_ANHNT - P22 - 25/12/2026
          defaultBranchId={defaultBranchId} // ECO0692_ANHNT - P22 - 25/12/2026
          branchesReady={branchesReady} // ECO0692_ANHNT - P22 - 25/12/2026
          onClose={() => setPasswordFor(null)}
          onSaved={() => setPasswordFor(null)}
        />
      ) : null}
      {alert ? (
        <ResultAlert alert={alert} onClose={() => setAlert(null)}>
          <button
            type="button"
            onClick={() => setAlert(null)}
            className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white"
          >
            Đóng
          </button>
        </ResultAlert>
      ) : null}
    </div>
  );
}
