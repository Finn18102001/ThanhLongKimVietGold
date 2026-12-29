"use client";

import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { CashFundOpeningGate } from "@/modules/fund-cash/main-sub/CashFundOpeningGate";
import { GoldFundOpeningGate } from "@/modules/fund-gold/main-sub/GoldFundOpeningGate";
import type { CashFundState, OwnerOption as CashOwnerOption } from "@/modules/fund-cash/main-sub/types";
import type { GoldFundState, GoldOwnerOption } from "@/modules/fund-gold/main-sub/types";

type OpeningKind = "cash" | "gold";

type FundOpeningContextValue = {
  /** Quỹ chính chưa mở phiên: hiện kiểm tồn khi thanh toán thu/chi (hoặc thao tác tiền/kho). */
  ensureSessionOpen: () => Promise<boolean>;
};

const FundOpeningContext = createContext<FundOpeningContextValue | null>(null);

export function useFundOpeningGate(): FundOpeningContextValue {
  const ctx = useContext(FundOpeningContext);
  return ctx ?? { ensureSessionOpen: async () => true };
}

export function FundOpeningProvider({
  children,
  cash,
  gold,
}: {
  children: ReactNode;
  cash: { state: CashFundState; owners: CashOwnerOption[]; loadedAt: string } | null;
  gold: { state: GoldFundState; owners: GoldOwnerOption[]; loadedAt: string } | null;
}) {
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<OpeningKind | null>(null);
  const waiter = useRef<((ok: boolean) => void) | null>(null);

  const queue = useMemo<OpeningKind[]>(() => {
    const list: OpeningKind[] = [];
    if (gold) list.push("gold");
    if (cash) list.push("cash");
    return list;
  }, [cash, gold]);

  const hasPending = queue.length > 0;

  const finishWait = useCallback((ok: boolean) => {
    waiter.current?.(ok);
    waiter.current = null;
    setOpen(false);
    setStep(null);
  }, []);

  const ensureSessionOpen = useCallback((): Promise<boolean> => {
    if (!hasPending) return Promise.resolve(true);
    if (waiter.current) {
      return new Promise((resolve) => {
        const prev = waiter.current;
        waiter.current = (ok) => {
          prev?.(ok);
          resolve(ok);
        };
      });
    }
    return new Promise((resolve) => {
      waiter.current = resolve;
      setStep(queue[0] ?? null);
      setOpen(true);
    });
  }, [hasPending, queue]);

  function onOpened() {
    const current = step;
    const nextIndex = current ? queue.indexOf(current) + 1 : 0;
    if (nextIndex < queue.length) {
      setStep(queue[nextIndex] ?? null);
      return;
    }
    finishWait(true);
  }

  return (
    <FundOpeningContext.Provider value={{ ensureSessionOpen }}>
      {children}
      {open && step === "gold" && gold ? (
        <GoldFundOpeningGate
          state={gold.state}
          owners={gold.owners}
          loadedAt={gold.loadedAt}
          onSessionOpened={onOpened}
        />
      ) : null}
      {open && step === "cash" && cash ? (
        <CashFundOpeningGate
          state={cash.state}
          owners={cash.owners}
          loadedAt={cash.loadedAt}
          onSessionOpened={onOpened}
        />
      ) : null}
    </FundOpeningContext.Provider>
  );
}