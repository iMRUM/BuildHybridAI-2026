import { describe, expect, it } from "vitest";
import { StillnessTracker } from "./stillness";

describe("StillnessTracker", () => {
  it("runStart is the first match of the run and clears on a no-match (P79)", () => {
    const t = new StillnessTracker();
    expect(t.runStart("camA")).toBeUndefined();
    t.observe("camA", true, 5_000);
    t.observe("camA", true, 15_000);
    expect(t.runStart("camA")).toBe(5_000);
    t.observe("camA", false, 20_000);
    expect(t.runStart("camA")).toBeUndefined();
  });

  it("is still once matches have run unbroken for the window", () => {
    const t = new StillnessTracker();
    for (const at of [0, 10_000, 20_000, 30_000]) t.observe("camA", true, at);
    expect(t.isStill("camA", 29_000, 30)).toBe(false);
    expect(t.isStill("camA", 30_000, 30)).toBe(true);
  });

  it("resets the run on a non-match", () => {
    const t = new StillnessTracker();
    t.observe("camA", true, 0);
    t.observe("camA", false, 15_000);
    t.observe("camA", true, 20_000);
    expect(t.isStill("camA", 30_000, 30)).toBe(false);
    expect(t.isStill("camA", 50_000, 30)).toBe(true);
  });

  it("is never still for an unknown source", () => {
    expect(new StillnessTracker().isStill("camA", 100_000, 30)).toBe(false);
  });

  it("tracks sources independently", () => {
    const t = new StillnessTracker();
    t.observe("camA", true, 0);
    t.observe("camB", true, 20_000);
    expect(t.isStill("camA", 30_000, 30)).toBe(true);
    expect(t.isStill("camB", 30_000, 30)).toBe(false);
  });

  it("forgets a source on reset", () => {
    const t = new StillnessTracker();
    t.observe("camA", true, 0);
    t.reset("camA");
    expect(t.isStill("camA", 60_000, 30)).toBe(false);
  });
});
