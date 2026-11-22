import { probeNano } from "./nanoProbe";
import { emptySnapshot, type HubModelStatus, type HubRouter, type HubRouterSnapshot } from "./routerPort";

/**
 * Used until P08's router is wired in: no counts (the UI shows "not connected"),
 * model status from a read-only Nano probe polled every minute.
 */
export function disconnectedRouter(opts: { probe?: () => Promise<HubModelStatus>; intervalMs?: number } = {}): HubRouter {
  const probe = opts.probe ?? (() => probeNano());
  const listeners = new Set<() => void>();
  let snap: HubRouterSnapshot = emptySnapshot({ state: "unavailable" });
  let stopped = false;

  const check = () =>
    probe().then((model) => {
      if (stopped || JSON.stringify(model) === JSON.stringify(snap.model)) return;
      snap = { ...snap, model };
      listeners.forEach((l) => l());
    });

  void check();
  const timer = setInterval(() => void check(), opts.intervalMs ?? 60_000);

  return {
    snapshot: () => snap,
    subscribe(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    onConfirmed: () => () => {},
    muteAudio() {},
    attach() {},
    detach() {},
    stop() {
      stopped = true;
      clearInterval(timer);
      listeners.clear();
    },
  };
}
