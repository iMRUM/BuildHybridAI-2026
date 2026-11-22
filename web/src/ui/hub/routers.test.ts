import { afterEach, describe, expect, it, vi } from "vitest";
import { probeNano } from "./nanoProbe";
import { disconnectedRouter } from "./disconnectedRouter";
import { fakeRouter } from "./fakeRouter";
import type { LiveSource } from "../../sources/types";
import type { Pipeline } from "../../triggers/pipeline";

afterEach(() => vi.useRealTimers());

const lm = (fn: () => Promise<string>) => ({ LanguageModel: { availability: fn } });

describe("probeNano", () => {
  it("missing API → unavailable", async () => {
    expect(await probeNano({})).toEqual({ state: "unavailable" });
  });
  it("throwing availability → unavailable", async () => {
    expect(await probeNano(lm(() => Promise.reject(new Error("x"))))).toEqual({ state: "unavailable" });
  });
  it("maps states", async () => {
    expect(await probeNano(lm(async () => "available"))).toEqual({ state: "available" });
    expect(await probeNano(lm(async () => "downloading"))).toEqual({ state: "downloading", progress: null });
    expect(await probeNano(lm(async () => "downloadable"))).toEqual({ state: "downloadable" });
    expect(await probeNano(lm(async () => "something-new"))).toEqual({ state: "unavailable" });
  });
});

describe("disconnectedRouter", () => {
  it("is not connected and updates the model from the probe, polling until stopped", async () => {
    vi.useFakeTimers();
    const probe = vi.fn().mockResolvedValueOnce({ state: "downloading", progress: null }).mockResolvedValue({ state: "available" });
    const r = disconnectedRouter({ probe, intervalMs: 1000 });
    const first = r.snapshot();
    expect(first).toMatchObject({ connected: false, state: "off" });
    expect(r.snapshot()).toBe(first); // stable reference between changes
    const cb = vi.fn();
    r.subscribe(cb);
    await vi.advanceTimersByTimeAsync(0);
    expect(r.snapshot().model).toEqual({ state: "downloading", progress: null });
    expect(cb).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1000);
    expect(r.snapshot().model).toEqual({ state: "available" });
    r.stop();
    const calls = probe.mock.calls.length;
    await vi.advanceTimersByTimeAsync(5000);
    expect(probe.mock.calls.length).toBe(calls);
  });
});

describe("fakeRouter", () => {
  it("synthesizes decisions for attached sources", async () => {
    vi.useFakeTimers();
    const r = fakeRouter({ tickMs: 100 });
    const src = { id: "s1", name: "Kitchen cam", room: "Kitchen" } as LiveSource;
    r.attach("s1", {} as Pipeline, src);
    await vi.advanceTimersByTimeAsync(200);
    const s = r.snapshot();
    expect(s.connected).toBe(true);
    expect(s.state).toBe("running");
    expect(s.recent).toHaveLength(2);
    expect(s.recent[0].sourceId).toBe("s1");
    expect(s.device.checks).toBe(2);
    expect(typeof s.recent[0].latencyMs).toBe("number");
    r.stop();
  });
});
