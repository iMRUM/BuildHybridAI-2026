import { useCallback, useEffect, useRef, useState } from "react";
import type { SourceManager } from "../../sources/manager";
import type { LiveSource, LiveSourceStatus } from "../../sources/types";
import { startPipeline, type Pipeline } from "../../triggers/pipeline";
import type { HubRouter } from "./routerPort";

export type HubSourceManager = Pick<SourceManager, "load" | "list" | "addLocal" | "addFile" | "addWebRtc" | "addRtsp" | "addStream" | "provideFile" | "remove">;

export type HubSourceView = {
  source: LiveSource;
  status: LiveSourceStatus;
  error: string | null;
  stream: MediaStream | null;
  /** dBFS from the pipeline's level events (audio sources). */
  level: number | null;
  throttled: boolean;
};

type Runtime = {
  source: LiveSource;
  status: LiveSourceStatus;
  error: string | null;
  stream: MediaStream | null;
  level: number | null;
  throttled: boolean;
  pipeline: Pipeline | null;
  /** Bumped on every (re)start and on removal; a late promise with an old gen is discarded. */
  gen: number;
  restarting: boolean;
  /** P93: a retry (a shuffle, an auto-advance, a phone drop) asked for mid-restart; runs once the restart ends. */
  retryPending: boolean;
  offStatus: () => void;
  offLevel: (() => void) | null;
};

const RENDER_THROTTLE_MS = 250;
const THROTTLE_POLL_MS = 2000;

/**
 * The hub's sources: load them, start a trigger pipeline per live-capable source,
 * hand each to the router, and restart one source at a time (P07 never restarts).
 */
export function useHubSources(
  manager: HubSourceManager,
  router: HubRouter,
  start: typeof startPipeline = startPipeline,
): {
  sources: HubSourceView[];
  loadError: string | null;
  throttled: boolean;
  retry(id: string): void;
  provideFile(id: string, f: File): void;
  remove(id: string): Promise<void>;
  refresh(): void;
} {
  const rts = useRef(new Map<string, Runtime>());
  const alive = useRef(true);
  const [, setTick] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const pendingRender = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restartTimers = useRef(new Set<ReturnType<typeof setTimeout>>());
  /** Points at retry(), which is defined after track(). */
  const retryRef = useRef<(id: string) => void>(() => {});

  const render = useCallback(() => {
    if (alive.current) setTick((n) => n + 1);
  }, []);
  const renderSoon = useCallback(() => {
    if (pendingRender.current) return;
    pendingRender.current = setTimeout(() => {
      pendingRender.current = null;
      render();
    }, RENDER_THROTTLE_MS);
  }, [render]);

  const teardown = useCallback(
    (rt: Runtime) => {
      rt.gen++;
      rt.offLevel?.();
      rt.offLevel = null;
      if (rt.pipeline) {
        rt.pipeline.stop();
        router.detach(rt.source.id);
        rt.pipeline = null;
      }
      rt.stream = null;
      rt.level = null;
      rt.source.stop();
    },
    [router],
  );

  const run = useCallback(
    async (rt: Runtime): Promise<void> => {
      const gen = ++rt.gen;
      const current = () => alive.current && gen === rt.gen && rts.current.get(rt.source.id) === rt;
      try {
        const stream = await rt.source.start();
        if (!current()) return;
        rt.stream = stream;
        rt.error = null;
        render();
        const p = await start(rt.source);
        if (!current()) {
          p.stop();
          return;
        }
        rt.pipeline = p;
        rt.offLevel = p.on("level", (e) => {
          rt.level = e.levelDbfs;
          renderSoon();
        });
        router.attach(rt.source.id, p, rt.source);
        render();
      } catch (e) {
        if (!current()) return;
        rt.error = e instanceof Error ? e.message : String(e);
        render();
      }
    },
    [render, renderSoon, router, start],
  );

  const track = useCallback(
    (source: LiveSource): Runtime => {
      const rt: Runtime = {
        source,
        status: source.status(),
        error: null,
        stream: null,
        level: null,
        throttled: false,
        pipeline: null,
        gen: 0,
        restarting: false,
        retryPending: false,
        offStatus: () => {},
        offLevel: null,
      };
      rt.offStatus = source.onStatus((s, err) => {
        rt.status = s;
        if (s === "error") rt.error = err ?? "Something went wrong";
        render();
        // A phone that lost its connection comes back as a new session: restart without a click.
        if (s === "ended" && source.kind === "webrtc") {
          const timers = restartTimers.current;
          const t = setTimeout(() => {
            timers.delete(t);
            if (alive.current && rts.current.get(source.id) === rt) retryRef.current(source.id);
          }, 0);
          timers.add(t);
        }
      });
      rts.current.set(source.id, rt);
      return rt;
    },
    [render],
  );

  const adopt = useCallback(
    (list: LiveSource[]) => {
      for (const s of list) {
        if (rts.current.has(s.id)) continue;
        const rt = track(s);
        if (s.status() !== "needs-input") void run(rt);
      }
      render();
    },
    [render, run, track],
  );

  useEffect(() => {
    alive.current = true;
    const map = rts.current;
    const timers = restartTimers.current;
    let cancelled = false; // a load that resolves after this effect's cleanup (StrictMode remount) is dropped
    manager.load().then(
      (list) => !cancelled && adopt(list),
      (e: unknown) => !cancelled && setLoadError(e instanceof Error ? e.message : String(e)),
    );
    const poll = setInterval(() => {
      let changed = false;
      for (const rt of map.values()) {
        const t = rt.pipeline?.stats().throttled ?? false;
        if (t !== rt.throttled) {
          rt.throttled = t;
          changed = true;
        }
      }
      if (changed) render();
    }, THROTTLE_POLL_MS);
    return () => {
      cancelled = true;
      alive.current = false;
      clearInterval(poll);
      if (pendingRender.current) clearTimeout(pendingRender.current);
      timers.forEach(clearTimeout);
      timers.clear();
      for (const rt of map.values()) {
        rt.offStatus();
        teardown(rt);
      }
      map.clear();
    };
  }, [manager, adopt, render, teardown]);

  const retry = useCallback(
    (id: string) => {
      const rt = rts.current.get(id);
      if (!rt) return;
      if (rt.restarting) {
        // P93: the clip (or the phone) changed while the camera was restarting; restart once more after it.
        rt.retryPending = true;
        return;
      }
      rt.restarting = true;
      teardown(rt);
      void run(rt).finally(() => {
        rt.restarting = false;
        const again = rt.retryPending || (rt.source.kind === "webrtc" && rt.status === "ended");
        rt.retryPending = false;
        if (again && alive.current && rts.current.get(id) === rt) retryRef.current(id);
      });
    },
    [run, teardown],
  );
  retryRef.current = retry;

  const provideFile = useCallback(
    (id: string, f: File) => {
      const old = rts.current.get(id);
      if (old) {
        old.offStatus();
        teardown(old);
        rts.current.delete(id);
      }
      const s = manager.provideFile(id, f);
      if (s) void run(track(s));
      render();
    },
    [manager, render, run, teardown, track],
  );

  const remove = useCallback(
    async (id: string) => {
      const rt = rts.current.get(id);
      if (rt) {
        rt.offStatus();
        teardown(rt);
        rts.current.delete(id);
      }
      render();
      await manager.remove(id);
    },
    [manager, render, teardown],
  );

  const refresh = useCallback(() => adopt(manager.list()), [adopt, manager]);

  const sources: HubSourceView[] = [...rts.current.values()].map((rt) => ({
    source: rt.source,
    status: rt.status,
    error: rt.error,
    stream: rt.stream,
    level: rt.level,
    throttled: rt.throttled,
  }));
  return { sources, loadError, throttled: sources.some((s) => s.throttled), retry, provideFile, remove, refresh };
}
