import { describe, expect, it } from "vitest";
import type { ClipEntry } from "./manifest";
import type { CloudResult, Usage } from "../../../web/src/inference/cloud/types";
import { AUDIO_RULES, callCostUsd, estimateJobUsd, estimateRunUsd, planJobs } from "./plan";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { BUILTIN_IDS } from "../../../web/src/rules/builtins";
import { parseCustomRules } from "./customRules";
import { validateManifest } from "./manifest";

const fireClip: ClipEntry = {
  id: "candle",
  file: "x.mp4",
  modality: "visual",
  labels: { "unattended-fire": true },
  room: "R",
  unattended: true,
  frames: { startSec: 0, count: 4, spacingMs: 500 },
};
const attendedFire: ClipEntry = { ...fireClip, id: "att", labels: { "fire-attended": true }, unattended: false };
const kneel: ClipEntry = { ...fireClip, id: "kneel", file: "k.jpg", frames: undefined, labels: { "unattended-fire": false, "person-fallen": false } };
const audio: ClipEntry = { id: "a", file: "a.mp3", modality: "audio", labels: { "smoke-alarm": true, "baby-crying": false }, room: "H" };
const all = ["unattended-fire", "fire-attended", "person-fallen", "smoke-alarm", "baby-crying"];

describe("planJobs", () => {
  it("asks one fire question per visual clip, scored against its fire label", () => {
    const jobs = planJobs([fireClip, attendedFire], all, 1);
    expect(jobs.map((j) => [j.clipId, j.kind, j.callRuleIds, j.score])).toEqual([
      ["candle", "visual", ["unattended-fire"], { "unattended-fire": true }],
      ["att", "visual", ["fire-attended"], { "fire-attended": true }],
    ]);
  });

  it("numbers repeats and caps frames at the config's count (P46)", () => {
    const jobs = planJobs([fireClip], all, 2, 2);
    expect(jobs.map((j) => [j.repeat, j.frames])).toEqual([
      [0, 2],
      [1, 2],
    ]);
    expect(planJobs([fireClip], all, 1)[0].frames).toBe(4);
  });

  it("adds a separate fall call when the clip is labelled for it", () => {
    const jobs = planJobs([kneel], all, 1);
    expect(jobs.map((j) => j.callRuleIds[0])).toEqual(["unattended-fire", "person-fallen"]);
    expect(jobs[0].frames).toBe(1);
  });

  it("a clip labelled stove-left-on plans one visual job calling stove-left-on", () => {
    const stove: ClipEntry = { ...fireClip, id: "stove", labels: { "stove-left-on": true } };
    const jobs = planJobs([stove], [...all, "stove-left-on"], 1);
    expect(jobs.map((j) => [j.kind, j.callRuleIds, j.score])).toEqual([["visual", ["stove-left-on"], { "stove-left-on": true }]]);
  });

  it("makes one audio call with every selected audio rule", () => {
    const [j] = planJobs([audio], all, 1);
    expect(j.callRuleIds).toEqual(["smoke-alarm", "baby-crying"]);
    expect(j.score).toEqual({ "smoke-alarm": true, "baby-crying": false });
  });

  it("skips rules that are not selected and repeats jobs", () => {
    expect(planJobs([audio], ["smoke-alarm"], 1)[0].callRuleIds).toEqual(["smoke-alarm"]);
    expect(planJobs([audio], ["smoke-alarm"], 1)[0].score).toEqual({ "smoke-alarm": true });
    expect(planJobs([fireClip], ["smoke-alarm"], 1)).toEqual([]);
    expect(planJobs([fireClip, audio], all, 3)).toHaveLength(6);
  });
});

describe("planJobs with custom rules (P53)", () => {
  const repo = join(fileURLToPath(import.meta.url), "../../../..");
  const custom = parseCustomRules(JSON.parse(readFileSync(join(repo, "tools/harness/clips/custom-rules.json"), "utf8")), BUILTIN_IDS).rules;
  const customIds = custom.map((r) => r.id);
  const turtle: ClipEntry = { id: "t", file: "t.jpg", modality: "visual", labels: { "turtle-hatched": true }, room: "Beach" };
  const forest: ClipEntry = { id: "f", file: "f.mp3", modality: "audio", labels: { "chainsaw-forest": true, "frogs-calling": false }, room: "Forest" };

  it("leaves the current manifest's jobs unchanged", () => {
    const manifest = JSON.parse(readFileSync(join(repo, "tools/harness/clips/manifest.json"), "utf8"));
    const clips = validateManifest(manifest, [...BUILTIN_IDS, ...customIds]).clips.filter((c) => Object.keys(c.labels).every((k) => BUILTIN_IDS.includes(k)));
    const builtinSel = [...BUILTIN_IDS];
    expect(planJobs(clips, [...builtinSel, ...customIds], 1, 5, custom)).toEqual(planJobs(clips, builtinSel, 1));
  });

  it("asks a custom visual rule as its own question", () => {
    expect(planJobs([turtle], customIds, 1, 5, custom).map((j) => [j.kind, j.callRuleIds, j.score])).toEqual([
      ["visual", ["turtle-hatched"], { "turtle-hatched": true }],
    ]);
    expect(planJobs([turtle], ["dangerous-waves"], 1, 5, custom)).toEqual([]);
  });

  it("asks custom audio rules in one call of their own, without the built-in audio rules", () => {
    const jobs = planJobs([forest], [...all, ...customIds], 1, 5, custom);
    expect(jobs.map((j) => [j.kind, j.callRuleIds, j.score])).toEqual([
      ["audio", ["chainsaw-forest", "frogs-calling"], { "chainsaw-forest": true, "frogs-calling": false }],
    ]);
  });

  it("gives a clip with built-in and custom audio labels two separate calls", () => {
    const both: ClipEntry = { ...forest, labels: { "smoke-alarm": false, "chainsaw-forest": true } };
    expect(planJobs([both], [...all, ...customIds], 1, 5, custom).map((j) => j.callRuleIds)).toEqual([
      ["smoke-alarm", "baby-crying"],
      ["chainsaw-forest", "frogs-calling"],
    ]);
  });
});

describe("planJobs customAudioWith builtin (P69)", () => {
  const repo = join(fileURLToPath(import.meta.url), "../../../..");
  const custom = parseCustomRules(JSON.parse(readFileSync(join(repo, "tools/harness/clips/custom-rules.json"), "utf8")), BUILTIN_IDS).rules;
  const frogsOnly = custom.filter((r) => r.id === "frogs-calling");
  const sel = [...AUDIO_RULES, "frogs-calling"];
  const smoke: ClipEntry = { id: "s", file: "s.wav", modality: "audio", labels: { "smoke-alarm": true }, room: "Kitchen" };
  const pond: ClipEntry = { id: "p", file: "p.mp3", modality: "audio", labels: { "frogs-calling": false }, room: "Forest" };

  it("builtin mode: a built-in audio clip asks customs too but scores built-ins only", () => {
    expect(planJobs([smoke], sel, 1, 5, frogsOnly, "builtin").map((j) => [j.callRuleIds, j.score])).toEqual([
      [[...AUDIO_RULES, "frogs-calling"], { "smoke-alarm": true }],
    ]);
  });

  it("builtin mode: a custom clip is scored on its custom label", () => {
    expect(planJobs([pond], sel, 1, 5, frogsOnly, "builtin").map((j) => [j.callRuleIds, j.score])).toEqual([
      [[...AUDIO_RULES, "frogs-calling"], { "frogs-calling": false }],
    ]);
  });

  it("own mode is unchanged", () => {
    const own = planJobs([smoke, pond], sel, 1, 5, frogsOnly, "own");
    expect(own.map((j) => j.callRuleIds)).toEqual([[...AUDIO_RULES], ["frogs-calling"]]);
    expect(own).toEqual(planJobs([smoke, pond], sel, 1, 5, frogsOnly));
  });
});

describe("callCostUsd", () => {
  const meta = { latencyMs: 5, model: "gemini-3.5-flash-lite", promptVersion: 1 };
  const failed = (reason: "unavailable" | "quota" | "timeout" | "invalid_response", usage: Usage | null = null): CloudResult => ({
    ok: false,
    ruleId: "smoke-alarm",
    reason,
    message: "",
    usage,
    ...meta,
  });
  const job = planJobs([audio], all, 1)[0];

  it("charges nothing when the call never reached the model", () => {
    expect(callCostUsd([failed("unavailable"), failed("unavailable")], job, "gemini-3.5-flash-lite")).toBe(0);
    expect(callCostUsd([failed("quota")], job, "gemini-3.5-flash-lite")).toBe(0);
  });

  it("charges real usage when the model answered", () => {
    const usage = { inputTokens: 1_000_000, outputTokens: 0 };
    expect(callCostUsd([failed("invalid_response", usage)], job, "gemini-3.5-flash-lite")).toBeCloseTo(0.3);
  });

  it("charges the estimate for a timeout, since the model may have run", () => {
    expect(callCostUsd([failed("timeout")], job, "gemini-3.5-flash-lite")).toBeCloseTo(estimateJobUsd(job, "gemini-3.5-flash-lite"));
  });
});

describe("estimateRunUsd", () => {
  it("sums per-call estimates for a priced model and throws for an unknown one", () => {
    const jobs = planJobs([fireClip, audio], all, 1);
    expect(estimateRunUsd(jobs, "gemini-3.5-flash-lite")).toBeGreaterThan(0);
    expect(() => estimateRunUsd(jobs, "nope")).toThrow();
  });
});
