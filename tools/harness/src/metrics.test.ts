import { describe, expect, it } from "vitest";
import type { CloudResult } from "../../../web/src/inference/cloud/types";
import { scoreRun, toMarkdown, type Outcome } from "./metrics";

const ok = (ruleId: string, match: boolean, latencyMs = 1000): CloudResult => ({
  ok: true,
  ruleId,
  match,
  confidence: match ? 0.9 : 0.1,
  alertText: "",
  note: "",
  latencyMs,
  model: "m",
  promptVersion: 1,
  usage: null,
});
const fail = (ruleId: string, reason: "quota" | "invalid_response"): CloudResult => ({
  ok: false,
  ruleId,
  reason,
  message: "",
  latencyMs: 10,
  model: "m",
  promptVersion: 1,
  usage: null,
});
const o = (clipId: string, ruleId: string, label: boolean, result: CloudResult): Outcome => ({ clipId, ruleId, label, result });
const t = () => 0.5;

describe("scoreRun", () => {
  const R = "unattended-fire";
  const outcomes = [
    o("a", R, true, ok(R, true)),
    o("b", R, true, ok(R, true)),
    o("c", R, true, ok(R, true)),
    o("d", R, true, ok(R, false)), // FN
    o("e", R, false, ok(R, true)), // FP
    o("f", R, false, ok(R, false)),
    o("g", R, false, ok(R, false)),
    o("h", R, true, fail(R, "quota")),
    o("i", R, false, fail(R, "invalid_response")),
  ];

  it("computes precision and recall from decided outcomes", () => {
    const [s] = scoreRun(outcomes, t);
    expect(s).toMatchObject({ ruleId: R, tp: 3, fp: 1, fn: 1, tn: 2, errors: 1, invalid: 1 });
    expect(s.precision).toBeCloseTo(0.75);
    expect(s.recall).toBeCloseTo(0.75);
    expect(s.enough).toBe(true);
  });

  it("gives null recall when there are no positives", () => {
    const [s] = scoreRun([o("x", "smoke-alarm", false, ok("smoke-alarm", false))], t);
    expect(s.recall).toBeNull();
    expect(s.precision).toBeNull();
    expect(s.enough).toBe(false);
  });

  it("reports latency percentiles", () => {
    const [s] = scoreRun([1000, 2000, 3000, 4000].map((ms, i) => o(`c${i}`, R, true, ok(R, true, ms))), t);
    expect(s.p50Ms).toBe(2500);
    expect(s.p95Ms).toBeGreaterThanOrEqual(3800);
  });
});

describe("toMarkdown", () => {
  it("renders a row per rule and flags small samples", () => {
    const stats = scoreRun(
      [o("a", "unattended-fire", true, ok("unattended-fire", true)), o("b", "unattended-fire", true, ok("unattended-fire", true))],
      t,
    );
    const md = toMarkdown(stats, { model: "m", promptVersion: 1, date: "2026-11-18", costUsd: 0.01, thresholds: {} });
    expect(md).toContain("| unattended-fire |");
    expect(md).toContain("n too small");
    expect(md).toContain("m");
  });
});
