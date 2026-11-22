import { describe, expect, it } from "vitest";
import { compactLog } from "./compact";
import { demoEvents } from "./fixtures";
import { askPickPrompt, askPrompt, digestPickPrompt, digestPrompt, MAX_QUESTION_CHARS } from "./prompts";

const NOW = Date.UTC(2026, 10, 21, 18, 0);
const log = compactLog(demoEvents(NOW), { now: NOW, timeZone: "UTC" });

describe("digestPrompt", () => {
  const p = digestPrompt(log, { from: NOW - 86_400_000, now: NOW, timeZone: "UTC" });
  it("wraps the log and asks for a short summary, most serious first", () => {
    expect(p).toContain(`<log>\n${log.text}\n</log>`);
    expect(p).toContain("most serious first");
    expect(p).toContain("2-4");
    expect(p).toContain("Mention every type of real event at least briefly");
  });
  it("says not to greet or sign off (P48: Nano opened with \"Good evening\")", () => {
    expect(p).toContain("Do not greet");
  });
  it("never mentions images", () => {
    expect(p).not.toMatch(/image|frame|photo/i);
  });
});

describe("pick prompts (P56)", () => {
  it("both explain line numbers, the three answers and the limit", () => {
    for (const p of [digestPickPrompt(log, { from: NOW - 6 * 3_600_000, now: NOW, timeZone: "UTC" }), askPickPrompt(log, "  Was there a fall?  ", NOW, "UTC")]) {
      expect(p).toContain(log.text);
      for (const s of ["line numbers", '"events"', '"none"', '"unknown"', "at most 3"]) expect(p).toContain(s);
      expect(p).not.toMatch(/image|frame|photo/i);
    }
  });
  it("Ask keeps the question and P48's none/unknown rule", () => {
    const p = askPickPrompt(log, "  Was there a fall?  ", NOW, "UTC");
    expect(p).toContain("<question>Was there a fall?</question>");
    expect(p).toMatch(/yes\/no question[^.]*"reply"/);
    // P56 eval a04/a12: "none" only for a room or "anything at all"; a specific thing no line is about is "unknown".
    expect(p).toMatch(/"none" only/);
    expect(p).toMatch(/a dog on the sofa, a lock[^.]*"unknown"/);
  });
});

describe("askPrompt", () => {
  it("includes the trimmed question and the log", () => {
    const p = askPrompt(log, "  Was there a fall?  ", NOW, "UTC");
    expect(p).toContain("<question>Was there a fall?</question>");
    expect(p).toContain(log.text);
    expect(p).toContain("I don't know");
    expect(p).toContain("Only when you don't know");
    expect(p).not.toMatch(/image|frame|photo/i);
  });
  // P48 eval a08/a10: every model said "I don't know" to "Was there anything in the nursery?"
  // and "Was there any problem today?" when the log simply had no such events.
  it("says no events in a room or window is an answer, unlike something no rule watches", () => {
    const p = askPrompt(log, "Was there anything in the nursery?", NOW, "UTC");
    expect(p).toContain("nothing was detected");
    expect(p).toMatch(/something the log never mentions/);
  });
  it("cuts a long question", () => {
    const p = askPrompt(log, "x".repeat(1000), NOW, "UTC");
    expect(p).toContain(`<question>${"x".repeat(MAX_QUESTION_CHARS)}</question>`);
  });
  it("states the current time", () => {
    expect(askPrompt(log, "hi", NOW, "UTC")).toContain("Sat, 21 Nov 2026, 18:00");
  });
});
