import { describe, expect, it } from "vitest";
import type { CloudResult } from "../../../web/src/inference/cloud/types";
import { bandSweep, perRuleBest, simulateHandoff } from "./cascade";
import type { Outcome } from "./metrics";
import { LIVE_CONFIG, type SweepRecord } from "./sweep";

const t = () => 0.5;
const res = (ruleId: string, match: boolean, confidence: number, model: string): CloudResult => ({
  ok: true,
  ruleId,
  match,
  confidence,
  alertText: "",
  note: "",
  latencyMs: 1000,
  model,
  promptVersion: 6,
  usage: null,
});
const failed = (ruleId: string): CloudResult => ({ ok: false, ruleId, reason: "timeout", message: "", latencyMs: 15000, model: "cheap", promptVersion: 6, usage: null });
const row = (clipId: string, ruleId: string, label: boolean, result: CloudResult, costUsd: number, repeat = 0): Outcome => ({
  clipId,
  ruleId,
  label,
  result,
  repeat,
  costUsd,
  inputTokens: 0,
  outputTokens: 0,
});
const rec = (label: string, rows: Outcome[]): SweepRecord => ({
  config: { ...LIVE_CONFIG, label },
  date: "d",
  complete: true,
  rows,
  costUsd: rows.reduce((a, r) => a + (r.costUsd ?? 0), 0),
});
const V = "unattended-fire";

describe("simulateHandoff", () => {
  const better = rec("better", [row("a", V, true, res(V, true, 0.95, "better"), 0.003), row("b", V, false, res(V, false, 0.05, "better"), 0.003)]);

  it("hands a doubtful verdict to the better model and pays for both calls", () => {
    const cheap = rec("cheap", [row("a", V, true, res(V, false, 0.5, "cheap"), 0.001)]);
    const out = simulateHandoff(cheap, better, [0.3, 0.8]);
    expect(out.rows[0].result.model).toBe("better");
    expect(out.rows[0].costUsd).toBeCloseTo(0.004);
    expect(out.config.label).toBe("cheap → better [0.3–0.8]");
  });

  it("keeps a confident cheap verdict and its cost", () => {
    const cheap = rec("cheap", [row("b", V, false, res(V, false, 0.05, "cheap"), 0.001)]);
    const out = simulateHandoff(cheap, better, [0.3, 0.8]);
    expect(out.rows[0].result.model).toBe("cheap");
    expect(out.rows[0].costUsd).toBeCloseTo(0.001);
  });

  it("hands off a failed cheap call", () => {
    const cheap = rec("cheap", [row("a", V, true, failed(V), 0)]);
    expect(simulateHandoff(cheap, better, [0.3, 0.8]).rows[0].result.model).toBe("better");
  });

  it("keeps the cheap verdict when the better run has no matching row", () => {
    const cheap = rec("cheap", [row("z", V, true, res(V, true, 0.5, "cheap"), 0.001)]);
    expect(simulateHandoff(cheap, better, [0.3, 0.8]).rows[0].result.model).toBe("cheap");
  });

  it("hands off a whole audio call when any of its rules is in doubt", () => {
    const cheap = rec("cheap", [
      row("s", "smoke-alarm", true, res("smoke-alarm", true, 0.99, "cheap"), 0.0005),
      row("s", "baby-crying", false, res("baby-crying", false, 0.5, "cheap"), 0.0005),
    ]);
    const good = rec("better", [
      row("s", "smoke-alarm", true, res("smoke-alarm", true, 0.9, "better"), 0.001),
      row("s", "baby-crying", false, res("baby-crying", false, 0.1, "better"), 0.001),
    ]);
    const out = simulateHandoff(cheap, good, [0.3, 0.8]);
    expect(out.rows.map((r) => r.result.model)).toEqual(["better", "better"]);
    expect(out.costUsd).toBeCloseTo(0.003);
  });

  it("matches rows by repeat", () => {
    const cheap = rec("cheap", [row("a", V, true, res(V, false, 0.5, "cheap"), 0.001, 1)]);
    const b = rec("better", [row("a", V, true, res(V, true, 0.9, "b0"), 0.003, 0), row("a", V, true, res(V, true, 0.9, "b1"), 0.003, 1)]);
    expect(simulateHandoff(cheap, b, [0.3, 0.8]).rows[0].result.model).toBe("b1");
  });
});

describe("bandSweep", () => {
  it("reports correct verdicts and cost for each band", () => {
    const cheap = rec("cheap", [row("a", V, true, res(V, false, 0.25, "cheap"), 0.001)]);
    const better = rec("better", [row("a", V, true, res(V, true, 0.95, "better"), 0.003)]);
    const out = bandSweep(cheap, better, t);
    expect(out.map((b) => b.band)).toEqual([
      [0.3, 0.7],
      [0.2, 0.8],
      [0.1, 0.9],
      [0, 1],
    ]);
    expect(out[0]).toMatchObject({ correct: 0 });
    expect(out[0].costUsd).toBeCloseTo(0.001);
    expect(out[1]).toMatchObject({ correct: 1 });
    expect(out[1].costUsd).toBeCloseTo(0.004);
  });
});

describe("perRuleBest", () => {
  it("picks the record with most correct clips per rule, the cheaper on a tie", () => {
    const a = rec("a", [row("x", V, true, res(V, true, 0.9, "m"), 0.002)]);
    const b = rec("b", [row("x", V, true, res(V, true, 0.9, "m"), 0.001)]);
    const c = rec("c", [row("x", V, true, res(V, false, 0.1, "m"), 0.0001)]);
    expect(perRuleBest([a, b, c], t)).toEqual({ [V]: "b" });
  });
});
