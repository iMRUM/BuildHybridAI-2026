import { useEffect, useState, useSyncExternalStore } from "react";
import { disconnectedRouter } from "./disconnectedRouter";
import { fakeRouter } from "./fakeRouter";
import type { HubRouter, HubRouterSnapshot } from "./routerPort";

export function useHubRouter(router: HubRouter): HubRouterSnapshot {
  return useSyncExternalStore(router.subscribe, router.snapshot);
}

/**
 * A router created and stopped by an effect, so StrictMode's extra mount/unmount
 * never leaves the hub holding a stopped router. Null until the effect runs.
 */
export function useOwnedRouter(factory: () => HubRouter, key: string | undefined): HubRouter | null {
  const [router, setRouter] = useState<HubRouter | null>(null);
  useEffect(() => {
    if (!key) return;
    const r = factory();
    setRouter(r);
    return () => {
      r.stop();
      setRouter((cur) => (cur === r ? null : cur));
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one router per key
  }, [key]);
  return router;
}

/** The fake router only exists in dev builds and only with `?fakeRouter`. */
export function pickRouter(search: string): HubRouter {
  if (import.meta.env.DEV && new URLSearchParams(search).has("fakeRouter")) return fakeRouter();
  return disconnectedRouter();
}
