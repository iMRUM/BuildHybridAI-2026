import { useEffect, useState } from "react";

type Sentinel = { release(): Promise<void>; addEventListener?(type: "release", cb: () => void): void };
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
    let pending = false;
    const drop = (s: Sentinel | null) => void s?.release().catch(() => {});

    const acquire = async () => {
      if (sentinel || pending) return;
      pending = true;
      try {
        const s = await wl.request("screen");
        if (cancelled) return drop(s);
        s.addEventListener?.("release", () => {
          // The OS or browser took the lock away while we still wanted it.
          if (sentinel !== s) return;
          sentinel = null;
          setState("off");
        });
        sentinel = s;
        setState("on");
      } catch {
        if (!cancelled) setState("denied");
      } finally {
        pending = false;
      }
    };
    const onVisible = () => {
      if (doc.visibilityState !== "visible") return;
      // Browsers release the lock when the page is hidden: replace whatever we still hold.
      const old = sentinel;
      sentinel = null;
      drop(old);
      void acquire();
    };

    void acquire();
    doc.addEventListener("visibilitychange", onVisible);
    return () => {
      cancelled = true;
      doc.removeEventListener("visibilitychange", onVisible);
      const s = sentinel;
      sentinel = null;
      drop(s);
    };
  }, [active, nav, doc]);

  return { state };
}
