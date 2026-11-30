import { describe, expect, it } from "vitest";
import { Timestamp } from "firebase/firestore";
import { BUILTINS } from "../../rules/builtins";
import type { CustomRule, EventDoc, Rule, Source } from "../../rules/model";
import { cardBadges, rulesForSource, type HubBadgeState } from "./badges";
import type { HubDecision } from "./routerPort";
import { tileVerdict } from "./verdict";
import type { HubSourceView } from "./useHubSources";

const builtin = (id: string) => BUILTINS.find((b) => b.id === id)!;
const fire = builtin("unattended-fire"); // critical, visual
const fall = builtin("person-fallen"); // critical, visual
const baby = builtin("baby-crying"); // audio
const cat: CustomRule = {
  id: "cat",
  kind: "custom",
  name: "Cat on the kitchen counter",
  label: "Cat on counter",
  modality: "visual",
  detect: "a cat on the kitchen counter",
  sources: ["cam"],
  severity: "info",
  actions: [{ type: "push" }],
  cooldownSec: 30,
  confirmInCloud: false,
  enabled: true,
};
const off = (r: Rule): Rule => ({ ...r, enabled: false });

const camSrc: Source = { id: "cam", name: "Kitchen camera", room: "Kitchen", kind: "file", modalities: ["video"] };
const micSrc: Source = { id: "mic", name: "Nursery mic", room: "Nursery", kind: "local", modalities: ["audio"] };

type View = Pick<HubSourceView, "source" | "status" | "error">;
const view = (source: Source, over: Partial<View> = {}): View => ({ source: source as HubSourceView["source"], status: "live", error: null, ...over });

const hub = (over: Partial<HubBadgeState> = {}): HubBadgeState => ({ videoPaused: false, connected: true, cloudStop: null, visionStop: null, ...over });

let t = 1_000;
const dec = (over: Partial<HubDecision>): HubDecision => ({
  at: (t += 1000),
  where: "device",
  kind: "frame-check",
  sourceId: "cam",
  sourceName: "Kitchen camera",
  room: "Kitchen",
  ruleIds: ["unattended-fire", "cat"],
  outcome: "no-match",
  latencyMs: 10,
  framesSent: 0,
  ...over,
});
const ev = (over: Partial<EventDoc>): EventDoc =>
  ({
    id: "e1",
    ruleId: "cat",
    ruleName: "Cat on the kitchen counter",
    ruleKind: "custom",
    severity: "warning",
    modality: "visual",
    sourceId: "cam",
    sourceName: "Kitchen camera",
    room: "Kitchen",
    device: null,
    cloud: null,
    status: "confirmed",
    alertText: null,
    actions: [],
    unattended: null,
    snapshotPath: null,
    clipPath: null,
    createdAt: { toMillis: () => 5_000 } as Timestamp,
    ack: null,
    notifiedAt: null,
    escalatedAt: null,
    ...over,
  }) as EventDoc;

const RULES: Rule[] = [cat, fire, baby, fall];
// Newest first, as the router lists them.
const run = (o: { v?: View; rules?: Rule[]; decisions?: HubDecision[] | null; events?: EventDoc[]; h?: HubBadgeState; now?: number }) =>
  cardBadges({
    view: o.v ?? view(camSrc),
    rules: o.rules ?? RULES,
    decisions: o.decisions === undefined ? [] : o.decisions,
    events: o.events ?? [],
    hub: o.h ?? hub(),
    now: o.now ?? 10_000_000,
  });
const states = (r: ReturnType<typeof cardBadges>) => Object.fromEntries(r.chips.map((c) => [c.ruleId, c.state]));

describe("rulesForSource", () => {
  it("keeps enabled rules that name this camera or all, and fit what it can sense", () => {
    expect(rulesForSource(camSrc, [cat, fire, baby, fall]).map((r) => r.id)).toEqual(["person-fallen", "unattended-fire", "cat"]);
    expect(rulesForSource(micSrc, [cat, fire, baby, fall]).map((r) => r.id)).toEqual(["baby-crying"]);
  });

  it("drops disabled rules and rules for other cameras", () => {
    expect(rulesForSource(camSrc, [off(fire), { ...cat, sources: ["other"] }])).toEqual([]);
  });

  it("orders by severity, then built-ins before custom rules, then label", () => {
    const zed: CustomRule = { ...cat, id: "zed", label: "Zebra", severity: "critical", sources: "all" };
    const ant: CustomRule = { ...cat, id: "ant", label: "Ant", severity: "critical", sources: "all" };
    expect(rulesForSource(camSrc, [zed, cat, fire, ant, fall]).map((r) => r.id)).toEqual(["person-fallen", "unattended-fire", "ant", "zed", "cat"]);
  });
});

describe("cardBadges", () => {
  it("ready: live, with rules, the last check found nothing; chips idle with labels", () => {
    const r = run({ decisions: [dec({})] });
    expect(r.badge).toEqual({ kind: "ready" });
    expect(r.chips.map((c) => c.label)).toEqual(["Person fallen", "Unattended fire", "Cat on counter"]);
    expect(Object.values(states(r))).toEqual(["idle", "idle", "idle"]);
    expect(r.chips[2]).toMatchObject({ name: "Cat on the kitchen counter", severity: "info" });
  });

  it("ready with no decisions yet", () => {
    expect(run({ decisions: [] }).badge).toEqual({ kind: "ready" });
  });

  it("checking: a pending event outranks the open alert it would be; only its chip checks", () => {
    const r = run({ events: [ev({ status: "pending", severity: "warning" })] });
    expect(r.badge).toEqual({ kind: "checking" });
    expect(states(r)).toEqual({ "unattended-fire": "idle", "person-fallen": "idle", cat: "checking" });
  });

  it("matched: the decided rule lights up, the others gray", () => {
    const r = run({ decisions: [dec({ outcome: "match", decidedRuleIds: ["cat"] })] });
    expect(r.badge).toEqual({ kind: "alert", severity: "info", label: "Cat on counter" });
    expect(states(r)).toEqual({ "unattended-fire": "grayed", "person-fallen": "grayed", cat: "matched" });
  });

  it("matched first in the chip order", () => {
    const r = run({ decisions: [dec({ outcome: "match", decidedRuleIds: ["cat"] })] });
    expect(r.chips[0].ruleId).toBe("cat");
  });

  it("a rule asked about but not decided stays gray", () => {
    const r = run({ decisions: [dec({ outcome: "match", ruleIds: ["unattended-fire", "cat"], decidedRuleIds: ["cat"] })] });
    expect(states(r)["unattended-fire"]).toBe("grayed");
  });

  it("two matched rules: both light up, the badge takes the worst severity", () => {
    const r = run({ decisions: [dec({ outcome: "confirmed", decidedRuleIds: ["cat", "unattended-fire"] })] });
    expect(r.badge).toEqual({ kind: "alert", severity: "critical", label: "Unattended fire" });
    expect(states(r)).toMatchObject({ cat: "matched", "unattended-fire": "matched", "person-fallen": "grayed" });
  });

  it("an older router without decidedRuleIds falls back to the first asked rule", () => {
    const r = run({ decisions: [dec({ outcome: "confirmed", ruleIds: ["cat"] })] });
    expect(r.badge).toMatchObject({ kind: "alert", label: "Cat on counter" });
  });

  it("an open critical alert keeps the badge red over a later no-match", () => {
    const r = run({ decisions: [dec({})], events: [ev({ ruleId: "unattended-fire", ruleName: "Unattended fire", severity: "critical" })] });
    expect(r.badge).toEqual({ kind: "alert", severity: "critical", label: "Unattended fire" });
    expect(states(r)).toMatchObject({ "unattended-fire": "matched", cat: "grayed" });
  });

  it("an answered or dismissed alert no longer holds the badge", () => {
    const acked = ev({ severity: "critical", ack: { by: "u", at: {} as Timestamp, kind: "seen" } });
    expect(run({ decisions: [dec({})], events: [acked] }).badge).toEqual({ kind: "ready" });
  });

  it("the alert lasts until a newer verdict decision; housekeeping never ends it", () => {
    const match = dec({ outcome: "match", decidedRuleIds: ["cat"] });
    const snap = dec({ kind: "snapshot", outcome: "match" });
    const cool = dec({ outcome: "cooldown" });
    expect(run({ decisions: [cool, snap, match] }).badge).toMatchObject({ kind: "alert" });
    const later = dec({});
    expect(run({ decisions: [later, match] }).badge).toEqual({ kind: "ready" });
  });

  it("a match stays lit while its rule cools down: a no-match during the cooldown does not clear it (seen live: the cat, P99)", () => {
    const e = ev({ severity: "info", status: "confirmed", createdAt: { toMillis: () => 100_000 } as Timestamp });
    const later = dec({ at: 110_000 }); // asked about the cat; Nano said no (a miss, the cat still there)
    expect(run({ decisions: [later], events: [e], now: 120_000 }).badge).toEqual({ kind: "alert", severity: "info", label: "Cat on counter" });
    expect(run({ decisions: [later], events: [e], now: 120_000 }).chips[0]).toMatchObject({ ruleId: "cat", state: "matched" });
    // Past its 30 s cooldown the rule is asked again, so a later no-match counts.
    expect(run({ decisions: [later], events: [e], now: 131_000 }).badge).toEqual({ kind: "ready" });
  });

  it("badge and verdict line agree while a matched rule cools (P99)", () => {
    const byId = new Map(RULES.map((r) => [r.id, r] as const));
    const src = { id: "cam", name: "Kitchen camera", room: "Kitchen" };
    const e = ev({ severity: "info", createdAt: { toMillis: () => 100_000 } as Timestamp });
    const decisions = [dec({ at: 110_000 })];
    for (const now of [120_000, 131_000]) {
      const lit = run({ decisions, events: [e], now }).badge.kind === "alert";
      expect(tileVerdict(src, decisions, [e], byId, now).text.startsWith("⚠")).toBe(lit);
    }
    // Two cooling events: the newest one leads both.
    const newer = ev({ id: "e2", severity: "info", createdAt: { toMillis: () => 115_000 } as Timestamp });
    const older = ev({ id: "e1", severity: "info", ruleId: "unattended-fire", ruleName: "Unattended fire", createdAt: { toMillis: () => 100_000 } as Timestamp });
    expect(run({ decisions, events: [newer, older], now: 120_000 }).badge).toEqual({ kind: "alert", severity: "info", label: "Cat on counter" });
    expect(tileVerdict(src, decisions, [newer, older], byId, 120_000)).toMatchObject({ text: "⚠ Cat on the kitchen counter", at: 115_000 });
  });

  it("an answered alarm does not hold the badge while its rule cools (final review I2)", () => {
    const e = ev({ severity: "critical", ruleId: "unattended-fire", createdAt: { toMillis: () => 100_000 } as Timestamp, ack: { by: "u", at: {} as Timestamp, kind: "seen" } });
    expect(run({ decisions: [dec({ at: 110_000 })], events: [e], now: 120_000 }).badge).toEqual({ kind: "ready" });
  });

  it("a newer open alarm wins over an older stuck pending event (final review)", () => {
    const open = ev({ id: "new", ruleId: "unattended-fire", severity: "critical" });
    const stuck = ev({ id: "old", status: "pending", severity: "warning" });
    expect(run({ events: [open, stuck] }).badge).toMatchObject({ kind: "alert", severity: "critical" });
  });

  it("cloud-vision mode: a camera whose frames cannot reach the cloud is not Ready (final review I4)", () => {
    expect(run({ h: hub({ visionStop: "limit" }) }).badge).toEqual({ kind: "off", reason: "Cloud limit" });
    expect(run({ h: hub({ visionStop: "paused" }) }).badge).toEqual({ kind: "off", reason: "Cloud paused" });
  });

  it("a dismissed event does not hold the badge while cooling", () => {
    const e = ev({ severity: "info", status: "dismissed", createdAt: { toMillis: () => 100_000 } as Timestamp });
    expect(run({ decisions: [dec({ at: 110_000 })], events: [e], now: 120_000 }).badge).toEqual({ kind: "ready" });
  });

  it("a matched rule since deleted still shows an alert, never a crash", () => {
    const r = run({ decisions: [dec({ outcome: "match", decidedRuleIds: ["gone"] })] });
    expect(r.badge).toEqual({ kind: "alert", severity: "warning", label: "Rule matched" });
    expect(Object.values(states(r)).every((s) => s === "grayed")).toBe(true);
  });

  it("an event for a deleted rule falls back to the event's rule name", () => {
    const r = run({ events: [ev({ ruleId: "gone", ruleName: "Old rule", severity: "warning", createdAt: Timestamp.fromMillis(9_900_000) })] });
    expect(r.badge).toEqual({ kind: "alert", severity: "warning", label: "Old rule" });
  });

  it.each([
    ["ended", "Offline"],
    ["error", "Offline"],
    ["needs-input", "Offline"],
    ["idle", "Connecting"],
    ["starting", "Connecting"],
  ] as const)("off: a %s camera is %s, chips idle", (status, reason) => {
    const r = run({ v: view(camSrc, { status }), decisions: [dec({ outcome: "match", decidedRuleIds: ["cat"] })] });
    expect(r.badge).toEqual({ kind: "off", reason });
    expect(Object.values(states(r)).every((s) => s === "idle")).toBe(true);
  });

  it("off: checks stopped when the pipeline failed", () => {
    expect(run({ v: view(camSrc, { error: "boom" }) }).badge).toEqual({ kind: "off", reason: "Checks stopped" });
  });

  it("off: Connecting while the hub's router has not connected yet (start-up, seen live)", () => {
    expect(run({ decisions: null, h: hub({ connected: false }) }).badge).toEqual({ kind: "off", reason: "Connecting" });
  });

  it("off: no rules for this camera", () => {
    const r = run({ rules: [baby] });
    expect(r).toEqual({ badge: { kind: "off", reason: "No rules" }, chips: [] });
  });

  it("off: a video camera with on-device checks paused", () => {
    expect(run({ h: hub({ videoPaused: true }) }).badge).toEqual({ kind: "off", reason: "Checks paused" });
  });

  it("off: a mic while the cloud is paused or at its limit", () => {
    const mic = view(micSrc);
    expect(run({ v: mic, h: hub({ cloudStop: "paused" }) }).badge).toEqual({ kind: "off", reason: "Cloud paused" });
    expect(run({ v: mic, h: hub({ cloudStop: "limit" }) }).badge).toEqual({ kind: "off", reason: "Cloud limit" });
  });

  it("a video camera stays ready while only the cloud is stopped (on-device checks keep running)", () => {
    expect(run({ h: hub({ cloudStop: "paused" }) }).badge).toEqual({ kind: "ready" });
  });

  it("an open alert still shows on a camera that went offline (the red band does too)", () => {
    const r = run({ v: view(camSrc, { status: "ended" }), events: [ev({ severity: "critical", ruleId: "unattended-fire" })] });
    expect(r.badge).toMatchObject({ kind: "alert", severity: "critical" });
  });

  it("an open alert still shows while checks are paused (it wants an answer)", () => {
    const r = run({ events: [ev({ severity: "critical", ruleId: "unattended-fire" })], h: hub({ videoPaused: true }) });
    expect(r.badge).toMatchObject({ kind: "alert", severity: "critical" });
  });
});

describe("badge and line agree on what leads (P103)", () => {
  const byId = new Map(RULES.map((r) => [r.id, r] as const));
  const src = { id: "cam", name: "Kitchen camera", room: "Kitchen" };
  const at = (ms: number) => ({ toMillis: () => ms }) as Timestamp;
  const TONE = { info: "ok", warning: "warning", critical: "critical" } as const;
  /** Returns the badge after checking the verdict line says the same thing. */
  const agree = (events: EventDoc[], decisions: HubDecision[] = [dec({ at: 9_000 })], now = 10_000_000) => {
    const { badge } = run({ events, decisions, now });
    const line = tileVerdict(src, decisions, events, byId, now);
    expect(badge.kind === "checking").toBe(line.text === "Checking in the cloud…");
    expect(badge.kind === "alert").toBe(line.text.startsWith("⚠"));
    if (badge.kind === "alert") expect(line.tone).toBe(TONE[badge.severity]);
    return badge;
  };

  it("an open warning with a newer no-match", () => {
    expect(agree([ev({ severity: "warning", createdAt: Timestamp.fromMillis(9_900_000) })])).toEqual({ kind: "alert", severity: "warning", label: "Cat on counter" });
  });
  it("P110: a critical check stuck past two minutes shows the alarm badge, like the line", () => {
    const stuck = ev({ severity: "critical", status: "pending", createdAt: Timestamp.fromMillis(10_000_000 - 2 * 60_000 - 1) });
    expect(agree([stuck]).kind).toBe("alert");
  });
  it("P110: an open warning past the 10-minute window leaves the badge and the line", () => {
    expect(agree([ev({ severity: "warning", createdAt: Timestamp.fromMillis(10_000_000 - 10 * 60_000 - 1) })]).kind).not.toBe("alert");
  });
  it("a pending event, with or without a server time", () => {
    expect(agree([ev({ status: "pending" })])).toEqual({ kind: "checking" });
    expect(agree([ev({ status: "pending", createdAt: null as never })])).toEqual({ kind: "checking" });
  });
  it("a pending cloud-vision fire check alone reads Checking on both", () => {
    expect(agree([ev({ status: "pending", severity: "critical", ruleId: "unattended-fire", ruleName: "Unattended fire", device: null, createdAt: Timestamp.fromMillis(9_990_000) })])).toEqual({ kind: "checking" });
  });
  it("an old stuck pending event loses to a newer cooling match", () => {
    const stuck = ev({ id: "old", status: "pending", createdAt: at(50_000) });
    const match = ev({ id: "new", severity: "info", createdAt: at(100_000) });
    expect(agree([match, stuck], [dec({ at: 105_000 })], 110_000)).toEqual({ kind: "alert", severity: "info", label: "Cat on counter" });
  });
  it("a newer pending check never hides an open fire alarm", () => {
    const pending = ev({ id: "p", status: "pending" });
    const fireOpen = ev({ id: "f", ruleId: "unattended-fire", ruleName: "Unattended fire", severity: "critical" });
    expect(agree([pending, fireOpen])).toMatchObject({ kind: "alert", severity: "critical" });
  });
});

describe("cooldown countdown on the chips (P106)", () => {
  // The cat cools for 30 s; its event fired at 100 s.
  const at = { toMillis: () => 100_000 } as Timestamp;
  const seen = { by: "u", at: {} as Timestamp, kind: "seen" } as EventDoc["ack"];
  const chip = (r: ReturnType<typeof cardBadges>, id: string) => r.chips.find((c) => c.ruleId === id)!;

  it("an open match: the chip is matched and carries the seconds left", () => {
    const r = run({ events: [ev({ severity: "info", createdAt: at })], now: 120_000 });
    expect(r.badge).toMatchObject({ kind: "alert" });
    expect(chip(r, "cat")).toMatchObject({ state: "matched", cooldownLeft: 10 });
  });

  it("answered: the badge is Ready, the chip still cools and leads the row", () => {
    const r = run({ events: [ev({ severity: "info", createdAt: at, ack: seen })], now: 120_000 });
    expect(r.badge).toEqual({ kind: "ready" });
    expect(r.chips[0]).toMatchObject({ ruleId: "cat", state: "cooling", cooldownLeft: 10 });
  });

  it("another rule alerting: the cooling chip is cooling, not grayed, after the matched one", () => {
    const fireEv = ev({ id: "f", ruleId: "unattended-fire", ruleName: "Unattended fire", severity: "critical", createdAt: { toMillis: () => 110_000 } as Timestamp });
    const r = run({ events: [fireEv, ev({ severity: "info", createdAt: at, ack: seen })], now: 120_000 });
    expect(chip(r, "unattended-fire")).toMatchObject({ state: "matched" });
    expect(chip(r, "cat")).toMatchObject({ state: "cooling", cooldownLeft: 10 });
    expect(chip(r, "person-fallen").state).toBe("grayed");
    expect(r.chips.slice(0, 2).map((c) => c.ruleId)).toEqual(["unattended-fire", "cat"]);
  });

  it("after the cooldown the chip is idle with no countdown", () => {
    const r = run({ events: [ev({ severity: "info", createdAt: at, ack: seen })], now: 131_000 });
    expect(chip(r, "cat")).toMatchObject({ state: "idle", cooldownLeft: null });
  });

  it("a card that is not watching shows no countdown: nothing will check then anyway (critique P2)", () => {
    const events = [ev({ severity: "info", createdAt: at, ack: seen })];
    for (const r of [run({ events, now: 120_000, h: hub({ videoPaused: true }) }), run({ events, now: 120_000, v: view(camSrc, { status: "ended" }) })]) {
      expect(r.badge).toMatchObject({ kind: "off" });
      expect(chip(r, "cat")).toMatchObject({ state: "idle", cooldownLeft: null });
    }
  });

  it("never fired: no chip has a countdown", () => {
    expect(run({}).chips.every((c) => c.cooldownLeft === null)).toBe(true);
  });
});
