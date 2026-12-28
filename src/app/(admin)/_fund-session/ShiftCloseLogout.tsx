"use client";

// START - ECO0692_ANHNT - P26 - 28/12/2026
import { useEffect, useMemo, useState, useTransition } from "react";
import { signOut } from "@/app/login/actions";
import { CashFundClosingStep } from "@/modules/fund-cash/main-sub/CashFundClosingStep";
import { GoldFundClosingStep } from "@/modules/fund-gold/main-sub/GoldFundClosingStep";

const PROMPT_BEFORE_MS = 15 * 60_000;
const MAX_TIMEOUT_MS = 2_147_000_000;

type Step = "gold" | "cash";

const buttonClass =
  "h-9 rounded-lg border border-[var(--tlkv-line)] px-2.5 text-[12px] font-medium hover:bg-[var(--tlkv-bg)]";

export function ShiftCloseLogout({
  goldMain,
  cashMain,
  closeAt,
}: {
  goldMain: boolean;
  cashMain: boolean;
  closeAt: string | null;
}) {
  const steps = useMemo<Step[]>(
    () => [...(goldMain ? (["gold"] as const) : []), ...(cashMain ? (["cash"] as const) : [])],
    [goldMain, cashMain],
  );
  const [open, setOpen] = useState(false);
  const [autoOpened, setAutoOpened] = useState(false);
  const [index, setIndex] = useState(0);
  const [committed, setCommitted] = useState(false);
  const [leaving, startLeave] = useTransition();
  const [signingOut, setSigningOut] = useState(false);

  const active = steps.length > 0 && !signingOut;

  useEffect(() => {
    if (!active) return;
    function onBeforeUnload(e: BeforeUnloadEvent) {
      e.preventDefault();
      e.returnValue = "";
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [active]);

  useEffect(() => {
    if (steps.length === 0 || !closeAt) return;
    const end = Date.parse(closeAt);
    if (Number.isNaN(end)) return;
    const key = `tlkv-shift-close-prompt:${closeAt}`;
    const wait = Math.max(0, end - PROMPT_BEFORE_MS - Date.now());
    const timer = window.setTimeout(
      () => {
        if (window.sessionStorage.getItem(key)) return;
        setAutoOpened(true);
        setOpen(true);
      },
      Math.min(wait, MAX_TIMEOUT_MS),
    );
    return () => window.clearTimeout(timer);
  }, [steps.length, closeAt]);

  function finish() {
    setSigningOut(true);
    startLeave(async () => {
      await signOut();
    });
  }

  function onStepClosed() {
    setCommitted(true);
    if (index + 1 >= steps.length) {
      finish();
      return;
    }
    setIndex(index + 1);
  }

  function dismiss() {
    if (autoOpened && closeAt) window.sessionStorage.setItem(`tlkv-shift-close-prompt:${closeAt}`, "1");
    setOpen(false);
    setAutoOpened(false);
  }

  if (steps.length === 0) {
    return (
      <form action={signOut}>
        <button type="submit" className={buttonClass}>
          Thoát
        </button>
      </form>
    );
  }

  const step = steps[Math.min(index, steps.length - 1)];
  const stepLabel =
    steps.length > 1
      ? `Đóng ca ${index + 1}/${steps.length}: ${step === "gold" ? "Kiểm kê vàng" : "Kiểm kê tiền"}`
      : `Đóng ca: ${step === "gold" ? "Kiểm kê vàng" : "Kiểm kê tiền"}`;
  const secondaryAction = committed ? (
    <span />
  ) : (
    <button
      type="button"
      onClick={dismiss}
      className="h-10 rounded-lg border border-[var(--tlkv-line)] px-4 text-[13px] font-medium hover:bg-[var(--tlkv-bg)]"
    >
      {autoOpened ? "Để sau" : "Hủy"}
    </button>
  );

  return (
    <>
      <div className="flex items-center gap-1.5">
        <button type="button" onClick={() => setOpen(true)} className={buttonClass}>
          Đóng ca
        </button>
        <form action={signOut}>
          <button type="submit" className={buttonClass}>
            Thoát
          </button>
        </form>
      </div>
      {open ? (
        <div className="fixed inset-0 z-[60] flex items-center justify-center overflow-y-auto bg-[rgb(17_24_39/0.45)] p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="shift-close-title"
            className="flex max-h-[92dvh] w-full max-w-[720px] flex-col overflow-hidden rounded-[12px] bg-white shadow-[0_24px_60px_rgb(31_41_55/0.18)]"
          >
            {signingOut || leaving ? (
              <p className="px-6 py-10 text-center text-[13px] text-[var(--tlkv-muted)]">Đang đăng xuất...</p>
            ) : step === "gold" ? (
              <GoldFundClosingStep
                key="gold"
                stepLabel={stepLabel}
                secondaryAction={secondaryAction}
                onClosed={onStepClosed}
              />
            ) : (
              <CashFundClosingStep
                key="cash"
                stepLabel={stepLabel}
                secondaryAction={secondaryAction}
                onClosed={onStepClosed}
              />
            )}
          </div>
        </div>
      ) : null}
    </>
  );
}
// END - ECO0692_ANHNT - P26 - 28/12/2026
