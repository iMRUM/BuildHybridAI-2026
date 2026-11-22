import { describe, expect, it } from "vitest";
import { HeartbeatScheduler } from "./heartbeat";

describe("HeartbeatScheduler", () => {
  it("is due every 30 s when quiet", () => {
    const h = new HeartbeatScheduler(0);
    expect(h.due(29_999)).toBe(false);
    expect(h.due(30_000)).toBe(true);
    h.noteEmitted(30_000);
    expect(h.nextDueAt(30_000)).toBe(60_000);
  });

  it("shortens to 20 s after activity", () => {
    const h = new HeartbeatScheduler(0);
    h.noteEmitted(30_000);
    h.noteActivity(35_000);
    expect(h.nextDueAt(35_000)).toBe(50_000);
  });

  it("returns to 30 s once activity is older than the active window", () => {
    const h = new HeartbeatScheduler(0);
    h.noteActivity(0);
    h.noteEmitted(0);
    expect(h.nextDueAt(200_000)).toBe(30_000);
    expect(h.due(200_000)).toBe(true);
  });

  it("a forced heartbeat resets the timer without counting as activity", () => {
    const h = new HeartbeatScheduler(0);
    h.noteEmitted(10_000); // forced
    expect(h.nextDueAt(10_000)).toBe(40_000);
  });
});
