import { describe, expect, it } from "vitest";
import { BUILTINS } from "../../rules/builtins";
import type { Rule } from "../../rules/model";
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

describe("tileVerdict: the rule the router decided (P23)", () => {
  const builtins = new Map<string, Rule>(BUILTINS.map((r) => [r.id, r]));
  const asked = ["unattended-fire", "fire-attended", "person-fallen"];
  const match = (decidedRuleIds: string[]) => [d({ outcome: "match", ruleIds: asked, decidedRuleIds })];

  it("start floor: shows the attended fire rule the router decided", () => {
    const v = tileVerdict(src, match(["fire-attended"]), [], builtins);
    expect(v).toMatchObject({ text: "⚠ Fire or smoke (people present)", tone: "warning", badge: "on-device" });
    expect(v.text).not.toContain("Unattended");
  });
  it("fall match on a fire camera with nothing decided shows Watching…", () => {
    expect(tileVerdict(src, match([]), [], builtins)).toMatchObject({ text: "Watching…", tone: "muted", badge: "on-device" });
  });
  it("a cooldown-held match does not override the cloud's dismissal", () => {
    const v = tileVerdict(
      src,
      [
        d({ at: 300, outcome: "match", ruleIds: asked, decidedRuleIds: ["person-fallen"], heldRuleIds: ["person-fallen"] }),
        d({ at: 200, where: "cloud", kind: "confirm", outcome: "dismissed", ruleIds: ["person-fallen"] }),
        d({ at: 100, outcome: "match", ruleIds: asked, decidedRuleIds: ["person-fallen"] }),
      ],
      [],
      builtins,
    );
    expect(v).toMatchObject({ text: "Cloud said no — false alarm avoided", at: 200 });
  });
  it("an audio no-match that left a cooling rule out keeps the earlier verdict (P57)", () => {
    const all = new Map(BUILTINS.map((b) => [b.id, b]));
    const v = tileVerdict(
      src,
      [
        d({ at: 300, kind: "audio", where: "cloud", outcome: "no-match", ruleIds: ["smoke-alarm"], heldRuleIds: ["baby-crying"] }),
        d({ at: 100, kind: "audio", where: "cloud", outcome: "match", ruleIds: ["smoke-alarm", "baby-crying"], decidedRuleIds: ["baby-crying"] }),
      ],
      [],
      all,
    );
    expect(v).toMatchObject({ text: "⚠ Baby crying", at: 100 });
  });

  it("a capped audio ask that left a cooling rule out never sets the verdict (P57)", () => {
    const all = new Map(BUILTINS.map((b) => [b.id, b]));
    const v = tileVerdict(
      src,
      [d({ at: 300, kind: "audio", where: "cloud", outcome: "skipped", reason: "daily cloud cap", ruleIds: ["smoke-alarm"], heldRuleIds: ["baby-crying"] })],
      [],
      all,
    );
    expect(v).toMatchObject({ text: "No checks yet" });
  });

  it("an audio match on the asked rule still wins while another rule cools (P57)", () => {
    const all = new Map(BUILTINS.map((b) => [b.id, b]));
    const v = tileVerdict(
      src,
      [d({ at: 300, kind: "audio", where: "cloud", outcome: "match", ruleIds: ["smoke-alarm"], decidedRuleIds: ["smoke-alarm"], heldRuleIds: ["baby-crying"] })],
      [],
      all,
    );
    expect(v).toMatchObject({ text: "⚠ Smoke alarm beeping", at: 300 });
  });

  it("a cooldown-held match with nothing older in the log still names its rule", () => {
    const v = tileVerdict(src, [d({ outcome: "match", ruleIds: asked, decidedRuleIds: ["fire-attended"], heldRuleIds: ["fire-attended"] })], [], builtins);
    expect(v.text).toBe("⚠ Fire or smoke (people present)");
  });
  it("decided unattended fire shows the critical alarm", () => {
    expect(tileVerdict(src, match(["unattended-fire"]), [], builtins)).toMatchObject({ text: "⚠ Unattended fire", tone: "critical" });
  });
  it("a snapshot decision never changes the tile verdict", () => {
    const v = tileVerdict(
      src,
      [
        d({ where: "cloud", kind: "snapshot", outcome: "confirmed", at: 300, framesSent: 1, latencyMs: null }),
        d({ where: "cloud", kind: "snapshot", outcome: "error", at: 200, latencyMs: null, reason: "snapshot: x" }),
        d({ at: 100 }),
      ],
      [],
      rules,
    );
    expect(v).toMatchObject({ text: "✓ Nothing to report", lastCheckFailed: false, at: 100 });
  });
});
