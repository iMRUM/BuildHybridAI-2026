// The phone camera's night light (P78, decision 8b): after `ms` without a touch or key the screen dims to
// black with a faint lantern, so a phone on a shelf doesn't glow all night. A touch, a key or a new
// `wakeKey` (the session's status changed) wakes it. Capture keeps running underneath.
import { useCallback, useEffect, useRef, useState } from "react";

export function useIdleDim(active: boolean, wakeKey: unknown, ms = 30_000): { dimmed: boolean; wake: () => void } {
  const [dimmed, setDimmed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const wake = useCallback(() => {
    setDimmed(false);
    if (timer.current) clearTimeout(timer.current);
    timer.current = active ? setTimeout(() => setDimmed(true), ms) : null;
  }, [active, ms]);

  useEffect(() => {
    wake();
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [wake, wakeKey]);

  useEffect(() => {
    if (!active) return;
    document.addEventListener("pointerdown", wake);
    document.addEventListener("keydown", wake);
    return () => {
      document.removeEventListener("pointerdown", wake);
      document.removeEventListener("keydown", wake);
    };
  }, [active, wake]);

  return { dimmed: active && dimmed, wake };
}
