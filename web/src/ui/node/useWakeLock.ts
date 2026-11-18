import { useEffect, useState } from "react";

type Sentinel = { release(): Promise<void> };
type WakeNav = { wakeLock?: { request(type: "screen"): Promise<Sentinel> } };
export type WakeLockState = "off" | "on" | "unsupported" | "denied";

/**
 * Keeps the screen on while `active`. Browsers drop the lock when the page is hidden, so it is
 * requested again when the page becomes visible.
 */
export function useWakeLock(
  active: boolean,
  nav: Navigator = navigator,
  doc: Document = document,
): { state: WakeLockState } {
  const [state, setState] = useState<WakeLockState>("off");

  useEffect(() => {
    if (!active) {
      setState("off");
      return;
    }
    const wl = (nav as unknown as WakeNav).wakeLock;
    if (!wl) {
      setState("unsupported");
      return;
    }
    let cancelled = false;
    let sentinel: Sentinel | null = null;

    const acquire = async () => {
      if (sentinel) return;
      try {
        const s = await wl.request("screen");
        if (cancelled) {
          void s.release().catch(() => {});
          return;
        }
        sentinel = s;
        setState("on");
      } catch {
        if (!cancelled) setState("denied");
      }
    };
    const onVisible = () => {
      if (doc.visibilityState !== "visible") return;
      // The browser released the old sentinel when the page was hidden.
      sentinel = null;
      void acquire();
    };

    void acquire();
    doc.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      doc.removeEventListener("visibilitychange", onVisible);
      const s = sentinel;
      sentinel = null;
      if (s) void s.release().catch(() => {});
    };
  }, [active, nav, doc]);

  return { state };
}
