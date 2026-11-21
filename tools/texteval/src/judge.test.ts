import { describe, expect, it } from "vitest";
import type { LogCase } from "./cases";
import { JUDGE_JSON_SCHEMA, judgePasses, judgePrompt, parseJudge } from "./judge";

const c: LogCase = {
  id: "a1",
  kind: "ask",
  question: "Was there a fall?",
  events: [],
  expect: { mention: [], notMention: [], dontKnow: false, facts: "One fall in the Hallway at 16:00." },
};

describe("judgePrompt", () => {
  it("contains the log text, the question, the facts and the answer verbatim", () => {
    const p = judgePrompt(c, "LOG-TEXT-123", "Yes, in the hallway.");
    for (const s of ["LOG-TEXT-123", "Was there a fall?", "One fall in the Hallway at 16:00.", "Yes, in the hallway."]) expect(p).toContain(s);
  });
  it("tells the judge the window the assistant was told about", () => {
    expect(judgePrompt(c, "L", "A")).toContain("covers the last 24 hours");
    expect(judgePrompt({ ...c, kind: "digest", windowHours: 8, question: undefined }, "L", "A")).toContain("covers the last 8 hours");
  });
  it("a digest prompt says it is a summary, not a question", () => {
    expect(judgePrompt({ ...c, kind: "digest", question: undefined }, "L", "A").toLowerCase()).toContain("summary");
  });
});

describe("parseJudge", () => {
  it("accepts integers 1-5 and an issue", () => {
    expect(parseJudge('{"faithful":5,"complete":4,"issue":""}')).toEqual({ ok: true, faithful: 5, complete: 4, issue: "" });
  });
  it("rejects non-JSON", () => expect(parseJudge("nope").ok).toBe(false));
  it("rejects out-of-range and non-integer scores", () => {
    expect(parseJudge('{"faithful":7,"complete":4,"issue":""}').ok).toBe(false);
    expect(parseJudge('{"faithful":4.5,"complete":4,"issue":""}').ok).toBe(false);
    expect(parseJudge('{"faithful":4}').ok).toBe(false);
  });
  it("a missing issue becomes empty", () => {
    expect(parseJudge('{"faithful":3,"complete":3}')).toEqual({ ok: true, faithful: 3, complete: 3, issue: "" });
  });
});

describe("judgePasses", () => {
  it("needs faithful ≥ 4 and complete ≥ 3", () => {
    expect(judgePasses({ ok: true, faithful: 4, complete: 3, issue: "" })).toBe(true);
    expect(judgePasses({ ok: true, faithful: 3, complete: 5, issue: "" })).toBe(false);
    expect(judgePasses({ ok: true, faithful: 5, complete: 2, issue: "" })).toBe(false);
    expect(judgePasses({ ok: false, error: "x" })).toBe(false);
  });
  it("the JSON schema requires both scores", () => {
    expect(JUDGE_JSON_SCHEMA.required).toEqual(expect.arrayContaining(["faithful", "complete"]));
  });
});
