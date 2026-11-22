import { describe, expect, it, vi } from "vitest";
import type { CloudResult } from "../../../web/src/inference/cloud/types";
import { createBudget } from "./budget";
import type { Job } from "./plan";
import { costUsd } from "./pricing";
import { runConfigWith, type RunDeps } from "./runner";
import { LIVE_CONFIG, QUOTA_ENDS_MS } from "./sweep";

const AUDIO = ["smoke-alarm", "baby-crying", "glass-breaking", "call-for-help"];
const audioJob = (clipId: string, score: Record<string, boolean> = { "smoke-alarm": true, "baby-crying": false }): Job => ({
  clipId,
  kind: "audio",
  callRuleIds: AUDIO,
  score,
  frames: 0,
  repeat: 0,
});
const ok = (ruleId: string, usage: CloudResult["usage"] = null): CloudResult => ({
  ok: true,
  ruleId,
  match: false,
  confidence: 0.05,
  alertText: "",
  note: "",
  latencyMs: 900,
  model: LIVE_CONFIG.model,
  promptVersion: 5,
  usage,
});
const usage = { inputTokens: 600, outputTokens: 120 };

function deps(over: Partial<RunDeps> = {}): RunDeps {
  return {
    jobs: [audioJob("a"), audioJob("b")],
    runJob: vi.fn(async () => ({ results: AUDIO.map((id, i) => ok(id, i === 0 ? usage : null)), gate: { triggered: true, alarmPattern: null } })),
    now: () => QUOTA_ENDS_MS - 60_000,
    onQuota: true,
    budget: createBudget(null, Infinity),
    stopRequested: () => false,
    onProgress: () => {},
    ...over,
  };
}

describe("runConfigWith", () => {
  it("stops before the next call once the quota has closed, mid-config", async () => {
    let t = QUOTA_ENDS_MS - 1;
    const d = deps({ now: () => t, runJob: vi.fn(async () => ((t = QUOTA_ENDS_MS + 1), { results: AUDIO.map((id) => ok(id)) })) });
    const rec = await runConfigWith(LIVE_CONFIG, d);
    expect(d.runJob).toHaveBeenCalledTimes(1);
    expect(rec).toMatchObject({ complete: false, error: "quota closed" });
  });

  it("checks the quota before loading anything for the config (no TTS call after the deadline)", async () => {
    const prepare = vi.fn(async () => {});
    const rec = await runConfigWith(LIVE_CONFIG, deps({ now: () => QUOTA_ENDS_MS + 1, prepare }));
    expect(prepare).not.toHaveBeenCalled();
    expect(rec.error).toBe("quota closed");
  });

  it("reports a model with no price as an error without calling it", async () => {
    const d = deps();
    const rec = await runConfigWith({ ...LIVE_CONFIG, model: "gemini-unknown" }, d);
    expect(d.runJob).not.toHaveBeenCalled();
    expect(rec).toMatchObject({ complete: false, error: "no price for gemini-unknown in pricing.ts" });
  });

  it("counts an audio call's cost once and splits cost and tokens over its scored rows", async () => {
    const rec = await runConfigWith(LIVE_CONFIG, deps({ jobs: [audioJob("a")] }));
    const call = costUsd(usage, LIVE_CONFIG.model);
    expect(rec.costUsd).toBeCloseTo(call);
    expect(rec.rows).toHaveLength(2); // only the two labelled rules are scored
    for (const r of rec.rows) {
      expect(r.costUsd).toBeCloseTo(call / 2);
      expect(r.inputTokens).toBe(300);
      expect(r.outputTokens).toBe(60);
      expect(r.gate).toEqual({ triggered: true, alarmPattern: null });
    }
    expect(rec.complete).toBe(true);
  });

  it("a clip that cannot be read is an error row, not the end of the run", async () => {
    const d = deps({ runJob: vi.fn(async () => Promise.reject(new Error("video never loaded"))) });
    const rec = await runConfigWith(LIVE_CONFIG, d);
    expect(d.runJob).toHaveBeenCalledTimes(2);
    expect(rec.complete).toBe(true);
    expect(rec.costUsd).toBe(0);
    expect(rec.rows[0].result).toMatchObject({ ok: false, reason: "unavailable", message: expect.stringContaining("video never loaded") });
  });

  it("stops on request with a partial record", async () => {
    const rec = await runConfigWith(LIVE_CONFIG, deps({ stopRequested: () => true }));
    expect(rec).toMatchObject({ complete: false, error: "stopped", rows: [] });
  });

  it("a failed preparation (example sounds) ends the config with that error", async () => {
    const rec = await runConfigWith(LIVE_CONFIG, deps({ prepare: async () => Promise.reject(new Error("no audio")) }));
    expect(rec).toMatchObject({ complete: false, error: "references: Error: no audio" });
  });
});
