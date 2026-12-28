"use client";

// START - ECO0692_ANHNT - P26 - 28/12/2026
import { useRouter } from "next/navigation";
import { useEffect, useRef } from "react";
import { checkFundSessionGate } from "./actions";

const CHECK_INTERVAL_MS = 60_000;

export function FundSessionWatch() {
  const router = useRouter();
  const checking = useRef(false);

  useEffect(() => {
    async function check() {
      if (checking.current || document.visibilityState !== "visible") return;
      checking.current = true;
      const result = await checkFundSessionGate().catch(() => null);
      checking.current = false;
      if (result?.needsGate) router.refresh();
    }
    function onVisible() {
      if (document.visibilityState === "visible") void check();
    }
    const timer = window.setInterval(() => void check(), CHECK_INTERVAL_MS);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener("focus", onVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener("focus", onVisible);
    };
  }, [router]);

  return null;
}
// END - ECO0692_ANHNT - P26 - 28/12/2026
