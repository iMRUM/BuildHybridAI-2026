import { describe, expect, it } from "vitest";
import { BUILTINS } from "../../rules/builtins";
import type { Rule } from "../../rules/model";
import { Timestamp } from "firebase/firestore";
import { ALERT_WINDOW_MS, CHECK_STALE_MS, cooldownLeft, coolingEvent, decisionWords, leadEvent, tileVerdict } from "./verdict";
import { whereBadge } from "./where";
import type { HubDecision, HubOutcome } from "./routerPort";
import { cv, event, rule } from "./fixtures.test-util";
import { alarmFor } from "./hubState";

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
  describe("an open critical alert (P43)", () => {
    const open = (p: Partial<Parameters<typeof event>[0]> = {}) =>
      event({ sourceId: "s1", ruleName: "Unattended fire", ack: null, severity: "critical", ...p });
    it("wins over a newer no-match decision", () => {
      const v = tileVerdict(src, [d({ outcome: "no-match", at: 300 })], [open()], rules);
      expect(v).toMatchObject({ tone: "critical", text: "⚠ Unattended fire" });
    });
    it("acknowledged: falls back to the router verdict", () => {
      const v = tileVerdict(src, [d({ outcome: "no-match", at: 300 })], [open({ ack: { by: "u1", at: null, kind: "seen" } as never })], rules);
      expect(v).toMatchObject({ text: "✓ Nothing to report", tone: "ok" });
    });
    it("dismissed by the cloud: falls back to the router verdict", () => {
      const v = tileVerdict(src, [d({ outcome: "no-match", at: 300 })], [open({ status: "dismissed" })], rules);
      expect(v).toMatchObject({ text: "✓ Nothing to report" });
    });
    it("an open warning leads over a newer no-match (P103)", () => {
      const v = tileVerdict(src, [d({ outcome: "no-match", at: 300 })], [open({ severity: "warning" })], rules);
      expect(v).toMatchObject({ text: "⚠ Unattended fire", tone: "warning" });
    });
    it("another source's alert does not override", () => {
      const v = tileVerdict(src, [d({ outcome: "no-match", at: 300 })], [open({ sourceId: "s2" })], rules);
      expect(v).toMatchObject({ text: "✓ Nothing to report" });
    });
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
  it("skipped event (cap or pause) is badged on-device (P62)", () => {
    expect(tileVerdict(src, null, [event({ cloud: null, status: "confirmed", cloudSkipped: "limit" })], rules)).toMatchObject({ badge: "on-device" });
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

  it("a heartbeat no-match keeps an earlier built-in audio warning (P77)", () => {
    const all = new Map(BUILTINS.map((b) => [b.id, b]));
    const v = tileVerdict(
      src,
      [
        d({ at: 300, kind: "audio", where: "cloud", outcome: "no-match", ruleIds: ["birdsong"], trigger: "heartbeat" }),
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

describe("tileVerdict at the cloud cap and when paused (P58)", () => {
  const confirm = (reason?: string) => d({ kind: "confirm", where: "cloud", outcome: "undecided", latencyMs: null, ...(reason ? { reason } : {}) });
  const audio = (reason?: string) => d({ kind: "audio", where: "cloud", outcome: "skipped", latencyMs: null, ...(reason ? { reason } : {}) });
  const vision = (reason?: string) => d({ kind: "vision", where: "cloud", outcome: "capped", ruleIds: [], latencyMs: null, ...(reason ? { reason } : {}) });

  it("a confirm skipped at the cap names the limit", () => {
    expect(tileVerdict(src, [confirm("daily cloud cap")], [], rules)).toMatchObject({
      text: "Cloud limit reached, alert sent on-device",
      tone: "warning",
      badge: "on-device",
    });
  });
  it("a confirm skipped while paused says paused", () => {
    expect(tileVerdict(src, [confirm("cloud paused")], [], rules)).toMatchObject({
      text: "Cloud AI paused, alert sent on-device",
      tone: "warning",
      badge: "on-device",
    });
  });
  it("a capped or paused confirm never shows the cloud-didn't-answer badge (P63)", () => {
    for (const reason of ["daily cloud cap", "cloud paused"]) {
      const v = tileVerdict(src, [confirm(reason)], [], rules);
      expect(v.badge).toBe("on-device");
      expect(whereBadge(v.badge!).label).toBe("On this laptop");
    }
  });
  it("an undecided confirm with an unrelated reason keeps cloud ? (P63)", () => {
    expect(tileVerdict(src, [confirm("timeout")], [], rules)).toMatchObject({ text: "Cloud didn't answer", badge: "cloud ?" });
  });
  it("a dismissed or confirmed confirm with a stop reason keeps its cloud badge (P63)", () => {
    const c = (outcome: HubOutcome) => d({ kind: "confirm", where: "cloud", outcome, reason: "daily cloud cap" });
    expect(tileVerdict(src, [c("dismissed")], [], rules)).toMatchObject({ badge: "cloud ✗" });
    expect(tileVerdict(src, [c("confirmed")], [], rules)).toMatchObject({ badge: "cloud ✓" });
  });
  it("an undecided confirm with no reason still says the cloud didn't answer, badge cloud ?", () => {
    expect(tileVerdict(src, [confirm()], [], rules)).toMatchObject({ text: "Cloud didn't answer", tone: "warning", badge: "cloud ?" });
  });
  it("an audio check skipped at the cap or while paused names it", () => {
    // No badge: "Sound checked in the cloud" would contradict "sound not checked".
    expect(tileVerdict(src, [audio("daily cloud cap")], [], rules)).toMatchObject({
      text: "Cloud limit reached, sound not checked",
      tone: "warning",
      badge: null,
    });
    expect(tileVerdict(src, [audio("cloud paused")], [], rules)).toMatchObject({ text: "Cloud AI paused, sound not checked", badge: null });
  });
  it("a cloud vision frame refused at the cap or while paused names it", () => {
    expect(tileVerdict(src, [vision("daily cloud cap")], [], rules)).toMatchObject({
      text: "Cloud limit reached, camera not checked",
      tone: "warning",
      badge: null,
    });
    expect(tileVerdict(src, [vision("cloud paused")], [], rules)).toMatchObject({ text: "Cloud AI paused, camera not checked", badge: null });
  });
  it("a newer verdict wins over an older cap", () => {
    const v = tileVerdict(src, [d({ at: 200 }), vision("daily cloud cap")], [], rules);
    expect(v).toMatchObject({ text: "✓ Nothing to report", at: 200 });
  });
  it("a newer verdict wins over an older capped confirm", () => {
    const v = tileVerdict(src, [d({ at: 200 }), confirm("daily cloud cap")], [], rules);
    expect(v).toMatchObject({ text: "✓ Nothing to report", at: 200, badge: "on-device" });
  });
  it("skipped or capped with no stop reason stays ignored (the 10 s vision interval)", () => {
    const v = tileVerdict(src, [vision(), audio(), d({ at: 50 })], [], rules);
    expect(v).toMatchObject({ text: "✓ Nothing to report", at: 50 });
  });
});

describe("decisionWords (P66, P78: plain words)", () => {
  const confirm = (reason?: string) => d({ kind: "confirm", where: "cloud", outcome: "undecided", latencyMs: null, ...(reason ? { reason } : {}) });
  const audio = (reason?: string) => d({ kind: "audio", where: "cloud", outcome: "skipped", latencyMs: null, ...(reason ? { reason } : {}) });
  const vision = (reason?: string) => d({ kind: "vision", where: "cloud", outcome: "capped", ruleIds: [], latencyMs: null, ...(reason ? { reason } : {}) });
  const names = new Map([["r1", rule({ name: "Cat on the counter" })]]);

  it("capped confirm: decided on this laptop, names the limit", () => {
    expect(decisionWords(confirm("daily cloud cap"))).toMatchObject({ where: "device", whereLabel: "This laptop", result: "Cloud limit reached" });
  });
  it("paused confirm names the pause", () => {
    expect(decisionWords(confirm("cloud paused"))).toMatchObject({ where: "device", whereLabel: "This laptop", result: "Cloud AI paused" });
  });
  it("capped vision: not sent, names the limit", () => {
    expect(decisionWords(vision("daily cloud cap"))).toMatchObject({ where: "none", whereLabel: "Not sent", result: "Cloud limit reached" });
  });
  it("spacing-held vision: not sent, held back (P80)", () => {
    expect(decisionWords(vision())).toMatchObject({ where: "none", whereLabel: "Not sent", result: "Held back (one frame per 10 s)" });
  });
  it("a vision frame that was not sent never says it was checked in the cloud (P80)", () => {
    for (const reason of [undefined, "daily cloud cap", "cloud paused"]) expect(decisionWords(vision(reason)).what).toBe("Frame for a cloud check");
  });
  it("paused audio: not sent, names the pause", () => {
    expect(decisionWords(audio("cloud paused"))).toMatchObject({ where: "none", whereLabel: "Not sent", result: "Cloud AI paused" });
  });
  it("genuine failure: cloud couldn't decide", () => {
    expect(decisionWords(confirm("timeout"))).toMatchObject({ where: "cloud", whereLabel: "Cloud", result: "Cloud couldn't decide" });
  });
  it.each([
    ["frame-check", "Checked a frame"],
    ["confirm", "Double-checked an alert"],
    ["audio", "Listened to a sound"],
    ["vision", "Checked a frame in the cloud"],
    ["snapshot", "Sent a snapshot to phones"],
    ["clip", "Sent a clip"],
  ] as const)("%s reads as %s", (kind, what) => {
    expect(decisionWords(d({ kind })).what).toBe(what);
  });
  it.each([
    ["no-match", "Nothing seen"],
    ["dismissed", "Cloud said no — false alarm avoided"],
    ["failed", "Check failed"],
    ["dropped", "Skipped (busy)"],
    ["paused", "Paused"],
    ["cooldown", "Cooling down"],
    ["no-rule", "No rule for this camera"],
    ["attended", "Someone was there"],
    ["yielded", "Left to another check"],
    ["rejected", "Not a real alarm"],
  ] as const)("%s reads as %s", (outcome, result) => {
    expect(decisionWords(d({ outcome })).result).toBe(result);
  });
  it("a match or confirmation names the rule", () => {
    expect(decisionWords(d({ outcome: "match" }), names).result).toBe("Cat on the counter");
    expect(decisionWords(d({ outcome: "confirmed", where: "cloud" }), names).result).toBe("Cat on the counter");
    expect(decisionWords(d({ outcome: "match", ruleIds: ["zz"] }), names).result).toBe("Rule matched");
  });
  it("never shows a raw code", () => {
    const all = (["match", "no-match", "confirmed", "dismissed", "undecided", "failed", "dropped", "paused", "capped", "cooldown", "no-rule", "attended", "yielded", "rejected", "skipped"] as HubOutcome[]).map(
      (outcome) => decisionWords(d({ outcome }), names),
    );
    for (const w of all) expect(`${w.what} ${w.result}`).not.toMatch(/frame-check|no-match|no-rule|-/);
  });
});

describe("a match held while its rule cools (P99)", () => {
  const cat = rule({ id: "cat", name: "Cat on the kitchen counter", severity: "info", cooldownSec: 120 });
  const withCat = new Map([...rules, ["cat", cat]]);
  const ev = (p: Partial<Parameters<typeof event>[0]> = {}) =>
    event({ ruleId: "cat", ruleName: "Cat on the kitchen counter", severity: "info", status: "confirmed", createdAt: Timestamp.fromMillis(100_000), ...p });
  // A later frame asked about the cat and Nano said no (seen live: a miss with the cat still there).
  const no = [d({ ruleIds: ["cat"], outcome: "no-match", at: 110_000 })];

  it("a no-match during the cooldown keeps the match", () => {
    expect(tileVerdict(src, no, [ev()], withCat, 150_000)).toMatchObject({ text: "⚠ Cat on the kitchen counter", tone: "ok", at: 100_000 });
  });
  it("past the cooldown the newest check decides", () => {
    expect(tileVerdict(src, no, [ev()], withCat, 221_000)).toMatchObject({ text: "✓ Nothing to report", at: 110_000 });
  });
  it("without now there is no hold", () => {
    expect(tileVerdict(src, no, [ev()], withCat)).toMatchObject({ text: "✓ Nothing to report" });
  });
  it("an answered or dismissed alert is not held", () => {
    const acked = ev({ ack: { by: "u", at: {} as Timestamp, kind: "seen" } });
    expect(tileVerdict(src, no, [acked], withCat, 150_000)).toMatchObject({ text: "✓ Nothing to report" });
    expect(tileVerdict(src, no, [ev({ status: "dismissed" })], withCat, 150_000)).toMatchObject({ text: "✓ Nothing to report" });
  });
  it("an event with no time yet, or for a deleted rule, is not held", () => {
    expect(tileVerdict(src, no, [ev({ createdAt: null })], withCat, 150_000)).toMatchObject({ text: "✓ Nothing to report" });
    expect(tileVerdict(src, no, [ev({ ruleId: "gone" })], withCat, 150_000)).toMatchObject({ text: "✓ Nothing to report" });
  });
  it("coolingEvent finds the source's cooling event only", () => {
    const e = ev();
    expect(coolingEvent("s1", [e], withCat, 150_000)).toBe(e);
    expect(coolingEvent("s2", [e], withCat, 150_000)).toBeUndefined();
  });
});


describe("what leads the card (P103)", () => {
  const cat = rule({ id: "cat", name: "Cat on the kitchen counter", severity: "info", cooldownSec: 120 });
  const withCat = new Map([...rules, ["cat", cat]]);
  const newer = [d({ at: 300 })];
  it("a pending cloud-vision event reads Checking", () => {
    const e = event({ status: "pending", device: null, modality: "visual" });
    expect(tileVerdict(src, newer, [e], rules).text).toBe("Checking in the cloud…");
  });
  it("a pending event with no server time leads", () => {
    expect(tileVerdict(src, newer, [event({ status: "pending", createdAt: null })], rules).text).toBe("Checking in the cloud…");
  });
  it("an old open fire alarm is not hidden by a newer pending check", () => {
    const events = [
      event({ id: "p", status: "pending", severity: "warning", ruleName: "Cat" }),
      event({ id: "f", severity: "critical", ruleName: "Unattended fire", status: "confirmed" }),
    ];
    expect(tileVerdict(src, newer, events, rules)).toMatchObject({ text: "⚠ Unattended fire", tone: "critical" });
  });
  it("an old stuck pending loses to a newer cooling match", () => {
    const match = event({ ruleId: "cat", ruleName: "Cat on the kitchen counter", severity: "info", createdAt: Timestamp.fromMillis(100_000) });
    const stuck = event({ id: "stuck", status: "pending", severity: "warning", ruleName: "Stuck", createdAt: Timestamp.fromMillis(50_000) });
    expect(tileVerdict(src, newer, [match, stuck], withCat, 150_000)).toMatchObject({ text: "⚠ Cat on the kitchen counter" });
  });
  it("an answered pending event does not lead", () => {
    const e = event({ status: "pending", ack: { by: "u", at: {} as Timestamp, kind: "seen" } });
    expect(tileVerdict(src, newer, [e], rules).text).toBe("✓ Nothing to report");
  });
  it("disconnected: an open warning leads over a newer info event", () => {
    const events = [event({ id: "i", severity: "info", ruleName: "Cat" }), event({ id: "w", severity: "warning", ruleName: "Door" })];
    expect(tileVerdict(src, null, events, rules).text).toBe("⚠ Door");
  });
  it("the card leads with the alarm the tile's answer buttons answer (final review)", () => {
    const fireOpen = event({ id: "old", ruleName: "Unattended fire", createdAt: Timestamp.fromMillis(100_000) });
    const fallPending = event({ id: "new", ruleName: "Person fallen", status: "pending", createdAt: Timestamp.fromMillis(200_000) });
    const events = [fallPending, fireOpen];
    expect(leadEvent("s1", events, rules)).toBe(alarmFor("s1", events));
    // P110: a pending critical is not an alarm yet, so the confirmed fire leads and the buttons answer it.
    expect(leadEvent("s1", events, rules)?.id).toBe("old");
    expect(tileVerdict(src, newer, events, rules)).toMatchObject({ text: "⚠ Unattended fire", tone: "critical" });
  });
  it("leadEvent ignores other sources", () => {
    expect(leadEvent("s2", [event({ status: "pending" }), event({ id: "w", severity: "warning" })], rules)).toBeUndefined();
  });
});

describe("a pending alarm and an old warning (P110)", () => {
  const NOW = 10_000_000;
  const newer = [d({ at: 300 })];
  const warnRule = (cooldownSec: number) => new Map([["r1", rule({ severity: "warning", cooldownSec })]]);
  it("a pending critical reads Checking in amber", () => {
    expect(tileVerdict(src, newer, [event({ status: "pending" })], rules)).toMatchObject({ text: "Checking in the cloud…", tone: "warning" });
  });
  it("a pending critical leads over a newer open warning (P43)", () => {
    const events = [
      event({ id: "w", severity: "warning", ruleName: "Door", createdAt: Timestamp.fromMillis(200_000) }),
      event({ id: "p", status: "pending", createdAt: Timestamp.fromMillis(100_000) }),
    ];
    expect(leadEvent("s1", events, rules)?.id).toBe("p");
  });
  it("an open warning leaves the card after the window", () => {
    const w = (ms: number) => event({ id: "w", severity: "warning", ruleName: "Door", createdAt: Timestamp.fromMillis(ms) });
    expect(leadEvent("s1", [w(NOW - ALERT_WINDOW_MS - 1)], warnRule(0), NOW)).toBeUndefined();
    expect(leadEvent("s1", [w(NOW - ALERT_WINDOW_MS + 1000)], warnRule(0), NOW)?.id).toBe("w");
    expect(tileVerdict(src, newer, [w(NOW - ALERT_WINDOW_MS - 1)], warnRule(0), NOW).text).not.toBe("⚠ Door");
  });
  it("a critical alarm never leaves the card", () => {
    const old = event({ createdAt: Timestamp.fromMillis(NOW - 6 * ALERT_WINDOW_MS) });
    expect(leadEvent("s1", [old], rules, NOW)).toBe(old);
  });
  it("a check stuck past CHECK_STALE_MS reads as the alarm, red (final review)", () => {
    const stuck = event({ status: "pending", createdAt: Timestamp.fromMillis(NOW - CHECK_STALE_MS - 1) });
    expect(tileVerdict(src, newer, [stuck], rules, NOW)).toMatchObject({ text: "⚠ Unattended fire", tone: "critical" });
    expect(tileVerdict(src, newer, [stuck], rules)).toMatchObject({ text: "Checking in the cloud…", tone: "warning" });
  });
  it("disconnected, no now: an old open warning still leads (no window)", () => {
    const w = event({ id: "w", severity: "warning", ruleName: "Door", createdAt: Timestamp.fromMillis(1) });
    expect(leadEvent("s1", [w], warnRule(0))?.id).toBe("w");
  });
  it("a cooling warning past the window still holds (P99)", () => {
    const w = event({ id: "w", severity: "warning", createdAt: Timestamp.fromMillis(NOW - ALERT_WINDOW_MS - 1) });
    expect(leadEvent("s1", [w], warnRule(3600), NOW)?.id).toBe("w");
  });
});

describe("cooldownLeft (P106)", () => {
  const cat = rule({ id: "cat", name: "Cat on the kitchen counter", severity: "info", cooldownSec: 120 });
  const withCat = new Map([...rules, ["cat", cat], ["zero", rule({ id: "zero", cooldownSec: 0 })]]);
  const ev = (p: Partial<Parameters<typeof event>[0]> = {}) =>
    event({ ruleId: "cat", ruleName: "Cat on the kitchen counter", severity: "info", createdAt: Timestamp.fromMillis(100_000), ...p });

  it("seconds left while cooling, rounded up", () => {
    expect(cooldownLeft("s1", "cat", [ev()], withCat, 150_000)).toBe(70);
    expect(cooldownLeft("s1", "cat", [ev()], withCat, 150_500)).toBe(70);
  });
  it("null once the cooldown has ended", () => {
    expect(cooldownLeft("s1", "cat", [ev()], withCat, 220_000)).toBeNull();
    expect(cooldownLeft("s1", "cat", [ev()], withCat, 230_000)).toBeNull();
  });
  it("an answered or dismissed event still cools (the gate does)", () => {
    expect(cooldownLeft("s1", "cat", [ev({ ack: { by: "u", at: {} as Timestamp, kind: "seen" } })], withCat, 150_000)).toBe(70);
    expect(cooldownLeft("s1", "cat", [ev({ status: "dismissed" })], withCat, 150_000)).toBe(70);
  });
  it("null for a rule that never fired here", () => {
    expect(cooldownLeft("s1", "cat", [], withCat, 150_000)).toBeNull();
    expect(cooldownLeft("s1", "cat", [ev({ ruleId: "r1" })], withCat, 150_000)).toBeNull();
    expect(cooldownLeft("s1", "cat", [ev({ sourceId: "s2" })], withCat, 150_000)).toBeNull();
  });
  it("the newest event decides", () => {
    const events = [ev({ id: "new", createdAt: Timestamp.fromMillis(140_000) }), ev({ id: "old" })];
    expect(cooldownLeft("s1", "cat", events, withCat, 150_000)).toBe(110);
  });
  it("rounds up to the hub's 5 s tick, so the last seconds never sit at 1 s (critique P2)", () => {
    expect(cooldownLeft("s1", "cat", [ev()], withCat, 151_000)).toBe(70); // 69 s left
    expect(cooldownLeft("s1", "cat", [ev()], withCat, 217_000)).toBe(5); // 3 s left
  });
  it("never more than the rule's cooldown: a server clock ahead of this laptop cannot count up (critique P1)", () => {
    expect(cooldownLeft("s1", "cat", [ev({ createdAt: Timestamp.fromMillis(103_000) })], withCat, 100_000)).toBe(120);
    const odd = new Map([["odd", rule({ id: "odd", cooldownSec: 7 })]]);
    expect(cooldownLeft("s1", "odd", [ev({ ruleId: "odd" })], odd, 100_000)).toBe(7);
  });
  it("a rule with no cooldown never counts down, even when now is a tick behind the event (final review I1)", () => {
    expect(cooldownLeft("s1", "zero", [ev({ ruleId: "zero" })], withCat, 97_000)).toBeNull();
  });
  it("null with no time yet, an unknown rule, or no cooldown", () => {
    expect(cooldownLeft("s1", "cat", [ev({ createdAt: null })], withCat, 150_000)).toBeNull();
    expect(cooldownLeft("s1", "gone", [ev({ ruleId: "gone" })], withCat, 150_000)).toBeNull();
    expect(cooldownLeft("s1", "zero", [ev({ ruleId: "zero" })], withCat, 100_000)).toBeNull();
  });
});
