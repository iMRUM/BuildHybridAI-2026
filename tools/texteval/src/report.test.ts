import { describe, expect, it } from "vitest";
import { disagreements, summarize, toMarkdown, type CaseResult } from "./report";

const r = (o: Partial<CaseResult>): CaseResult => ({
  target: "nano",
  caseId: "r1",
  suite: "rules",
  pass: true,
  checks: [{ name: "ok", pass: true }],
  answer: "{}",
  latencyMs: 100,
  costUsd: null,
  judgeCostUsd: null,
  ...o,
});

describe("summarize", () => {
  it("counts passes and errors per target and suite", () => {
    const s = summarize([r({ caseId: "a" }), r({ caseId: "b" }), r({ caseId: "c", pass: false, error: "Nano unavailable", checks: [] })]);
    expect(s).toHaveLength(1);
    expect(s[0]).toMatchObject({ target: "nano", suite: "rules", n: 3, passed: 2, errors: 1 });
    expect(s[0].passRate).toBeCloseTo(2 / 3);
  });
  it("averages cost over answers that have one, and keeps the judge apart", () => {
    const s = summarize([r({ target: "m", costUsd: 0.001, judgeCostUsd: 0.01 }), r({ target: "m", caseId: "b", costUsd: 0.003 }), r({ target: "m", caseId: "c" })]);
    expect(s[0].costPerAnswerUsd).toBeCloseTo(0.002);
    expect(s[0].judgeCostUsd).toBeCloseTo(0.01);
  });
  it("reports per-check pass rates, judge means and latency percentiles", () => {
    const s = summarize([
      r({ suite: "logs", latencyMs: 100, checks: [{ name: "length", pass: true }], judge: { ok: true, faithful: 5, complete: 4, issue: "" } }),
      r({ suite: "logs", caseId: "b", latencyMs: 300, checks: [{ name: "length", pass: false }], judge: { ok: true, faithful: 3, complete: 2, issue: "x" } }),
    ]);
    expect(s[0].checkRates.length).toBeCloseTo(0.5);
    expect(s[0].judgeMeans).toEqual({ faithful: 4, complete: 3 });
    expect(s[0].p50Ms).toBe(200);
  });
  it("errors do not count towards latency", () => {
    const s = summarize([r({ latencyMs: 100 }), r({ caseId: "b", pass: false, error: "timeout", latencyMs: 60_000 })]);
    expect(s[0].p90Ms).toBe(100);
  });
});

describe("disagreements", () => {
  it("lists case ids whose pass differs between two targets, with repeats as majority", () => {
    const rows = [
      r({ target: "nano", caseId: "x", pass: true }),
      r({ target: "cloud", caseId: "x", pass: false }),
      r({ target: "nano", caseId: "y", pass: true }),
      r({ target: "cloud", caseId: "y", pass: true }),
    ];
    expect(disagreements(rows, "nano", "cloud")).toEqual(["x"]);
  });
});

describe("cloud retries (P56)", () => {
  it("counts them per target and shows them in the markdown", () => {
    const s = summarize([r({ suite: "logs", retried: true }), r({ suite: "logs", caseId: "b" })]);
    expect(s[0].retried).toBe(1);
    expect(toMarkdown(s, { date: "d", pricesChecked: "p", judgeModel: "j" })).toContain("1 cloud retry");
  });
});

describe("toMarkdown", () => {
  it("renders a row per target and suite with the meta line", () => {
    const md = toMarkdown(summarize([r({ costUsd: 0.0012 })]), { date: "2026-11-22", pricesChecked: "2026-11-18", judgeModel: "gemini-3.8-flash" });
    expect(md).toContain("2026-11-22");
    expect(md).toContain("gemini-3.8-flash");
    expect(md).toMatch(/\| nano \| rules \| 1\/1 \(100%\)/);
  });
});
