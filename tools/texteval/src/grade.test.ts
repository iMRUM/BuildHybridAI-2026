import { describe, expect, it } from "vitest";
import type { Home, LogCase, RuleCase } from "./cases";
import { checkLog, gradeRule } from "./grade";

const home: Home = {
  id: "default",
  sources: [
    { id: "lr", name: "Sofa cam", room: "Living room", kind: "local", modalities: ["video", "audio"] },
    { id: "k", name: "Kitchen cam", room: "Kitchen", kind: "local", modalities: ["video"] },
  ],
};
const sofa: RuleCase = {
  id: "r01",
  tag: "t",
  sentence: "tell me if the dog gets on the sofa",
  home: "default",
  expect: { ok: true, modality: "visual", rooms: ["Living room"], actionsInclude: ["push"], actionsExclude: ["siren"], severity: ["info", "warning"] },
};
const draft = (o: object = {}) =>
  JSON.stringify({ understood: true, detect: "A dog on the sofa", modality: "visual", rooms: ["Living room"], severity: "info", actions: [{ type: "push" }], cooldownSec: 30, ...o });
const failed = (g: ReturnType<typeof gradeRule>) => g.checks.filter((c) => !c.pass).map((c) => c.name);

describe("gradeRule", () => {
  it("passes a correct draft", () => {
    const g = gradeRule(sofa, home, draft());
    expect(g.pass).toBe(true);
    expect(failed(g)).toEqual([]);
  });
  it("fails only modality when the model says audio", () => {
    expect(failed(gradeRule(sofa, home, draft({ modality: "audio" })))).toContain("modality");
  });
  it("a must-reject case passes on understood:false", () => {
    const c: RuleCase = { ...sofa, sentence: "zzz", expect: { ok: false } };
    const g = gradeRule(c, home, draft({ understood: false }));
    expect(g.pass).toBe(true);
    expect(g.checks.map((x) => x.name)).toEqual(["ok"]);
  });
  it("a must-reject case fails when a draft comes back", () => {
    expect(gradeRule({ ...sofa, expect: { ok: false } }, home, draft()).pass).toBe(false);
  });
  it("rooms \"all\" matches a reply that names every room with a camera", () => {
    const c: RuleCase = { ...sofa, expect: { ok: true, modality: "visual", rooms: "all" } };
    expect(gradeRule(c, home, draft({ rooms: ["Living room", "Kitchen"] })).pass).toBe(true);
    expect(gradeRule(c, home, draft({ rooms: [] })).pass).toBe(true);
    expect(gradeRule(c, home, draft({ rooms: ["Kitchen"] })).pass).toBe(false);
  });
  it("parses a fenced JSON reply", () => {
    expect(gradeRule(sofa, home, "```json\n" + draft() + "\n```").pass).toBe(true);
  });
  it("checks excluded actions, sounds and cooldown", () => {
    expect(failed(gradeRule(sofa, home, draft({ actions: [{ type: "push" }, { type: "siren" }] })))).toEqual(["no-action:siren"]);
    const bark: RuleCase = { ...sofa, expect: { ok: true, modality: "visual", actionsInclude: ["sound:bark"], cooldownSec: 3600 } };
    expect(gradeRule(bark, home, draft({ actions: [{ type: "sound", sound: "bark", on: "detecting" }], cooldownSec: 3600 })).pass).toBe(true);
    expect(failed(gradeRule(bark, home, draft({ cooldownSec: 30 })))).toEqual(["action:sound:bark", "cooldown"]);
  });
  it("a non-JSON reply fails ok", () => {
    expect(failed(gradeRule(sofa, home, "Sure! Here is your rule."))).toEqual(["ok"]);
  });
});

const ask = (expect: Partial<LogCase["expect"]>, kind: "ask" | "digest" = "ask"): LogCase => ({
  id: "a1",
  kind,
  question: "q",
  windowHours: 8,
  events: [],
  expect: { mention: [], notMention: [], dontKnow: false, facts: "f", ...expect },
});
const bad = (c: LogCase, answer: string) => checkLog(c, answer).filter((x) => !x.pass).map((x) => x.name);

describe("checkLog", () => {
  it("matches any word of a mention group, case-insensitively", () => {
    expect(bad(ask({ mention: [["fall", "fallen"]] }), "Someone has Fallen in the hallway.")).toEqual([]);
  });
  it("notMention fails on a whole word but not inside another word", () => {
    expect(bad(ask({ notMention: ["fire"] }), "Fire in the kitchen.")).toEqual(["not:fire"]);
    expect(bad(ask({ notMention: ["fire"] }), "The fireplace was quiet.")).toEqual([]);
  });
  it("multi-word mentions match as a phrase", () => {
    expect(bad(ask({ mention: [["false alarm"]] }), "It was a false alarm.")).toEqual([]);
    expect(bad(ask({ mention: [["false alarm"]] }), "It was false, no alarm.")).toEqual(["mention:false alarm"]);
  });
  it("dontKnow expects the reply to start with I don't know, and the reverse", () => {
    expect(bad(ask({ dontKnow: true }), "I don't know. The log covers the last 24 hours.")).toEqual([]);
    expect(bad(ask({ dontKnow: true }), "I don’t know; nothing in the log.")).toEqual([]);
    expect(bad(ask({ dontKnow: true }), "No, the dog did not.")).toEqual(["dontKnow"]);
    expect(bad(ask({ dontKnow: false }), "I don't know.")).toEqual(["dontKnow"]);
  });
  it("length: digest at most 4 sentences, ask at most 3", () => {
    const five = "One. Two. Three. Four. Five.";
    expect(bad(ask({}, "digest"), five)).toEqual(["length"]);
    expect(bad(ask({}, "digest"), "One. Two. Three. Four.")).toEqual([]);
    expect(bad(ask({}), "One. Two. Three. Four.")).toEqual(["length"]);
  });
  it("plain: no markdown", () => {
    expect(bad(ask({}), "**Yes**, a fall.")).toEqual(["plain"]);
    expect(bad(ask({}), "- a fall")).toEqual(["plain"]);
    expect(bad(ask({}), "# Summary")).toEqual(["plain"]);
  });
  it("an empty answer fails", () => {
    expect(bad(ask({}), "   ")).toContain("answered");
  });
});
