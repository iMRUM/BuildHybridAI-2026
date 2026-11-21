import { describe, expect, it } from "vitest";
import { awakeSourceId, holdAwake } from "./awake";
import type { HubDecision } from "./routerPort";

const now = 1_000_000;
const sources = [
  { id: "s1", name: "Kitchen cam", room: "Kitchen" },
  { id: "s2", name: "Hall cam", room: "Hall" },
];
const d = (p: Partial<HubDecision>): HubDecision => ({
  at: now - 1000,
  where: "device",
  kind: "frame-check",
  sourceName: "Hall cam",
  room: "Hall",
  ruleIds: [],
  outcome: "no-match",
  latencyMs: 100,
  framesSent: 0,
  ...p,
});
const none = new Set<string>();

describe("awakeSourceId", () => {
  it("picks the source of the newest device decision within 10 s", () => {
    expect(awakeSourceId([d({ sourceId: "s2", at: now - 3000 })], sources, none, now)).toBe("s2");
  });
  it("falls back to name + room when sourceId is missing", () => {
    expect(awakeSourceId([d({ sourceName: "Kitchen cam", room: "Kitchen" })], sources, none, now)).toBe("s1");
  });
  it("null when the newest device decision is older than 10 s", () => {
    expect(awakeSourceId([d({ sourceId: "s2", at: now - 11_000 })], sources, none, now)).toBeNull();
  });
  it("ignores cloud decisions", () => {
    const recent = [d({ where: "cloud", kind: "confirm", sourceId: "s1", at: now - 500 }), d({ sourceId: "s2", at: now - 2000 })];
    expect(awakeSourceId(recent, sources, none, now)).toBe("s2");
  });
  it("never the alarming tile", () => {
    expect(awakeSourceId([d({ sourceId: "s1" })], sources, new Set(["s1"]), now)).toBeNull();
  });
  it("skips an alarming tile to the next newest device decision", () => {
    const recent = [d({ sourceId: "s1", at: now - 500 }), d({ sourceId: "s2", at: now - 2000 })];
    expect(awakeSourceId(recent, sources, new Set(["s1"]), now)).toBe("s2");
  });
  it("null for null recent", () => {
    expect(awakeSourceId(null, sources, none, now)).toBeNull();
  });
});

describe("holdAwake", () => {
  const live = new Set(["s1", "s2"]);
  const calm = new Set<string>();
  it("starts holding the first candidate", () => {
    expect(holdAwake(null, "s1", live, calm, now)).toEqual({ id: "s1", since: now });
  });
  it("keeps the current tile for one full 6 s breath even when another tile checks", () => {
    expect(holdAwake({ id: "s1", since: now - 3000 }, "s2", live, calm, now)).toEqual({ id: "s1", since: now - 3000 });
  });
  it("moves on after 6 s", () => {
    expect(holdAwake({ id: "s1", since: now - 6000 }, "s2", live, calm, now)).toEqual({ id: "s2", since: now });
  });
  it("lets go at once when the held tile starts alarming or stops being live", () => {
    expect(holdAwake({ id: "s1", since: now - 1000 }, "s2", live, new Set(["s1"]), now)).toEqual({ id: "s2", since: now });
    expect(holdAwake({ id: "s1", since: now - 1000 }, null, new Set(["s2"]), calm, now)).toBeNull();
  });
  it("holds through a quiet moment, then goes dark when nothing is checking", () => {
    expect(holdAwake({ id: "s1", since: now - 2000 }, null, live, calm, now)).toEqual({ id: "s1", since: now - 2000 });
    expect(holdAwake({ id: "s1", since: now - 7000 }, null, live, calm, now)).toBeNull();
  });
});
