import { describe, expect, it } from "vitest";
import { tileVerdict } from "./verdict";
import type { HubDecision, HubOutcome } from "./routerPort";
import { cv, event, rule } from "./fixtures.test-util";

const src = { id: "s1", name: "Kitchen cam", room: "Kitchen" };
const rules = new Map([["r1", rule({ severity: "critical", confirmInCloud: true })]]);
const d = (p: Partial<HubDecision>): HubDecision => ({
  at: 100,
  where: "device",
  kind: "frame-check",
  sourceId: "s1",
  sourceName: "Kitchen cam",
  room: "Kitchen",
  ruleIds: ["r1"],
  outcome: "no-match",
  latencyMs: 5000,
  framesSent: 0,
  ...p,
});

describe("tileVerdict", () => {
  it("nothing yet", () => {
    expect(tileVerdict(src, null, [], rules)).toMatchObject({ text: "No checks yet", tone: "muted", badge: null });
  });
  it("router no-match → nothing to report, on-device", () => {
    expect(tileVerdict(src, [d({})], [], rules)).toMatchObject({ text: "✓ Nothing to report", tone: "ok", badge: "on-device", at: 100 });
  });
  it("housekeeping outcomes never overwrite the verdict", () => {
    const v = tileVerdict(src, [d({ outcome: "paused", at: 200 }), d({ outcome: "match", at: 100 })], [], rules);
    expect(v).toMatchObject({ tone: "critical", at: 100, text: "⚠ Unattended fire" });
  });
  it("failed after no-match keeps no-match and flags the failure", () => {
    const v = tileVerdict(src, [d({ outcome: "failed", at: 200 }), d({ outcome: "no-match", at: 100 })], [], rules);
    expect(v).toMatchObject({ text: "✓ Nothing to report", lastCheckFailed: true });
  });
  it("unknown outcome is ignored", () => {
    const v = tileVerdict(src, [d({ outcome: "weird" as HubOutcome, at: 200 }), d({ at: 100 })], [], rules);
    expect(v.at).toBe(100);
  });
  it("matches by name + room when sourceId is absent", () => {
    const v = tileVerdict(
      src,
      [d({ sourceId: undefined, room: "Garage", at: 300, outcome: "match" }), d({ sourceId: undefined, at: 100 })],
      [],
      rules,
    );
    expect(v).toMatchObject({ text: "✓ Nothing to report", at: 100 });
  });
  it("cloud badges", () => {
    expect(tileVerdict(src, [d({ where: "cloud", kind: "confirm", outcome: "dismissed" })], [], rules)).toMatchObject({ badge: "cloud ✗" });
    expect(tileVerdict(src, [d({ where: "cloud", kind: "confirm", outcome: "confirmed" })], [], rules)).toMatchObject({ badge: "cloud ✓" });
    expect(tileVerdict(src, [d({ where: "cloud", kind: "vision", outcome: "no-match" })], [], rules)).toMatchObject({ badge: "cloud vision" });
    expect(tileVerdict(src, [d({ where: "cloud", kind: "audio", outcome: "match" })], [], rules)).toMatchObject({ badge: "audio · cloud" });
  });
  it("disconnected: newest event for the source", () => {
    const v = tileVerdict(src, null, [event({ cloud: cv(true) }), event({ id: "old", ruleName: "Old" })], rules);
    expect(v).toMatchObject({ text: "⚠ Unattended fire", tone: "critical", badge: "cloud ✓" });
  });
  it("disconnected: events of other sources ignored", () => {
    expect(tileVerdict(src, null, [event({ sourceId: "s2" })], rules).text).toBe("No checks yet");
  });
  it("dismissed event", () => {
    const v = tileVerdict(src, null, [event({ cloud: cv(false), status: "dismissed" })], rules);
    expect(v).toMatchObject({ text: "Cloud said no — false alarm avoided", tone: "muted", badge: "cloud ✗" });
  });
  it("fail-open event is not badged on-device (frames did leave the home)", () => {
    expect(tileVerdict(src, null, [event({ cloud: null, status: "confirmed" })], rules)).toMatchObject({ badge: "cloud ?" });
  });
  it("pending event", () => {
    expect(tileVerdict(src, null, [event({ status: "pending" })], rules).text).toBe("Checking in the cloud…");
  });
});
