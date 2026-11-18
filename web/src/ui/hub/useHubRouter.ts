import { useSyncExternalStore } from "react";
import { disconnectedRouter } from "./disconnectedRouter";
import { fakeRouter } from "./fakeRouter";
import type { HubRouter, HubRouterSnapshot } from "./routerPort";

export function useHubRouter(router: HubRouter): HubRouterSnapshot {
  return useSyncExternalStore(router.subscribe, router.snapshot);
}

/** The fake router only exists in dev builds and only with `?fakeRouter`. */
export function pickRouter(search: string): HubRouter {
  if (import.meta.env.DEV && new URLSearchParams(search).has("fakeRouter")) return fakeRouter();
  return disconnectedRouter();
}
