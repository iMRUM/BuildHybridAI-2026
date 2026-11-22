import { describe, expect, it } from "vitest";
import { escalationOutcome } from "../../../web/src/inference/text/compact";
import { ESCALATION_RESULTS } from "../../../web/src/rules/model";
import { logEvents, NOW_MS, validateAll, validateLogCase, validateRuleCase, type Home, type LogCase } from "./cases";

const home: Home = {
  id: "default",
  sources: [
    { id: "cam-lr", name: "Sofa cam", room: "Living room", kind: "local", modalities: ["video", "audio"] },
    { id: "cam-k", name: "Kitchen cam", room: "Kitchen", kind: "local", modalities: ["video"] },
  ],
};
const homes = new Map([[home.id, home]]);
const rule = (expect: object, extra: object = {}) => ({ id: "r1", tag: "t", sentence: "tell me if the dog gets on the sofa", home: "default", expect, ...extra });
const log = (extra: object = {}) => ({
  id: "d1",
  kind: "ask",
  question: "Was there a fall?",
  events: [],
  expect: { mention: [["no"]], notMention: [], dontKnow: false, facts: "Nothing happened." },
  ...extra,
});

describe("validateRuleCase", () => {
  it("accepts a valid case", () => {
    expect(validateRuleCase(rule({ ok: true, modality: "visual", rooms: ["Living room"], actionsInclude: ["push", "sound:bark"], severity: ["info"] }), homes)).toEqual([]);
  });
  it("flags a room not in the home", () => {
    expect(validateRuleCase(rule({ ok: true, modality: "visual", rooms: ["Attic"] }), homes).join(" ")).toMatch(/Attic/);
  });
  it("a case without modality accepts either (ambiguous sentences)", () => {
    expect(validateRuleCase(rule({ ok: true }), homes)).toEqual([]);
    expect(validateRuleCase(rule({ ok: true, modality: "smell" }), homes).join(" ")).toMatch(/modality/);
  });
  it("flags an unknown sound", () => {
    expect(validateRuleCase(rule({ ok: true, modality: "audio", actionsInclude: ["sound:moo"] }), homes).join(" ")).toMatch(/moo/);
  });
  it("flags an unknown severity and an unknown home", () => {
    expect(validateRuleCase(rule({ ok: true, modality: "audio", severity: ["huge"] }), homes).join(" ")).toMatch(/huge/);
    expect(validateRuleCase(rule({ ok: false }, { home: "nowhere" }), homes).join(" ")).toMatch(/nowhere/);
  });
});

describe("validateLogCase", () => {
  it("accepts a valid ask case", () => expect(validateLogCase(log())).toEqual([]));
  it("ask needs a question", () => expect(validateLogCase(log({ question: undefined })).join(" ")).toMatch(/question/));
  it("digest needs windowHours", () => expect(validateLogCase(log({ kind: "digest", question: undefined })).join(" ")).toMatch(/windowHours/));
  const ev = (extra: object) => ({ room: "Kitchen", agoMin: 5, ruleName: "Unattended fire", severity: "critical", modality: "visual", status: "confirmed", ...extra });
  it("accepts known escalation results (P67)", () => expect(validateLogCase(log({ events: [ev({ escalationResult: "sent", escalationRecipients: { b1: "sent", b2: "no-devices" } })] }))).toEqual([]));
  it("accepts every escalation result the app defines", () => {
    for (const r of ESCALATION_RESULTS) expect(validateLogCase(log({ events: [ev({ escalationResult: r, escalationRecipients: { b1: r } })] })), r).toEqual([]);
  });
  it("flags an unknown recipient result", () => expect(validateLogCase(log({ events: [ev({ escalationRecipients: { b1: "ok" } })] })).join(" ")).toMatch(/escalationRecipients/));
  it("flags a recipients list instead of a map", () => expect(validateLogCase(log({ events: [ev({ escalationRecipients: ["sent"] })] })).join(" ")).toMatch(/escalationRecipients/));
  it("flags an unknown escalationResult", () => expect(validateLogCase(log({ events: [ev({ escalationResult: "maybe" })] })).join(" ")).toMatch(/escalationResult/));
  it("an event needs a room and agoMin", () => expect(validateLogCase(log({ events: [{ id: "e" }] })).join(" ")).toMatch(/room|agoMin/));
});

describe("logEvents", () => {
  it("fills defaults and places events agoMin before NOW_MS", () => {
    const c = log({ events: [{ room: "Kitchen", agoMin: 90, ruleName: "Cat on counter", severity: "warning", modality: "visual", status: "confirmed", ack: "seen" }] });
    const [e] = logEvents(c as LogCase, NOW_MS);
    expect(e.createdAt?.toMillis()).toBe(NOW_MS - 90 * 60_000);
    expect(e.ruleId).toBe("cat-on-counter");
    expect(e.ack?.kind).toBe("seen");
    expect(e.escalatedAt).toBeNull();
    expect(e.id).toBe("d1-0");
  });
  it("forwards escalation results so a case can set partial reach (P67)", () => {
    const c = log({ events: [{ room: "Kitchen", agoMin: 50, ruleName: "Unattended fire", severity: "critical", modality: "visual", status: "confirmed", escalated: true, escalationRecipients: { b1: "sent", b2: "failed" } }] });
    const [e] = logEvents(c as LogCase, NOW_MS);
    expect(e.escalationRecipients).toEqual({ b1: "sent", b2: "failed" });
    expect(escalationOutcome(e)).toBe("partial");
  });
  it("the recipients map decides even without escalated: true", () => {
    const c = log({ events: [{ room: "Kitchen", agoMin: 50, ruleName: "Unattended fire", severity: "critical", modality: "visual", status: "confirmed", escalationRecipients: { b1: "sent", b2: "no-devices" } }] });
    const [e] = logEvents(c as LogCase, NOW_MS);
    expect(e.escalatedAt).toBeNull();
    expect(escalationOutcome(e)).toBe("partial");
  });
});

describe("validateAll", () => {
  it("flags duplicate ids", () => {
    const r = rule({ ok: false });
    expect(validateAll([r, r], [], [home]).join(" ")).toMatch(/duplicate/i);
  });
});
