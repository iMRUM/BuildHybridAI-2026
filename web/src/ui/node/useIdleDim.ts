// The phone camera's night light (P78, decision 8b): after `ms` without a touch or key the screen dims to
// black with a faint lantern, so a phone on a shelf doesn't glow all night. A touch or key before then
// restarts the wait. Once dimmed, only wake() wakes it: the overlay's own click calls it, so a tap on the
// dark screen can't also land on Stop underneath (final review I3). A new `wakeKey` (the session's status
// changed) always wakes it. Capture keeps running underneath.
import { useCallback, useEffect, useRef, useState } from "react";

export function useIdleDim(active: boolean, wakeKey: unknown, ms = 30_000): { dimmed: boolean; wake: () => void } {
  const [dimmed, setDimmed] = useState(false);
  const dimmedRef = useRef(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const wake = useCallback(() => {
    dimmedRef.current = false;
    setDimmed(false);
    if (timer.current) clearTimeout(timer.current);
    timer.current = active
      ? setTimeout(() => {
          dimmedRef.current = true;
          setDimmed(true);
        }, ms)
      : null;
  }, [active, ms]);

  useEffect(() => {
    wake();
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
  }, [wake, wakeKey]);

  useEffect(() => {
    if (!active) return;
    const touched = () => {
      if (!dimmedRef.current) wake();
    };
    document.addEventListener("pointerdown", touched);
    document.addEventListener("keydown", touched);
    return () => {
      document.removeEventListener("pointerdown", touched);
      document.removeEventListener("keydown", touched);
    };
  }, [active, wake]);

  return { dimmed: active && dimmed, wake };
}
