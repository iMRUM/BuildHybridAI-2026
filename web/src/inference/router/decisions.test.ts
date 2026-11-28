import { describe, expect, it } from "vitest";
import { BUILTINS } from "../../rules/builtins";
import { CooldownGate } from "../../rules/cooldown";
import { DEFAULT_SETTINGS, type CustomRule, type Rule, type Source } from "../../rules/model";
import { PresenceTracker } from "../../rules/presence";
import { StillnessTracker } from "../../rules/stillness";
import { buildQuestions, type DeviceAnswer, type ParsedDevice } from "./devicePrompt";
import { localAlertText, STILL_GAP_MS, VisualDecider } from "./decisions";

const cat: CustomRule = {
  id: "cat",
  kind: "custom",
  name: "Cat on the counter",
  modality: "visual",
  detect: "A cat on the kitchen counter",
  sources: "all",
  severity: "info",
  actions: [{ type: "sound", sound: "bark", on: "detecting" }],
  cooldownSec: 30,
  confirmInCloud: false,
  enabled: true,
};
const source: Source = { id: "cam1", name: "Kitchen cam", room: "Kitchen", kind: "file", modalities: ["video"] };
const settings = DEFAULT_SETTINGS; // 120 s window

/** The stove ships disabled (missed its harness bar); stove tests turn it on explicitly. */
const STOVE_ON = BUILTINS.map((b) => (b.id === "stove-left-on" ? { ...b, enabled: true } : b));

function setup(rules: Rule[] = [...BUILTINS, cat]) {
  const presence = new PresenceTracker(0);
  const decider = new VisualDecider({ presence, stillness: new StillnessTracker(), cooldown: new CooldownGate() });
  const visual = rules.filter((r) => r.enabled && r.modality === "visual");
  const questions = buildQuestions(visual);
  const qOf = (ruleId: string) => questions.find((q) => q.ruleIds.includes(ruleId))!.q;
  const run = (at: number, personPresent: boolean, matched: string[], omit: number[] = [], src: Source = source) => {
    const answers = new Map<number, DeviceAnswer>();
    for (const q of questions) {
      if (omit.includes(q.q)) continue;
      const m = q.ruleIds.some((id) => matched.includes(id));
      answers.set(q.q, { q: q.q, match: m, confidence: m ? 0.95 : 0.02, note: m ? "seen" : "" });
    }
    const parsed: ParsedDevice = { personPresent, answers };
    return decider.decide({ source: src, rules, questions, parsed, at, latencyMs: 5000, settings });
  };
  return { presence, run, qOf };
}

describe("VisualDecider", () => {
  it("fire with nobody seen for the window → unattended-fire", () => {
    const { run } = setup();
    const out = run(120_000, false, ["unattended-fire"]);
    expect(out.anyMatch).toBe(true);
    expect(out.candidates).toHaveLength(1);
    expect(out.candidates[0].rule.id).toBe("unattended-fire");
    expect(out.candidates[0].unattended).toBe(true);
    expect(out.candidates[0].device).toEqual({
      match: true,
      confidence: 0.95,
      personPresent: false,
      note: "seen",
      latencyMs: 5000,
    });
    expect(out.candidates[0].localText).toBe(
      "Possible fire or smoke in the Kitchen, and no one has been seen there for 2 minutes.",
    );
  });

  it("fire with a person in the same frame → fire-attended", () => {
    const { run } = setup();
    const out = run(120_000, true, ["unattended-fire"]);
    expect(out.candidates.map((c) => c.rule.id)).toEqual(["fire-attended"]);
    expect(out.candidates[0].unattended).toBe(false);
  });

  it("fire with a person seen by another camera in the room 10 s ago → fire-attended", () => {
    const { run, presence } = setup();
    presence.observe("Kitchen", "cam2", true, 110_000);
    const out = run(120_000, false, ["unattended-fire"]);
    expect(out.candidates.map((c) => c.rule.id)).toEqual(["fire-attended"]);
  });

  it("fire rule not covering this camera → skipped no-rule", () => {
    const rules = BUILTINS.map((b) => (b.id === "unattended-fire" ? { ...b, sources: ["other"] } : b));
    const { run } = setup(rules);
    const out = run(120_000, false, ["fire-attended"]);
    expect(out.candidates).toEqual([]);
    expect(out.skipped).toEqual([{ ruleIds: ["unattended-fire", "fire-attended"], outcome: "no-rule" }]);
  });

  it("person-fallen needs an unbroken 30 s run", () => {
    const { run } = setup();
    expect(run(0, true, ["person-fallen"]).candidates).toEqual([]);
    expect(run(20_000, true, ["person-fallen"]).candidates).toEqual([]);
    const out = run(30_000, true, ["person-fallen"]);
    expect(out.candidates.map((c) => c.rule.id)).toEqual(["person-fallen"]);
    expect(out.candidates[0].unattended).toBeNull();
  });

  it("a gap over 60 s resets the still run", () => {
    const { run } = setup();
    run(0, true, ["person-fallen"]);
    expect(run(STILL_GAP_MS + 1, true, ["person-fallen"]).candidates).toEqual([]);
    expect(run(STILL_GAP_MS + 1 + 30_000, true, ["person-fallen"]).candidates).toHaveLength(1);
  });

  it("an unanswered fall question does not reset the still run", () => {
    const { run, qOf } = setup();
    run(0, true, ["person-fallen"]);
    // At 15 s the reply skipped the fall question: that is not a "no".
    expect(run(15_000, true, [], [qOf("person-fallen")]).candidates).toEqual([]);
    expect(run(30_000, true, ["person-fallen"]).candidates.map((c) => c.rule.id)).toEqual(["person-fallen"]);
  });

  it("a second match within the cooldown is skipped", () => {
    const { run } = setup();
    expect(run(0, false, ["cat"]).candidates).toHaveLength(1);
    const out = run(10_000, false, ["cat"]);
    expect(out.candidates).toEqual([]);
    expect(out.skipped).toEqual([{ ruleIds: ["cat"], outcome: "cooldown" }]);
    expect(out.anyMatch).toBe(true);
  });

  it("custom rule match is a candidate with a plain alert text", () => {
    const { run } = setup();
    const out = run(0, false, ["cat"]);
    expect(out.candidates[0].localText).toBe("Cat on the counter in the Kitchen.");
  });

  it("observes presence even without any match", () => {
    const { run, presence } = setup();
    const out = run(5_000, true, []);
    expect(out.anyMatch).toBe(false);
    expect(presence.lastSeen("Kitchen")).toBe(5_000);
  });
});

describe("localAlertText", () => {
  const fire = BUILTINS.find((b) => b.id === "unattended-fire")!;
  const attended = BUILTINS.find((b) => b.id === "fire-attended")!;
  it("words the window in minutes or seconds", () => {
    expect(localAlertText(fire, "Kitchen", true, 120)).toContain("for 2 minutes.");
    expect(localAlertText(fire, "Kitchen", true, 60)).toContain("for 1 minute.");
    expect(localAlertText(fire, "Kitchen", true, 30)).toContain("for 30 seconds.");
    expect(localAlertText(fire, "Kitchen", true, 90)).toContain("for 90 seconds.");
  });
  it("attended fire mentions people in the room", () => {
    expect(localAlertText(attended, "Kitchen", false, 120)).toBe(
      "Possible fire or smoke in the Kitchen. People are in the room.",
    );
  });
});

describe("unattended fire latch (P25)", () => {
  const ids = (out: { candidates: { rule: Rule }[] }) => out.candidates.map((c) => c.rule.id);

  it("a false person sighting during an unattended fire does not flip it (P25 cause)", () => {
    const { run } = setup();
    expect(ids(run(120_000, false, ["unattended-fire"]))).toEqual(["unattended-fire"]);
    const out = run(142_000, true, ["unattended-fire"]);
    expect(out.candidates).toEqual([]);
    expect(out.skipped).toEqual([{ ruleIds: ["unattended-fire"], outcome: "cooldown" }]);
  });

  it("latch keeps refreshing while fire is seen", () => {
    const { run } = setup();
    run(120_000, false, ["unattended-fire"]);
    for (const at of [200_000, 300_000, 400_000]) expect(ids(run(at, true, ["unattended-fire"]))).toEqual([]);
    const out = run(430_000, true, ["unattended-fire"]);
    expect(ids(out)).toEqual(["unattended-fire"]);
    expect(out.candidates[0].unattended).toBe(true);
  });

  it("latch expires after the window without fire", () => {
    const { run } = setup();
    run(120_000, false, ["unattended-fire"]);
    run(200_000, false, []);
    expect(ids(run(240_000, true, ["unattended-fire"]))).toEqual(["fire-attended"]);
  });

  it("an unanswered fire question does not refresh the latch", () => {
    const { run, qOf } = setup();
    run(120_000, false, ["unattended-fire"]);
    run(200_000, false, ["unattended-fire"], [qOf("unattended-fire")]);
    expect(ids(run(240_000, true, ["unattended-fire"]))).toEqual(["fire-attended"]);
  });

  it("latch is per room across cameras", () => {
    const { run } = setup();
    run(120_000, false, ["unattended-fire"]);
    const cam2: Source = { ...source, id: "cam2", room: "kitchen" };
    expect(ids(run(130_000, true, ["unattended-fire"], [], cam2))).toEqual(["unattended-fire"]);
  });

  it("another room is not latched", () => {
    const { run } = setup();
    run(120_000, false, ["unattended-fire"]);
    const den: Source = { ...source, id: "cam3", room: "Den" };
    expect(ids(run(130_000, true, ["unattended-fire"], [], den))).toEqual(["fire-attended"]);
  });

  it("disabled unattended-fire never latches", () => {
    const rules = [...BUILTINS.map((b) => (b.id === "unattended-fire" ? { ...b, enabled: false } : b)), cat];
    const { run } = setup(rules);
    expect(run(120_000, false, ["fire-attended"]).skipped).toEqual([
      { ruleIds: expect.arrayContaining(["fire-attended"]), outcome: "no-rule" },
    ]);
    expect(ids(run(130_000, true, ["fire-attended"]))).toEqual(["fire-attended"]);
  });
});

describe("presence-gated built-ins (P31)", () => {
  it("stove matched, room empty 600 s → one stove-left-on candidate", () => {
    const { run } = setup([...STOVE_ON, cat]);
    const out = run(600_000, false, ["stove-left-on"]);
    expect(out.candidates.map((c) => c.rule.id)).toEqual(["stove-left-on"]);
    expect(out.candidates[0].unattended).toBe(true);
    expect(out.candidates[0].localText).toBe(
      "Stove left on in the Kitchen, and no one has been seen there for 10 minutes.",
    );
  });

  it("stove matched, room empty 599 s → attended skip", () => {
    const { run } = setup([...STOVE_ON, cat]);
    const out = run(599_000, false, ["stove-left-on"]);
    expect(out.candidates).toEqual([]);
    expect(out.skipped).toEqual([{ ruleIds: ["stove-left-on"], outcome: "attended" }]);
  });

  it("a person seen at t=300 s restarts the clock", () => {
    const { run } = setup([...STOVE_ON, cat]);
    run(300_000, true, []);
    expect(run(600_000, false, ["stove-left-on"]).skipped).toEqual([{ ruleIds: ["stove-left-on"], outcome: "attended" }]);
    expect(run(900_000, false, ["stove-left-on"]).candidates.map((c) => c.rule.id)).toEqual(["stove-left-on"]);
  });

  it("household window 120 s: unattended fire fires at 120 s while the stove is attended", () => {
    const { run } = setup([...STOVE_ON, cat]);
    run(0, true, []);
    run(100_000, true, []);
    const out = run(130_000, false, ["stove-left-on"]);
    expect(out.skipped).toEqual([{ ruleIds: ["stove-left-on"], outcome: "attended" }]);
    expect(run(230_000, false, ["unattended-fire"]).candidates.map((c) => c.rule.id)).toEqual(["unattended-fire"]);
  });

  it("stove not matched → no candidate and no skip", () => {
    const { run } = setup([...STOVE_ON, cat]);
    const out = run(600_000, false, []);
    expect(out.candidates).toEqual([]);
    expect(out.skipped).toEqual([]);
  });

  describe("stove yields to fire for 60 s", () => {
    const stoveSkip = [{ ruleIds: ["stove-left-on"], outcome: "yielded" }];

    it("fire and stove match in one frame, room empty → only the fire candidate; stove yielded", () => {
      const { run } = setup([...STOVE_ON, cat]);
      const out = run(600_000, false, ["unattended-fire", "stove-left-on"]);
      expect(out.candidates.map((c) => c.rule.id)).toEqual(["unattended-fire"]);
      expect(out.skipped).toContainEqual(stoveSkip[0]);
    });

    it("fire matched at t, stove alone at t+59 s → yielded", () => {
      const { run } = setup([...STOVE_ON, cat]);
      run(600_000, false, ["unattended-fire"]);
      const out = run(659_000, false, ["stove-left-on"]);
      expect(out.candidates).toEqual([]);
      expect(out.skipped).toEqual(stoveSkip);
    });

    it("fire matched at t, stove alone at exactly t+60 s → still yielded", () => {
      const { run } = setup([...STOVE_ON, cat]);
      run(600_000, false, ["unattended-fire"]);
      const out = run(660_000, false, ["stove-left-on"]);
      expect(out.candidates).toEqual([]);
      expect(out.skipped).toEqual(stoveSkip);
    });

    it("fire matched at t, stove alone at t+61 s → stove candidate", () => {
      const { run } = setup([...STOVE_ON, cat]);
      run(600_000, false, ["unattended-fire"]);
      const out = run(661_000, false, ["stove-left-on"]);
      expect(out.candidates.map((c) => c.rule.id)).toEqual(["stove-left-on"]);
    });

    it("fire matched on another camera, stove on this one in the same room → stove candidate", () => {
      const { run } = setup([...STOVE_ON, cat]);
      const cam2: Source = { ...source, id: "cam2", name: "Kitchen cam 2" };
      run(600_000, false, ["unattended-fire"], [], cam2);
      const out = run(610_000, false, ["stove-left-on"]);
      expect(out.candidates.map((c) => c.rule.id)).toEqual(["stove-left-on"]);
    });

    it("fire matched but resolved to no rule for this source → stove still yields", () => {
      const rules = STOVE_ON.map((b) => (b.id === "unattended-fire" ? { ...b, sources: ["other"] } : b));
      const { run } = setup(rules);
      const out = run(600_000, false, ["unattended-fire", "stove-left-on"]);
      expect(out.candidates).toEqual([]);
      expect(out.skipped).toContainEqual({ ruleIds: ["unattended-fire", "fire-attended"], outcome: "no-rule" });
      expect(out.skipped).toContainEqual(stoveSkip[0]);
    });
  });
});

describe("localAlertText names the place once (P14)", () => {
  it("does not repeat the room a custom rule's name already names", async () => {
    const { localAlertText } = await import("./decisions");
    const rule = { kind: "custom", name: "Cat on the kitchen counter" } as unknown as Parameters<typeof localAlertText>[0];
    expect(localAlertText(rule, "Kitchen", null, 30)).toBe("Cat on the kitchen counter.");
  });
});
