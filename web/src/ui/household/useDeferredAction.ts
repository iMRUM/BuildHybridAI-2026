import { useCallback, useEffect, useRef, useState } from "react";

type Pending = { id: string; label: string };

/**
 * One action at a time that waits `delayMs` with an Undo before it runs (P43: Household Remove and Revoke,
 * no confirm() dialogs). It runs at once when the page is hidden or closed, when another action is
 * scheduled, or when the screen unmounts, so a revoke the owner asked for is never silently lost.
 */
export function useDeferredAction(delayMs = 8000): {
  pending: Pending | null;
  schedule: (id: string, label: string, commit: () => unknown) => void;
  undo: () => void;
} {
  const [pending, setPending] = useState<Pending | null>(null);
  const job = useRef<{ commit: () => unknown; timer: ReturnType<typeof setTimeout> } | null>(null);

  const flush = useCallback(() => {
    const j = job.current;
    if (!j) return;
    job.current = null;
    clearTimeout(j.timer);
    setPending(null);
    void j.commit();
  }, []);

  const schedule = useCallback(
    (id: string, label: string, commit: () => unknown) => {
      flush();
      job.current = { commit, timer: setTimeout(flush, delayMs) };
      setPending({ id, label });
    },
    [delayMs, flush],
  );

  const undo = useCallback(() => {
    if (job.current) clearTimeout(job.current.timer);
    job.current = null;
    setPending(null);
  }, []);

  useEffect(() => {
    const onHide = () => {
      if (document.visibilityState === "hidden") flush();
    };
    document.addEventListener("visibilitychange", onHide);
    window.addEventListener("pagehide", flush);
    return () => {
      document.removeEventListener("visibilitychange", onHide);
      window.removeEventListener("pagehide", flush);
      flush();
    };
  }, [flush]);

  return { pending, schedule, undo };
}
