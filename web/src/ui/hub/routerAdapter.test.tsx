import { act, render, screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { NanoAvailability } from "../../inference/router/deviceModel";
import type { ConfirmedEvent, Router } from "../../inference/router/router";
import { RouterStats, type Decision } from "../../inference/router/stats";
import type { HouseholdSettings, Rule } from "../../rules/model";
import type { LiveSource } from "../../sources/types";
import type { Pipeline } from "../../triggers/pipeline";
import { createRouterAdapter, toHubSnapshot, type AdapterDeps } from "./routerAdapter";

function fakeInner(avail: NanoAvailability = "available") {
  const stats = new RouterStats(() => 0, (fn) => fn());
  let a = avail;
  const availSubs = new Set<(x: NanoAvailability) => void>();
  const detachers: ReturnType<typeof vi.fn>[] = [];
  const confirmedSubs = new Set<(e: ConfirmedEvent) => void>();
  const consent = { get: () => null, give: vi.fn(), revoke: vi.fn() };
  const r = {
    stats,
    start: vi.fn(async () => stats.setState("running")),
    stop: vi.fn(() => stats.setState("stopped")),
    attach: vi.fn(() => {
      const d = vi.fn();
      detachers.push(d);
      return d;
    }),
    setRules: vi.fn(),
    setSettings: vi.fn(),
    availability: () => a,
    refreshAvailability: vi.fn(async () => {}),
    onAvailability: (cb: (x: NanoAvailability) => void) => {
      availSubs.add(cb);
      return () => availSubs.delete(cb);
    },
    consent,
    lastFrame: () => null,
    onConfirmed: vi.fn((cb: (e: ConfirmedEvent) => void) => {
      confirmedSubs.add(cb);
      return () => confirmedSubs.delete(cb);
    }),
    muteAudio: vi.fn(),
    setBoxes: vi.fn(),
  };
  return {
    emitConfirmed: (e: ConfirmedEvent) => confirmedSubs.forEach((cb) => cb(e)),
    router: r as unknown as Router,
    r,
    detachers,
    setAvail(x: NanoAvailability) {
      a = x;
      availSubs.forEach((cb) => cb(x));
    },
  };
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function setup(over: Partial<AdapterDeps> = {}, avail: NanoAvailability = "available") {
  const inner = fakeInner(avail);
  const release = vi.fn();
  const unsubRules = vi.fn();
  let rulesCb: ((r: Rule[]) => void) | null = null;
  const deps: AdapterDeps = {
    acquireLock: vi.fn(async () => ({ release })),
    createRouter: vi.fn(async () => inner.router),
    watchRules: vi.fn((_hid: string, cb: (r: Rule[]) => void) => {
      rulesCb = cb;
      return unsubRules;
    }),
    ...over,
  };
  const adapter = createRouterAdapter({ hid: "h1", deps });
  return { adapter, inner, deps, release, unsubRules, emitRules: (r: Rule[]) => rulesCb?.(r) };
}

const flush = () => act(() => new Promise((r) => setTimeout(r, 0)));
const src = (id: string) => ({ id, name: `${id} cam`, room: "Kitchen" }) as unknown as LiveSource;
const pipe = {} as Pipeline;
const settings: HouseholdSettings = { unattendedWindowSec: 120, escalateAfterSec: 60 };

const decision = (over: Partial<Decision> = {}): Decision => ({
  at: 1,
  where: "device",
  kind: "frame-check",
  sourceId: "s1",
  sourceName: "s1 cam",
  room: "Kitchen",
  ruleIds: ["r1"],
  outcome: "match",
  latencyMs: 5000,
  framesSent: 0,
  ...over,
});

describe("toHubSnapshot", () => {
  it("maps P08 stats onto the hub snapshot", () => {
    const stats = new RouterStats(() => 0, (fn) => fn());
    stats.record(decision());
    for (let i = 0; i < 3; i++) stats.record(decision({ where: "cloud", kind: "audio", outcome: "match", latencyMs: 900 }));
    for (let i = 0; i < 2; i++) stats.record(decision({ where: "cloud", kind: "vision", outcome: "no-match", framesSent: 1 }));
    stats.setState("running");
    const s = stats.snapshot();
    const h = toHubSnapshot(s, "available");
    expect(h.connected).toBe(true);
    expect(h.state).toBe("running");
    expect(h.model).toEqual({ state: "available" });
    expect(h.audioClipsUploaded).toBe(3);
    expect(h.videoClipsUploaded).toBe(0);
    stats.record(decision({ where: "cloud", kind: "clip", outcome: "confirmed", latencyMs: null }));
    expect(toHubSnapshot(stats.snapshot(), "available").videoClipsUploaded).toBe(1);
    expect(h.cloud.audioChecks).toBe(3);
    expect(h.cloud.visionChecks).toBe(2);
    expect(h.framesUploaded).toEqual({ confirm: 0, vision: 2, snapshot: 0 });
    expect(h.device.checks).toBe(1);
    expect(h.device.latency.last).toBe(5000);
    expect(h.recent).toBe(s.log);
    expect(h.recent[h.recent.length - 1].sourceId).toBe("s1");
  });

  it("maps downloading to unknown progress", () => {
    const stats = new RouterStats(() => 0, (fn) => fn());
    expect(toHubSnapshot(stats.snapshot(), "downloading").model).toEqual({ state: "downloading", progress: null });
    expect(toHubSnapshot(stats.snapshot(), "downloadable").model).toEqual({ state: "downloadable" });
    expect(toHubSnapshot(stats.snapshot(), "unavailable").model).toEqual({ state: "unavailable" });
  });
});

describe("createRouterAdapter", () => {
  it("starts, then runs with rules and settings applied before start", async () => {
    const t = setup();
    t.adapter.setSettings?.(settings);
    expect(t.adapter.snapshot()).toMatchObject({ connected: false, state: "starting" });
    await flush();
    expect(t.inner.r.setSettings).toHaveBeenCalledWith(settings);
    expect(t.inner.r.start).toHaveBeenCalledTimes(1);
    expect(t.inner.r.setSettings.mock.invocationCallOrder[0]).toBeLessThan(t.inner.r.start.mock.invocationCallOrder[0]);
    expect(t.adapter.snapshot()).toMatchObject({ connected: true, state: "running" });
    t.emitRules([{ id: "r1" } as Rule]);
    expect(t.inner.r.setRules).toHaveBeenCalledWith([{ id: "r1" }]);
    t.adapter.setSettings?.({ ...settings, unattendedWindowSec: 300 });
    expect(t.inner.r.setSettings).toHaveBeenLastCalledWith({ ...settings, unattendedWindowSec: 300 });
  });

  it("notifies subscribers and keeps the snapshot stable between changes", async () => {
    const t = setup();
    const cb = vi.fn();
    t.adapter.subscribe(cb);
    await flush();
    expect(cb).toHaveBeenCalled();
    const a = t.adapter.snapshot();
    expect(t.adapter.snapshot()).toBe(a);
    cb.mockClear();
    t.inner.router.stats.record(decision());
    expect(cb).toHaveBeenCalled();
    expect(t.adapter.snapshot()).not.toBe(a);
    expect(t.adapter.snapshot().device.checks).toBe(1);
    cb.mockClear();
    t.inner.setAvail("unavailable");
    expect(cb).toHaveBeenCalled();
    expect(t.adapter.snapshot().model).toEqual({ state: "unavailable" });
  });

  it("flushes attaches made before the router is ready", async () => {
    const t = setup();
    const s1 = src("s1");
    t.adapter.attach("s1", pipe, s1);
    expect(t.inner.r.attach).not.toHaveBeenCalled();
    await flush();
    expect(t.inner.r.attach).toHaveBeenCalledWith({ source: s1, pipeline: pipe });
  });

  it("never attaches a source detached before the router is ready", async () => {
    const t = setup();
    t.adapter.attach("s1", pipe, src("s1"));
    t.adapter.detach("s1");
    await flush();
    expect(t.inner.r.attach).not.toHaveBeenCalled();
  });

  it("detach of an unknown source is a no-op; re-attach replaces the old one", async () => {
    const t = setup();
    await flush();
    expect(() => t.adapter.detach("nope")).not.toThrow();
    t.adapter.attach("s1", pipe, src("s1"));
    t.adapter.attach("s1", pipe, src("s1"));
    expect(t.inner.detachers[0]).toHaveBeenCalledTimes(1);
    t.adapter.detach("s1");
    expect(t.inner.detachers[1]).toHaveBeenCalledTimes(1);
    t.adapter.detach("s1");
    expect(t.inner.detachers[1]).toHaveBeenCalledTimes(1);
  });

  it("locked: another tab is the hub, no router is created", async () => {
    const t = setup({ acquireLock: vi.fn(async () => null) });
    await flush();
    expect(t.adapter.snapshot()).toMatchObject({ connected: false, state: "locked" });
    expect(t.deps.createRouter).not.toHaveBeenCalled();
  });

  it("stop during init stops the late router and releases everything", async () => {
    const d = deferred<Router>();
    const t = setup({ createRouter: vi.fn(() => d.promise) });
    await flush();
    t.adapter.stop();
    d.resolve(t.inner.router);
    await flush();
    expect(t.inner.r.stop).toHaveBeenCalled();
    expect(t.inner.r.start).not.toHaveBeenCalled();
    expect(t.release).toHaveBeenCalled();
    expect(t.adapter.snapshot().connected).toBe(false);
  });

  it("stop while waiting for the lock releases it when it arrives", async () => {
    const d = deferred<{ release(): void } | null>();
    const release = vi.fn();
    const t = setup({ acquireLock: vi.fn(() => d.promise) });
    t.adapter.stop();
    d.resolve({ release });
    await flush();
    expect(release).toHaveBeenCalled();
    expect(t.deps.createRouter).not.toHaveBeenCalled();
  });

  it("init failure: shows the error and releases the lock", async () => {
    const t = setup({ createRouter: vi.fn(async () => Promise.reject(new Error("rc down"))) });
    await flush();
    expect(t.adapter.snapshot()).toMatchObject({ connected: false, state: "off", error: "rc down" });
    expect(t.release).toHaveBeenCalled();
  });

  it("start failure: stops the router, shows the error, releases the lock", async () => {
    const t = setup();
    t.inner.r.start.mockRejectedValueOnce(new Error("boom"));
    await flush();
    expect(t.adapter.snapshot()).toMatchObject({ connected: false, state: "off", error: "boom" });
    expect(t.inner.r.stop).toHaveBeenCalled();
    expect(t.unsubRules).toHaveBeenCalled();
    expect(t.release).toHaveBeenCalled();
  });

  it("stop detaches all, stops the router, unsubscribes rules and releases the lock", async () => {
    const t = setup();
    const cb = vi.fn();
    t.adapter.subscribe(cb);
    await flush();
    t.adapter.attach("s1", pipe, src("s1"));
    t.adapter.stop();
    expect(t.inner.detachers[0]).toHaveBeenCalled();
    expect(t.inner.r.stop).toHaveBeenCalled();
    expect(t.unsubRules).toHaveBeenCalled();
    expect(t.release).toHaveBeenCalledTimes(1);
    cb.mockClear();
    t.inner.router.stats.record(decision());
    expect(cb).not.toHaveBeenCalled();
    t.adapter.stop();
    expect(t.release).toHaveBeenCalledTimes(1);
  });

  it("Banner renders nothing until ready, then P08's pause banner", async () => {
    const t = setup({}, "unavailable");
    const Banner = t.adapter.Banner!;
    const { container } = render(<Banner />);
    expect(container.textContent).toBe("");
    await flush();
    await act(() => new Promise((r) => setTimeout(r, 300)));
    // The strip says what is paused; the adapter's banner brings only the actions (critique 2026-11-28).
    expect(screen.getByRole("button", { name: "Check cameras in the cloud…" })).toBeTruthy();
  });

  it("P38: Consent renders nothing until ready, then only the consent control", async () => {
    const t = setup({}, "unavailable");
    const Consent = t.adapter.Consent!;
    const { container } = render(<Consent />);
    expect(container.textContent).toBe("");
    await flush();
    await act(() => new Promise((r) => setTimeout(r, 300)));
    expect(within(container).getByRole("button", { name: "Check cameras in the cloud…" })).toBeTruthy();
    expect(container.textContent).not.toMatch(/bundled demo clips/);
  });

  describe("confirmed events and audio mute", () => {
    const ev = { eventId: "e1", rule: { id: "r1" } as Rule, source: { id: "s1" } as unknown as ConfirmedEvent["source"], at: 5 };

    it("forwards onConfirmed registered before the router is ready", async () => {
      const t = setup();
      const cb = vi.fn();
      t.adapter.onConfirmed!(cb);
      await flush();
      t.inner.emitConfirmed(ev);
      expect(cb).toHaveBeenCalledWith(ev);
    });

    it("unsubscribe stops forwarding", async () => {
      const t = setup();
      const cb = vi.fn();
      const off = t.adapter.onConfirmed!(cb);
      await flush();
      off();
      t.inner.emitConfirmed(ev);
      expect(cb).not.toHaveBeenCalled();
    });

    it("muteAudio before ready is ignored, after ready reaches inner.muteAudio with the same args", async () => {
      const t = setup();
      t.adapter.muteAudio!(["a"], 1);
      await flush();
      expect(t.inner.r.muteAudio).not.toHaveBeenCalled();
      t.adapter.muteAudio!(["s1", "s2"], 99);
      expect(t.inner.r.muteAudio).toHaveBeenCalledWith(["s1", "s2"], 99);
    });

    it("describeScene is null before ready, then forwards the router's scene (P85)", async () => {
      const t = setup();
      const describeScene = vi.fn(async () => ({ sourceId: "s1", sourceName: "Kitchen cam", scene: "A mug" }));
      (t.inner.r as unknown as { describeScene: typeof describeScene }).describeScene = describeScene;
      await expect(t.adapter.describeScene!()).resolves.toBeNull();
      await flush();
      await expect(t.adapter.describeScene!()).resolves.toEqual({ sourceName: "Kitchen cam", scene: "A mug" });
      describeScene.mockRejectedValueOnce(new Error("boom"));
      await expect(t.adapter.describeScene!()).resolves.toBeNull();
      describeScene.mockResolvedValueOnce(null as never);
      await expect(t.adapter.describeScene!()).resolves.toBeNull();
    });

    it("setBoxes before ready reaches the router on attach; later calls pass straight through (P72)", async () => {
      const t = setup();
      t.adapter.setBoxes!("s1", true);
      t.adapter.attach("s1", pipe, src("s1"));
      await flush();
      expect(t.inner.r.setBoxes).toHaveBeenCalledWith("s1", true);
      t.adapter.setBoxes!("s1", false);
      expect(t.inner.r.setBoxes).toHaveBeenLastCalledWith("s1", false);
    });

    it("re-applies a source's box flag when it is re-attached (P72)", async () => {
      const t = setup();
      await flush();
      t.adapter.setBoxes!("s1", true);
      t.adapter.attach("s1", pipe, src("s1"));
      t.inner.r.setBoxes.mockClear();
      t.adapter.attach("s1", pipe, src("s1"));
      expect(t.inner.r.setBoxes).toHaveBeenCalledWith("s1", true);
    });

    it("stop() drops listeners", async () => {
      const t = setup();
      const cb = vi.fn();
      t.adapter.onConfirmed!(cb);
      await flush();
      t.adapter.stop();
      t.inner.emitConfirmed(ev);
      expect(cb).not.toHaveBeenCalled();
    });
  });
});
