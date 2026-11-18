import { useEffect, useState, useSyncExternalStore } from "react";
import { fakeRouter } from "./fakeRouter";
import { createRouterAdapter } from "./routerAdapter";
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

/** P08's router for household `hid`; the fake only exists in dev builds and only with `?fakeRouter`. */
export function pickRouter(search: string, hid: string): HubRouter {
  if (import.meta.env.DEV && new URLSearchParams(search).has("fakeRouter")) return fakeRouter();
  return createRouterAdapter({ hid });
}
