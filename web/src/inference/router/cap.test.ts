import { afterEach, describe, expect, it, vi } from "vitest";
import {
  browserKV,
  capLimits,
  CapReachedError,
  CloudCaps,
  cloudStop,
  STOP_REASON,
  DEFAULT_CAP_LIMITS,
  guardCall,
  setCapLimits,
  DAILY_CLOUD_CALLS,
  DAILY_CLOUD_FRAMES,
  localDay,
  VISION_INTERVAL_MS,
  VisionConsent,
  type KV,
} from "./cap";

function memKV(): KV {
  const m = new Map<string, string>();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k) };
}

const DAY = new Date(2026, 10, 18, 9, 0, 0).getTime();

describe("CloudCaps", () => {
  it("admits a vision frame at most once per 10 s per camera", () => {
    const c = new CloudCaps(memKV());
    expect(c.tryVisionFrame("A", DAY)).toBe(true);
    expect(c.tryVisionFrame("A", DAY + VISION_INTERVAL_MS - 1)).toBe(false);
    expect(c.tryVisionFrame("A", DAY + VISION_INTERVAL_MS)).toBe(true);
    expect(c.tryVisionFrame("B", DAY + 1)).toBe(true);
    expect(c.counts(DAY + VISION_INTERVAL_MS)).toEqual({ frames: 3, calls: 3 });
  });

  it("holds the daily frame cap", () => {
    const c = new CloudCaps(memKV());
    for (let i = 0; i < DAILY_CLOUD_FRAMES; i++) expect(c.tryVisionFrame(`cam${i}`, DAY + i)).toBe(true);
    expect(c.tryVisionFrame("fresh", DAY + DAILY_CLOUD_FRAMES)).toBe(false);
  });

  it("holds the daily call cap across tryCall and vision", () => {
    const c = new CloudCaps(memKV());
    for (let i = 0; i < DAILY_CLOUD_CALLS - 1; i++) expect(c.tryCall(DAY)).toBe(true);
    expect(c.tryVisionFrame("A", DAY)).toBe(true);
    expect(c.tryCall(DAY)).toBe(false);
    expect(c.tryVisionFrame("B", DAY)).toBe(false);
  });

  it("resets counts on a new local day", () => {
    const c = new CloudCaps(memKV());
    c.tryCall(DAY);
    const tomorrow = new Date(2026, 10, 19, 0, 0, 1).getTime();
    expect(c.counts(tomorrow)).toEqual({ frames: 0, calls: 0 });
    expect(c.tryCall(tomorrow)).toBe(true);
  });

  it("counts survive a new CloudCaps on the same storage", () => {
    const kv = memKV();
    new CloudCaps(kv).tryVisionFrame("A", DAY);
    expect(new CloudCaps(kv).counts(DAY)).toEqual({ frames: 1, calls: 1 });
  });

  it("treats corrupt stored counts as empty", () => {
    const kv = memKV();
    kv.set("hearthguard.cloudCaps", "{bad");
    expect(new CloudCaps(kv).counts(DAY)).toEqual({ frames: 0, calls: 0 });
  });

  it("localDay is the local calendar date", () => {
    expect(localDay(DAY)).toBe("2026-11-18");
  });
});

describe("VisionConsent", () => {
  it("round-trips give, get and clear", () => {
    const c = new VisionConsent(memKV());
    expect(c.get()).toBeNull();
    c.give(DAY);
    expect(c.get()).toEqual({ givenAt: DAY });
    c.clear();
    expect(c.get()).toBeNull();
  });
});

describe("browserKV", () => {
  afterEach(() => vi.restoreAllMocks());

  it("survives a throwing localStorage", () => {
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("blocked");
    });
    const kv = browserKV();
    expect(kv.get("x")).toBeNull();
    expect(() => kv.set("x", "1")).not.toThrow();
    expect(() => kv.remove("x")).not.toThrow();
  });
});

describe("guardCall (P50)", () => {
  it("rejects with CapReachedError and does not run fn when the cap refuses", async () => {
    const fn = vi.fn(async () => "x");
    await expect(guardCall({ tryCall: () => false, canCall: () => false }, () => DAY, fn)).rejects.toBeInstanceOf(CapReachedError);
    expect(fn).not.toHaveBeenCalled();
  });

  it("runs fn when allowed", async () => {
    await expect(guardCall({ tryCall: () => true, canCall: () => true }, () => DAY, async () => "x")).resolves.toBe("x");
  });
});

describe("configurable limits (P50)", () => {
  afterEach(() => setCapLimits(DEFAULT_CAP_LIMITS));

  it("starts at today's limits", () => {
    expect(capLimits()).toEqual({ dailyCalls: DAILY_CLOUD_CALLS, dailyFrames: DAILY_CLOUD_FRAMES, enabled: true });
  });

  it("takes the daily call limit from setCapLimits", () => {
    setCapLimits({ ...DEFAULT_CAP_LIMITS, dailyCalls: 2 });
    const c = new CloudCaps(memKV());
    expect(c.tryCall(DAY)).toBe(true);
    expect(c.tryCall(DAY)).toBe(true);
    expect(c.tryCall(DAY)).toBe(false);
  });

  it("takes the daily frame limit from setCapLimits", () => {
    setCapLimits({ ...DEFAULT_CAP_LIMITS, dailyFrames: 1 });
    const c = new CloudCaps(memKV());
    expect(c.tryVisionFrame("A", DAY)).toBe(true);
    expect(c.tryVisionFrame("B", DAY)).toBe(false);
  });

  it("refuses everything when disabled", () => {
    setCapLimits({ ...DEFAULT_CAP_LIMITS, enabled: false });
    const c = new CloudCaps(memKV());
    expect(c.tryCall(DAY)).toBe(false);
    expect(c.tryVisionFrame("A", DAY)).toBe(false);
    expect(c.canCall(DAY)).toBe(false);
  });

  it("canCall does not count", () => {
    const c = new CloudCaps(memKV());
    expect(c.canCall(DAY)).toBe(true);
    expect(c.canCall(DAY)).toBe(true);
    expect(c.counts(DAY).calls).toBe(0);
  });

  it("countCall counts even past the limit", () => {
    setCapLimits({ ...DEFAULT_CAP_LIMITS, dailyCalls: 1 });
    const c = new CloudCaps(memKV());
    c.countCall(DAY);
    expect(c.canCall(DAY)).toBe(false);
    expect(() => c.countCall(DAY)).not.toThrow();
    expect(c.counts(DAY).calls).toBe(2);
  });

  it("the next day starts fresh under a custom limit", () => {
    setCapLimits({ ...DEFAULT_CAP_LIMITS, dailyCalls: 1 });
    const c = new CloudCaps(memKV());
    expect(c.tryCall(DAY)).toBe(true);
    expect(c.tryCall(DAY)).toBe(false);
    expect(c.tryCall(DAY + 24 * 3600_000)).toBe(true);
  });
});

describe("cloudStop (P58)", () => {
  afterEach(() => setCapLimits(DEFAULT_CAP_LIMITS));

  it("is null under the cap", () => {
    expect(cloudStop(new CloudCaps(memKV()), DAY)).toBeNull();
  });

  it("is limit at 500 calls", () => {
    const c = new CloudCaps(memKV());
    for (let i = 0; i < DAILY_CLOUD_CALLS; i++) c.countCall(DAY);
    expect(cloudStop(c, DAY)).toBe("limit");
  });

  it("is paused when the owner switches the cloud off, even at the cap", () => {
    const c = new CloudCaps(memKV());
    setCapLimits({ ...DEFAULT_CAP_LIMITS, enabled: false });
    expect(cloudStop(c, DAY)).toBe("paused");
    for (let i = 0; i < DAILY_CLOUD_CALLS; i++) c.countCall(DAY);
    expect(cloudStop(c, DAY)).toBe("paused");
  });

  it("names each stop in the decision log", () => {
    expect(STOP_REASON).toEqual({ limit: "daily cloud cap", paused: "cloud paused" });
  });
});

describe("CapReachedError kinds (P58)", () => {
  afterEach(() => setCapLimits(DEFAULT_CAP_LIMITS));

  it("the limit message says when it resets", () => {
    const e = new CapReachedError();
    expect(e.kind).toBe("limit");
    expect(e.message).toBe("Daily cloud limit reached on this laptop. It resets at midnight.");
  });

  it("the paused message says the owner paused it", () => {
    const e = new CapReachedError("paused");
    expect(e.kind).toBe("paused");
    expect(e.message).toBe("Cloud AI is paused by the owner.");
  });

  it("guardCall rejects with kind paused when the cloud is off", async () => {
    setCapLimits({ ...DEFAULT_CAP_LIMITS, enabled: false });
    const c = new CloudCaps(memKV());
    await expect(guardCall(c, () => DAY, async () => "x")).rejects.toMatchObject({ kind: "paused" });
  });
});
