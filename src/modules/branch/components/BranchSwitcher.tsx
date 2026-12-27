"use client";

// START - ECO0692_ANHNT - P22 - 25/12/2026
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Buildings, CaretDown } from "@phosphor-icons/react";
import { formatActionError } from "@/shared/lib/action-result";
import { ResultAlert, type ResultAlertModel } from "@/shared/ui/ResultAlert";
import { setWorkingBranch } from "../actions";
import type { BranchContext } from "../types";

export function BranchSwitcher({ context }: { context: BranchContext }) {
  const router = useRouter();
  const [value, setValue] = useState(context.currentBranchId ?? "");
  const [pending, startTransition] = useTransition();
  const [alert, setAlert] = useState<ResultAlertModel | null>(null);
  const current = context.branches.find((branch) => branch.id === context.currentBranchId);

  if (!context.canSwitch) {
    return (
      <div className="flex h-10 items-center gap-2 rounded-lg border border-[var(--tlkv-line)] bg-white px-3 text-[13px] font-medium">
        <Buildings size={16} className="text-[var(--tlkv-muted)]" />
        {current?.name ?? "Chưa gán cơ sở"}
      </div>
    );
  }

  function onChange(nextId: string) {
    const previous = value;
    setValue(nextId);
    startTransition(async () => {
      const result = await setWorkingBranch(nextId);
      if (!result.ok) {
        setValue(previous);
        setAlert({
          tone: "error",
          title: "Không đổi được cơ sở",
          reason: formatActionError(result.message, "Không đổi được cơ sở đang làm việc"),
        });
        return;
      }
      router.refresh();
    });
  }

  return (
    <>
      <label
        className={`relative flex h-10 items-center gap-2 rounded-lg border border-[var(--tlkv-line)] bg-white pr-8 pl-3 text-[13px] font-medium focus-within:border-[var(--tlkv-red)] ${pending ? "opacity-60" : ""}`}
      >
        <Buildings size={16} className="shrink-0 text-[var(--tlkv-muted)]" />
        <span className="sr-only">Cơ sở đang làm việc</span>
        <select
          value={value}
          disabled={pending}
          onChange={(event) => onChange(event.target.value)}
          className="h-full max-w-[180px] cursor-pointer appearance-none bg-transparent pr-1 outline-none disabled:cursor-wait"
        >
          {context.branches.map((branch) => {
            const locked = !branch.isMain && !context.ready;
            return (
              <option key={branch.id} value={branch.id} disabled={locked}>
                {locked ? `${branch.name} (chưa mở)` : branch.name}
              </option>
            );
          })}
        </select>
        <CaretDown
          size={12}
          weight="bold"
          className="pointer-events-none absolute right-3 text-[var(--tlkv-muted)]"
        />
      </label>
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
