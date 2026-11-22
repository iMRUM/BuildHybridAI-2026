import { useCallback, useSyncExternalStore } from "react";
import type { NanoAvailability } from "./deviceModel";
import type { Router } from "./router";
import type { StatsSnapshot } from "./stats";

export function useRouterStats(r: Router): StatsSnapshot {
  const sub = useCallback((cb: () => void) => r.stats.subscribe(cb), [r]);
  return useSyncExternalStore(sub, () => r.stats.snapshot());
}

export function useAvailability(r: Router): NanoAvailability {
  const sub = useCallback((cb: () => void) => r.onAvailability(cb), [r]);
  return useSyncExternalStore(sub, () => r.availability());
}
