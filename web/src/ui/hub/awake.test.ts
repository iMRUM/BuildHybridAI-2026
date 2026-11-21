import { describe, expect, it } from "vitest";
import { awakeSourceId } from "./awake";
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
