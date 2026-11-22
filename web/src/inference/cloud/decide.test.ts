import { describe, expect, it } from "vitest";
import { decide, DEFAULT_THRESHOLD, thresholdFor, toCloudVerdict } from "./decide";
import type { CloudResult } from "./types";

const ok = (match: boolean, confidence: number): Extract<CloudResult, { ok: true }> => ({
  ok: true,
  ruleId: "unattended-fire",
  match,
  confidence,
  alertText: "Fire in the Kitchen.",
  note: "flame",
  latencyMs: 1200,
  model: "m",
  promptVersion: 1,
  usage: { inputTokens: 1, outputTokens: 1 },
});

describe("decide", () => {
  it("confirms a match at or above the threshold", () => {
    expect(decide(ok(true, 0.6), 0.5)).toBe("confirmed");
    expect(decide(ok(true, 0.5), 0.5)).toBe("confirmed");
  });
  it("dismisses a weak match or a no", () => {
    expect(decide(ok(true, 0.4), 0.5)).toBe("dismissed");
    expect(decide(ok(false, 0.9), 0.5)).toBe("dismissed");
  });
  it("is undecided when the cloud failed", () => {
    const fail: CloudResult = { ok: false, ruleId: "x", reason: "quota", message: "", latencyMs: 1, model: "m", promptVersion: 1, usage: null };
    expect(decide(fail)).toBe("undecided");
  });
  it("uses the rule threshold when none is given", () => {
    expect(decide(ok(true, thresholdFor("unattended-fire")))).toBe("confirmed");
  });
});

describe("thresholdFor", () => {
  it("defaults for unknown rules", () => {
    expect(thresholdFor("unknown-custom")).toBe(DEFAULT_THRESHOLD);
    expect(DEFAULT_THRESHOLD).toBe(0.5);
  });
});

describe("toCloudVerdict", () => {
  it("keeps exactly the CloudVerdict fields", () => {
    const v = toCloudVerdict(ok(true, 0.8));
    expect(Object.keys(v).sort()).toEqual(["confidence", "latencyMs", "match", "note"]);
    expect(v).toEqual({ match: true, confidence: 0.8, note: "flame", latencyMs: 1200 });
  });
});
