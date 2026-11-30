import { describe, expect, it } from "vitest";
import { BUILTINS, FIRE_DETECT } from "../../rules/builtins";
import type { Rule } from "../../rules/model";
import {
  buildDevicePrompt,
  buildQuestions,
  DEVICE_JSON_SCHEMA,
  deviceCloudSchema,
  deviceJsonSchema,
  isDeviceMatch,
  parseDeviceReply,
} from "./devicePrompt";

const byId = (id: string) => BUILTINS.find((b) => b.id === id) as Rule;
const visual = [byId("unattended-fire"), byId("fire-attended"), byId("person-fallen")];
const reply = (o: unknown) => JSON.stringify(o);

describe("buildQuestions", () => {
  it("collapses both fire rules into one question", () => {
    const qs = buildQuestions(visual);
    expect(qs).toHaveLength(2);
    expect(qs[0]).toEqual({ q: 1, group: "fire", text: FIRE_DETECT, ruleIds: ["unattended-fire", "fire-attended"] });
    expect(qs[1]).toMatchObject({ q: 2, group: null, ruleIds: ["person-fallen"] });
  });

  it("puts fire first even when listed after other rules", () => {
    const qs = buildQuestions([byId("person-fallen"), byId("unattended-fire")]);
    expect(qs.map((q) => q.group)).toEqual(["fire", null]);
  });

  it("with no rules returns []", () => {
    expect(buildQuestions([])).toEqual([]);
  });
});

describe("buildDevicePrompt", () => {
  it("numbers every question and defines confidence and personPresent", () => {
    const p = buildDevicePrompt(buildQuestions(visual));
    expect(p).toContain("1. " + FIRE_DETECT);
    expect(p).toContain("2. ");
    expect(p).toContain("probability");
    expect(p).toContain("peopleVisible");
    expect(p).toContain("are not people");
  });
});

describe("DEVICE_JSON_SCHEMA", () => {
  it("requires answers, then peopleVisible", () => {
    const s = DEVICE_JSON_SCHEMA as {
      required: string[];
      properties: { answers: { items: { required: string[] } } };
    };
    expect(s.required).toEqual(["answers", "peopleVisible"]);
    expect(s.properties.answers.items.required).toEqual(["q", "match", "confidence", "note"]);
  });
});

describe("deviceJsonSchema (P101)", () => {
  type S = { required: string[]; properties: { answers: { minItems?: number; maxItems?: number; items: { properties: { q: unknown } } } } };

  it("pins the answer count", () => {
    const s = deviceJsonSchema(3) as S;
    expect(s.properties.answers.minItems).toBe(3);
    expect(s.properties.answers.maxItems).toBe(3);
    expect(s.properties.answers.items.properties.q).toEqual({ type: "integer", minimum: 1, maximum: 3 });
    expect(s.required).toEqual(["answers", "peopleVisible"]);
  });

  it("without a count is DEVICE_JSON_SCHEMA", () => {
    const before = JSON.stringify(DEVICE_JSON_SCHEMA);
    expect(deviceJsonSchema()).toBe(DEVICE_JSON_SCHEMA);
    expect(deviceJsonSchema(0)).toBe(DEVICE_JSON_SCHEMA);
    deviceJsonSchema(2);
    expect(JSON.stringify(DEVICE_JSON_SCHEMA)).toBe(before);
  });
});

describe("parseDeviceReply", () => {
  const qs = buildQuestions(visual);

  it("parses a valid reply", () => {
    const r = parseDeviceReply(
      reply({ answers: [{ q: 1, match: true, confidence: 0.97, note: "flames" }], peopleVisible: 0 }),
      qs,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.personPresent).toBe(false);
    expect(r.value.answers.get(1)?.match).toBe(true);
    expect(r.unanswered).toEqual([2]);
  });

  it("reads peopleVisible > 0 as personPresent", () => {
    const r = parseDeviceReply(reply({ answers: [], peopleVisible: 2 }), qs);
    expect(r.ok && r.value.personPresent).toBe(true);
  });

  it("rejects non-JSON, missing or bad peopleVisible and non-array answers", () => {
    expect(parseDeviceReply("nope", qs).ok).toBe(false);
    expect(parseDeviceReply(reply({ answers: [] }), qs).ok).toBe(false);
    expect(parseDeviceReply(reply({ answers: [], peopleVisible: -1 }), qs).ok).toBe(false);
    expect(parseDeviceReply(reply({ answers: [], peopleVisible: true }), qs).ok).toBe(false);
    expect(parseDeviceReply(reply({ peopleVisible: 1, answers: {} }), qs).ok).toBe(false);
    expect(parseDeviceReply(reply([]), qs).ok).toBe(false);
  });

  it("ignores out-of-range q and keeps the first duplicate", () => {
    const r = parseDeviceReply(
      reply({
        peopleVisible: 1,
        answers: [
          { q: 9, match: true, confidence: 1, note: "" },
          { q: 1, match: true, confidence: 0.9, note: "first" },
          { q: 1, match: false, confidence: 0.1, note: "second" },
        ],
      }),
      qs,
    );
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.answers.has(9)).toBe(false);
    expect(r.value.answers.get(1)?.note).toBe("first");
  });

  it("skips malformed answer entries", () => {
    const r = parseDeviceReply(reply({ peopleVisible: 1, answers: [{ q: 1, match: "yes" }] }), qs);
    expect(r.ok).toBe(true);
    if (r.ok) expect(r.unanswered).toEqual([1, 2]);
  });

  it("clamps confidence to 0..1 and truncates note to 120 chars", () => {
    const r = parseDeviceReply(
      reply({
        peopleVisible: 1,
        answers: [
          { q: 1, match: true, confidence: 7, note: "x".repeat(500) },
          { q: 2, match: false, confidence: -1, note: "" },
        ],
      }),
      qs,
    );
    if (!r.ok) throw new Error("expected ok");
    expect(r.value.answers.get(1)?.confidence).toBe(1);
    expect(r.value.answers.get(1)?.note).toHaveLength(120);
    expect(r.value.answers.get(2)?.confidence).toBe(0);
  });
});

describe("isDeviceMatch", () => {
  it("needs match and confidence >= 0.5", () => {
    expect(isDeviceMatch({ q: 1, match: true, confidence: 0.5, note: "" })).toBe(true);
    expect(isDeviceMatch({ q: 1, match: true, confidence: 0.49, note: "" })).toBe(false);
    expect(isDeviceMatch({ q: 1, match: false, confidence: 0.99, note: "" })).toBe(false);
    expect(isDeviceMatch(undefined)).toBe(false);
  });
});

describe("box variant for cloud vision (P72)", () => {
  const qs = buildQuestions(visual);
  const box = (label: string) => ({ label, box_2d: [100, 100, 300, 300] });

  it("leaves the prompt unchanged when boxes are off", () => {
    expect(buildDevicePrompt(qs, { boxes: false })).toBe(buildDevicePrompt(qs));
    expect(buildDevicePrompt(qs)).not.toContain("box_2d");
  });

  it("asks for boxes and people when on", () => {
    const p = buildDevicePrompt(qs, { boxes: true });
    expect(p).toContain("box_2d");
    expect(p).toContain('"people"');
    expect(p).toContain("peopleVisible");
  });

  it("never puts boxes in Nano's schema", () => {
    expect(JSON.stringify(DEVICE_JSON_SCHEMA)).not.toContain("box");
  });

  it("adds boxes to the cloud schema only when on", () => {
    expect(JSON.stringify(deviceCloudSchema({ boxes: false }))).toBe(JSON.stringify(deviceCloudSchema()));
    expect(JSON.stringify(deviceCloudSchema())).not.toContain("box_2d");
    const on = JSON.parse(JSON.stringify(deviceCloudSchema({ boxes: true })));
    expect(on.properties.answers.items.properties.boxes).toBeDefined();
    expect(on.properties.people).toBeDefined();
  });

  it("maps matched answers' boxes to their first rule and adds people", () => {
    const r = parseDeviceReply(
      reply({
        answers: [
          { q: 1, match: true, confidence: 0.9, note: "", boxes: [box("flame")] },
          { q: 2, match: false, confidence: 0.1, note: "", boxes: [box("ghost")] },
        ],
        peopleVisible: 1,
        people: [box("person")],
      }),
      qs,
      { boxes: true },
    );
    expect(r.ok && r.value.boxes).toEqual([
      { label: "flame", box: [100, 100, 300, 300], kind: "rule", ruleId: qs[0].ruleIds[0] },
      { label: "person", box: [100, 100, 300, 300], kind: "person" },
    ]);
  });

  it("drops boxes of a low-confidence yes the router treats as no", () => {
    const r = parseDeviceReply(
      reply({ answers: [{ q: 1, match: true, confidence: 0.3, note: "", boxes: [box("flame")] }], peopleVisible: 0, people: [] }),
      qs,
      { boxes: true },
    );
    expect(r.ok && r.value.boxes).toEqual([]);
  });

  it("gives [] when box fields are missing, and no key without the option", () => {
    const text = reply({ answers: [{ q: 1, match: true, confidence: 0.9, note: "" }], peopleVisible: 0 });
    const on = parseDeviceReply(text, qs, { boxes: true });
    expect(on.ok && on.value.boxes).toEqual([]);
    const off = parseDeviceReply(text, qs);
    expect(off.ok && off.value).not.toHaveProperty("boxes");
  });
});

describe("boxes off matches the pre-P72 text (P75)", () => {
  // Generated once from commit 1aed17f^ (just before P72); see the fixture's _source.
  it("prompt and schemas", async () => {
    const pre = (await import("../preP72.fixture.json")).default;
    expect(buildDevicePrompt(buildQuestions(visual))).toBe(pre.devicePrompt);
    expect(JSON.stringify(deviceCloudSchema())).toBe(pre.deviceCloudSchema);
    expect(JSON.stringify(DEVICE_JSON_SCHEMA)).toBe(pre.deviceJsonSchema);
  });
});

describe("parseDeviceReply position fallback (P101)", () => {
  const qs3 = buildQuestions([...visual, byId("stove-left-on")]);
  const a = (q: number, match: boolean, confidence = match ? 0.9 : 0.05) => ({ q, match, confidence, note: "" });

  it("reads a repeated q by position", () => {
    const r = parseDeviceReply(reply({ answers: [a(1, false), a(2, false), a(1, true)], peopleVisible: 0 }), qs3);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.unanswered).toEqual([]);
    expect(r.value.answers.get(3)).toMatchObject({ q: 3, match: true });
    expect(r.value.answers.get(1)?.match).toBe(false);
  });

  it("keeps q order when every q is present", () => {
    const r = parseDeviceReply(reply({ answers: [a(2, true), a(1, false), a(3, true, 0.7)], peopleVisible: 0 }), qs3);
    expect(r.ok && r.unanswered).toEqual([]);
    if (!r.ok) return;
    expect(r.value.answers.get(1)?.match).toBe(false);
    expect(r.value.answers.get(2)?.match).toBe(true);
    expect(r.value.answers.get(3)?.confidence).toBe(0.7);
  });

  it("does not position-map a malformed item", () => {
    const r = parseDeviceReply(reply({ answers: [a(1, false), a(1, false), { q: 2, confidence: 0.5, note: "" }], peopleVisible: 0 }), qs3);
    expect(r.ok && r.unanswered).toEqual([2, 3]);
  });

  it("keeps labelled answers when the labels contradict the positions (review)", () => {
    // Out of order plus a repeat: position would move the fire match onto "person fallen".
    const r = parseDeviceReply(reply({ answers: [a(2, false), a(1, true), a(1, false)], peopleVisible: 0 }), qs3);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.value.answers.get(1)?.match).toBe(true);
    expect(r.value.answers.get(2)?.match).toBe(false);
    expect(r.unanswered).toEqual([3]);
  });

  it("keeps labelled answers for [1, 1, 2] (review)", () => {
    const r = parseDeviceReply(reply({ answers: [a(1, false), a(1, false), a(2, true)], peopleVisible: 0 }), qs3);
    expect(r.ok && r.value.answers.get(2)?.match).toBe(true);
    expect(r.ok && r.unanswered).toEqual([3]);
  });

  it("does not position-map when a malformed item was dropped (review)", () => {
    const r = parseDeviceReply(
      reply({ answers: [a(1, false), { q: 2, confidence: 0.5, note: "" }, a(2, false), a(1, true)], peopleVisible: 0 }),
      qs3,
    );
    expect(r.ok && r.unanswered).toEqual([3]);
    expect(r.ok && r.value.answers.get(3)).toBeUndefined();
  });

  it("leaves a short reply short", () => {
    const r = parseDeviceReply(reply({ answers: [a(1, false)], peopleVisible: 0 }), qs3);
    expect(r.ok && r.unanswered).toEqual([2, 3]);
  });
});
