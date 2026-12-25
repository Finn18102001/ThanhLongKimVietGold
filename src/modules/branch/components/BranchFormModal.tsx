"use client";

// START - ECO0692_ANHNT - P22 - 25/12/2026
import { useState } from "react";
import { formatActionError } from "@/shared/lib/action-result";
import { Modal } from "@/shared/ui/Modal";
import { ResultAlert, type ResultAlertModel } from "@/shared/ui/ResultAlert";
import { createBranch, updateBranch } from "../actions";
import type { Branch, BranchInput } from "../types";

const FIELD =
  "mt-1 h-10 w-full rounded-lg border border-[var(--tlkv-line)] px-3 text-[13px] outline-none focus:border-[var(--tlkv-red)] disabled:bg-[var(--tlkv-bg)] disabled:text-[var(--tlkv-muted)]";

export function BranchFormModal({
  initial,
  onClose,
  onSaved,
}: {
  initial?: Branch | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [pending, setPending] = useState(false);
  const [alert, setAlert] = useState<ResultAlertModel | null>(null);
  const isEdit = Boolean(initial);
  const addressRequired = !initial?.isMain;

  async function onSubmit(formData: FormData) {
    if (pending) return;
    setPending(true);
    setAlert(null);
    const payload: BranchInput = {
      code: String(formData.get("code") ?? ""),
      name: String(formData.get("name") ?? ""),
      docPrefix: String(formData.get("docPrefix") ?? ""),
      address: String(formData.get("address") ?? ""),
      hotline: String(formData.get("hotline") ?? ""),
    };
    try {
      const result = initial ? await updateBranch(initial.id, payload) : await createBranch(payload);
      if (!result.ok) {
        setAlert({
          tone: "error",
          title: isEdit ? "Cập nhật thất bại" : "Tạo cơ sở thất bại",
          reason: formatActionError(result.message, "Không lưu được cơ sở"),
        });
        return;
      }
      onSaved();
    } catch (err) {
      setAlert({
        tone: "error",
        title: isEdit ? "Cập nhật thất bại" : "Tạo cơ sở thất bại",
        reason: formatActionError(err, "Không lưu được cơ sở"),
      });
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <Modal
        title={isEdit ? `Sửa cơ sở — ${initial?.name ?? ""}` : "Thêm cơ sở"}
        onClose={pending ? () => undefined : onClose}
        footer={
          <>
            <button
              type="button"
              onClick={onClose}
              disabled={pending}
              className="h-10 rounded-lg border border-[var(--tlkv-line)] px-4 text-[13px] font-medium hover:bg-[var(--tlkv-bg)] disabled:opacity-40"
            >
              Hủy
            </button>
            <button
              type="submit"
              form="branch-form"
              disabled={pending}
              className="h-10 rounded-lg bg-[var(--tlkv-red)] px-4 text-[13px] font-semibold text-white active:scale-[0.98] disabled:opacity-40"
            >
              {pending ? "Đang lưu..." : "Lưu"}
            </button>
          </>
        }
      >
        <form id="branch-form" action={onSubmit} className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="text-[13px]">
            Mã cơ sở <span className="text-[var(--tlkv-red)]">*</span>
            <input
              name="code"
              required={!isEdit}
              disabled={isEdit || pending}
              defaultValue={initial?.code ?? ""}
              placeholder="CS4"
              className={`${FIELD} uppercase`}
            />
          </label>
          <label className="text-[13px]">
            Tiền tố chứng từ {initial?.isMain ? null : <span className="text-[var(--tlkv-red)]">*</span>}
            <input
              name="docPrefix"
              required={!isEdit}
              disabled={isEdit || pending}
              defaultValue={initial ? (initial.docPrefix ?? "—") : ""}
              placeholder="CS4-"
              className={`${FIELD} uppercase`}
            />
          </label>
          <label className="text-[13px] sm:col-span-2">
            Tên cơ sở <span className="text-[var(--tlkv-red)]">*</span>
            <input
              name="name"
              required
              disabled={pending}
              defaultValue={initial?.name ?? ""}
              className={FIELD}
            />
          </label>
          <label className="text-[13px] sm:col-span-2">
            Địa chỉ {addressRequired ? <span className="text-[var(--tlkv-red)]">*</span> : null}
            <input
              name="address"
              required={addressRequired}
              disabled={pending}
              defaultValue={initial?.address ?? ""}
              className={FIELD}
            />
          </label>
          <label className="text-[13px]">
            Hotline {addressRequired ? <span className="text-[var(--tlkv-red)]">*</span> : null}
            <input
              name="hotline"
              required={addressRequired}
              disabled={pending}
              inputMode="tel"
              defaultValue={initial?.hotline ?? ""}
              className={FIELD}
            />
          </label>
        </form>
      </Modal>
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
    </>
  );
}
// END - ECO0692_ANHNT - P22 - 25/12/2026
