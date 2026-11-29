import { useSyncExternalStore } from "react";
import { db } from "../../firebase/app";
import type { NanoAvailability } from "../../inference/router/deviceModel";
import { createFirebaseRouter } from "../../inference/router/firebaseRouter";
import { acquireHubLock } from "../../inference/router/hubLock";
import { CloudVisionConsent } from "../../inference/router/CloudVisionConsent";
import { NanoPauseBanner } from "../../inference/router/NanoPauseBanner";
import type { ConfirmedEvent, Router } from "../../inference/router/router";
import type { StatsSnapshot } from "../../inference/router/stats";
import type { HouseholdSettings, Rule } from "../../rules/model";
import { watchRules } from "../../rules/rulesRepo";
import type { LiveSource } from "../../sources/types";
import type { Pipeline } from "../../triggers/pipeline";
import { emptySnapshot, type HubModelStatus, type HubRouter, type HubRouterSnapshot } from "./routerPort";

export type AdapterDeps = {
  acquireLock: (hid: string) => Promise<{ release(): void } | null>;
  createRouter: (hid: string) => Promise<Router>;
  watchRules: (hid: string, cb: (rules: Rule[]) => void) => () => void;
};

const defaultDeps: AdapterDeps = {
  acquireLock: (hid) => acquireHubLock(hid),
  createRouter: (hid) => createFirebaseRouter(hid),
  watchRules: (hid, cb) => watchRules(db, hid, cb),
};

function toModel(a: NanoAvailability): HubModelStatus {
  return a === "downloading" ? { state: "downloading", progress: null } : { state: a };
}

/** P08's stats + Nano availability, in the hub's shape. */
export function toHubSnapshot(s: StatsSnapshot, a: NanoAvailability): HubRouterSnapshot {
  const { paused: _paused, ...device } = s.device;
  const { audio, vision, tokens: _tokens, ...cloud } = s.cloud;
  return {
    connected: true,
    state: s.state,
    model: toModel(a),
    device,
    cloud: { ...cloud, audioChecks: audio, visionChecks: vision },
    framesUploaded: s.framesUploaded,
    audioClipsUploaded: audio,
    videoClipsUploaded: s.videoClipsUploaded,
    framesUploadedWithoutCause: s.framesUploadedWithoutCause,
    queueDepth: s.queueDepth,
    recent: s.log,
    latestBoxes: s.latestBoxes,
  };
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * P08's router behind the hub's synchronous `HubRouter`. The real router starts in the
 * background (hub lock → create → rules → settings → start); until then the snapshot says
 * "starting" (or "locked" / "off" + error) and attaches wait in `wanted`.
 */
export function createRouterAdapter(opts: { hid: string; deps?: Partial<AdapterDeps> }): HubRouter {
  const deps = { ...defaultDeps, ...opts.deps };
  const listeners = new Set<() => void>();
  const wanted = new Map<string, { pipeline: Pipeline; source: LiveSource }>();
  const confirmedListeners = new Set<(e: ConfirmedEvent) => void>();
  const detachers = new Map<string, () => void>();
  /** P72: sources whose tile shows boxes, applied on (re)attach. */
  const boxes = new Set<string>();
  let inner: Router | null = null;
  let ready = false;
  let stopped = false;
  let settings: HouseholdSettings | null = null;
  let pre: HubRouterSnapshot = { ...emptySnapshot({ state: "unavailable" }), state: "starting" };
  let cached: HubRouterSnapshot | null = null;
  const offs: (() => void)[] = [];

  const notify = () => {
    cached = null;
    if (!stopped) listeners.forEach((l) => l());
  };

  const attachInner = (id: string) => {
    const w = wanted.get(id);
    if (!inner || !ready || !w) return;
    detachers.get(id)?.();
    detachers.set(id, inner.attach({ source: w.source, pipeline: w.pipeline }));
    // The router forgets a source's box flag on detach (P72); the tile's toggle is still on.
    if (boxes.has(id)) inner.setBoxes(id, true);
  };

  const teardown = () => {
    while (offs.length) offs.pop()!();
    detachers.forEach((d) => d());
    detachers.clear();
    inner?.stop();
  };

  void (async () => {
    const lock = await deps.acquireLock(opts.hid);
    if (stopped) return lock?.release();
    if (!lock) {
      pre = { ...pre, state: "locked" };
      return notify();
    }
    offs.push(() => lock.release());
    try {
      const r = await deps.createRouter(opts.hid);
      inner = r;
      if (stopped) return teardown();
      offs.unshift(deps.watchRules(opts.hid, (rules) => r.setRules(rules)));
      if (settings) r.setSettings(settings);
      await r.start();
      if (stopped) return;
      offs.unshift(r.stats.subscribe(notify), r.onAvailability(notify));
      offs.unshift(r.onConfirmed((e) => confirmedListeners.forEach((l) => l(e))));
      ready = true;
      for (const id of wanted.keys()) attachInner(id);
      notify();
    } catch (e) {
      if (stopped) return;
      teardown();
      inner = null;
      pre = { ...pre, state: "off", error: message(e) };
      notify();
    }
  })();

  const adapter: HubRouter = {
    snapshot() {
      if (!inner || !ready) return pre;
      return (cached ??= toHubSnapshot(inner.stats.snapshot(), inner.availability()));
    },
    subscribe(cb) {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    attach(sourceId, pipeline, source) {
      wanted.set(sourceId, { pipeline, source });
      attachInner(sourceId);
    },
    detach(sourceId) {
      wanted.delete(sourceId);
      detachers.get(sourceId)?.();
      detachers.delete(sourceId);
    },
    onConfirmed(cb) {
      confirmedListeners.add(cb);
      return () => void confirmedListeners.delete(cb);
    },
    muteAudio(sourceIds, untilMs) {
      if (inner && ready) inner.muteAudio(sourceIds, untilMs);
    },
    setBoxes(sourceId, on) {
      if (on) boxes.add(sourceId);
      else boxes.delete(sourceId);
      if (inner && ready) inner.setBoxes(sourceId, on);
    },
    async describeScene() {
      if (!inner || !ready) return null;
      try {
        const r = await inner.describeScene();
        return r ? { sourceName: r.sourceName, scene: r.scene } : null;
      } catch {
        return null;
      }
    },
    setSettings(s) {
      settings = s;
      inner?.setSettings(s);
    },
    stop() {
      if (stopped) return;
      stopped = true;
      ready = false;
      teardown();
      listeners.clear();
      confirmedListeners.clear();
    },
    Banner() {
      useSyncExternalStore(adapter.subscribe, adapter.snapshot);
      return inner && ready ? <NanoPauseBanner router={inner} compact /> : null;
    },
    Consent() {
      useSyncExternalStore(adapter.subscribe, adapter.snapshot);
      return inner && ready ? <CloudVisionConsent router={inner} /> : null;
    },
  };
  return adapter;
}
