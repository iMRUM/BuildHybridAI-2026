import { afterEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_MODEL, resolveCapLimits, resolveCloudConfig } from "./config";
import { LATEST_PROMPT_VERSION } from "./prompts";

afterEach(() => vi.restoreAllMocks());

describe("resolveCloudConfig", () => {
  it("uses remote values when valid", () => {
    expect(resolveCloudConfig({ modelName: "gemini-3.8-flash", promptVersion: "1", fromRemote: true })).toEqual({
      modelName: "gemini-3.8-flash",
      promptVersion: 1,
      source: "remote",
    });
  });

  it("falls back to the default model for empty or blank names", () => {
    expect(resolveCloudConfig({ modelName: "", promptVersion: "1", fromRemote: true }).modelName).toBe(DEFAULT_MODEL);
    expect(resolveCloudConfig({ modelName: "  ", promptVersion: "1", fromRemote: true }).modelName).toBe(DEFAULT_MODEL);
    expect(resolveCloudConfig({ modelName: undefined, promptVersion: undefined, fromRemote: false }).modelName).toBe(
      DEFAULT_MODEL,
    );
  });

  it("falls back to the latest prompt version for bad or unknown values", () => {
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    for (const pv of ["abc", "", "1.5", "999", undefined])
      expect(resolveCloudConfig({ modelName: "m", promptVersion: pv, fromRemote: true }).promptVersion).toBe(
        LATEST_PROMPT_VERSION,
      );
    expect(warn).toHaveBeenCalledWith(expect.stringContaining("999"));
  });

  it("reports the default source when nothing came from Remote Config", () => {
    expect(resolveCloudConfig({ modelName: "m", promptVersion: "1", fromRemote: false }).source).toBe("default");
  });
});

describe("resolveCapLimits (P50)", () => {
  it.each([
    [{ calls: "50" }, 50],
    [{ calls: "0" }, 500],
    [{ calls: "-5" }, 500],
    [{ calls: "abc" }, 500],
    [{ calls: "" }, 500],
    [{ calls: "2.5" }, 500],
    [{}, 500],
  ])("calls %j gives %i", (raw, want) => {
    expect(resolveCapLimits(raw).dailyCalls).toBe(want);
  });

  it("reads frames", () => {
    expect(resolveCapLimits({ frames: "20" }).dailyFrames).toBe(20);
    expect(resolveCapLimits({ frames: "x" }).dailyFrames).toBe(300);
  });

  it("reads the demo guest's two frame budgets, 10 each unless a positive whole number is set (P125)", () => {
    expect(resolveCapLimits({})).toMatchObject({ guestClipFrames: 10, guestOwnFrames: 10 });
    expect(resolveCapLimits({ guestClip: "abc", guestOwn: "0" })).toMatchObject({ guestClipFrames: 10, guestOwnFrames: 10 });
    expect(resolveCapLimits({ guestClip: "", guestOwn: "-3" })).toMatchObject({ guestClipFrames: 10, guestOwnFrames: 10 });
    expect(resolveCapLimits({ guestClip: "25", guestOwn: "4" })).toMatchObject({ guestClipFrames: 25, guestOwnFrames: 4 });
  });

  it("is disabled only by the exact value false", () => {
    expect(resolveCapLimits({ enabled: "false" }).enabled).toBe(false);
    expect(resolveCapLimits({ enabled: "no" }).enabled).toBe(true);
    expect(resolveCapLimits({}).enabled).toBe(true);
  });
});
