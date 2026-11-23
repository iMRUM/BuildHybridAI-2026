import { describe, expect, it } from "vitest";
import type { CloudResult } from "../../../web/src/inference/cloud/types";
import type { Outcome } from "./metrics";
import { AUDIO_RULES, VISUAL_RULES } from "./plan";
import {
  clipVerdicts,
  compareMarkdown,
  keepDecision,
  LIVE_CONFIG,
  parseSweep,
  PRESETS,
  quotaOpen,
  reportMarkdown,
  type SweepRecord,
} from "./sweep";

const RULES = [...VISUAL_RULES, ...AUDIO_RULES];
const PROMPTS = [1, 2, 3, 4, 5, 6];
const t = () => 0.5;
const res = (ruleId: string, match: boolean): CloudResult => ({
  ok: true,
  ruleId,
  match,
  confidence: match ? 0.9 : 0.1,
  alertText: "",
  note: "",
  latencyMs: 1000,
  model: "m",
  promptVersion: 5,
  usage: null,
});
const row = (clipId: string, ruleId: string, label: boolean, match: boolean, repeat = 0, costUsd = 0.001): Outcome => ({
  clipId,
  ruleId,
  label,
  result: res(ruleId, match),
  repeat,
  costUsd,
  inputTokens: 100,
  outputTokens: 10,
});

describe("parseSweep customAudioWith (P69)", () => {
  const P69_RULES = [...RULES, "chainsaw-forest", "frogs-calling"];
  it("accepts own and builtin, rejects anything else", () => {
    expect(parseSweep([{ label: "m", customAudioWith: "builtin" }], RULES, PROMPTS).errors).toEqual([]);
    expect(parseSweep([{ label: "o", customAudioWith: "own" }], RULES, PROMPTS).errors).toEqual([]);
    expect(parseSweep([{ label: "x", customAudioWith: "other" }], RULES, PROMPTS).errors).toEqual(["x: customAudioWith must be own or builtin"]);
  });
  it("the P69 preset validates", () => {
    expect(parseSweep(PRESETS.p69, P69_RULES, [...PROMPTS, 7]).errors).toEqual([]);
  });
  it("the P69b preset is v8 describe-first: custom rules on both models and the mixed built-in check", () => {
    const { configs, errors } = parseSweep(PRESETS.p69b, P69_RULES, [...PROMPTS, 7, 8]);
    expect(errors).toEqual([]);
    expect(configs.map((c) => [c.label, c.model, c.promptVersion, c.repeats, c.customAudioWith ?? "own"])).toEqual([
      ["c-v8-lite", "gemini-3.5-flash-lite", 8, 2, "own"],
      ["c-v8-flash", "gemini-3.8-flash", 8, 2, "own"],
      ["b-v8-mixed", "gemini-3.5-flash-lite", 8, 3, "builtin"],
    ]);
  });
});

describe("parseSweep", () => {
  it("fills each entry from the live config", () => {
    const { configs, errors } = parseSweep([{ label: "a", frames: 3 }], RULES, PROMPTS);
    expect(errors).toEqual([]);
    expect(configs).toEqual([{ ...LIVE_CONFIG, label: "a", frames: 3 }]);
  });
  it("rejects out-of-range values, duplicate labels and unknown prompts", () => {
    expect(parseSweep([{ label: "a", frames: 7 }], RULES, PROMPTS).errors).toEqual(["a: frames must be 1–5"]);
    expect(parseSweep([{ label: "a" }, { label: "a" }], RULES, PROMPTS).errors).toEqual(["a: duplicate label"]);
    expect(parseSweep([{ label: "b", promptVersion: 9 }], RULES, PROMPTS).errors).toEqual(["b: unknown prompt version 9"]);
    expect(parseSweep([{ label: "c", thinking: "max" }], RULES, PROMPTS).errors).toEqual(["c: thinking must be auto, minimal, low or off"]);
    expect(parseSweep([{ label: "d", rules: ["nope"] }], RULES, PROMPTS).errors).toEqual(['d: unknown rule "nope"']);
    expect(parseSweep([{ label: "e", audioAfterMs: 5000 }], RULES, PROMPTS).errors).toEqual(["e: audioAfterMs must be 500–4000"]);
    expect(LIVE_CONFIG).toMatchObject({ audioBeforeMs: 2000, audioAfterMs: 3000 }); // P55: what the app ships
    expect(parseSweep({}, RULES, PROMPTS).errors).toEqual(["a sweep is a JSON list of configs"]);
  });
  it("rejects example sounds until they are available", () => {
    expect(parseSweep([{ label: "r", references: true }], RULES, PROMPTS).errors).toEqual(["r: references not available yet"]);
    expect(parseSweep([{ label: "r", references: true }], RULES, PROMPTS, { referencesAvailable: true }).errors).toEqual([]);
  });
  it("every preset parses with example sounds available", () => {
    // The harness page adds custom rule ids to its known rules at load (main.ts); P69's preset uses two and v7.
    for (const p of Object.values(PRESETS))
      expect(parseSweep(p, [...RULES, "chainsaw-forest", "frogs-calling"], [...PROMPTS, 7, 8], { referencesAvailable: true }).errors).toEqual([]);
  });
});

describe("quotaOpen", () => {
  it("closes at Sun 2026-11-22 23:59:59 PT (Mon 00:00 PT)", () => {
    expect(quotaOpen(Date.parse("2026-11-23T07:59:58Z"))).toBe(true);
    expect(quotaOpen(Date.parse("2026-11-23T08:00:00Z"))).toBe(false);
  });
});

describe("clipVerdicts", () => {
  const R = "baby-crying";
  it("needs a strict majority of repeats", () => {
    const v = clipVerdicts(
      [row("a", R, true, true, 0), row("a", R, true, false, 1), row("b", R, true, true, 0), row("b", R, true, true, 1), row("b", R, true, false, 2)],
      "cloud",
      t,
    );
    expect(v.get(R)!.get("a")).toBe(false);
    expect(v.get(R)!.get("b")).toBe(true);
  });
});

describe("keepDecision", () => {
  const R = "baby-crying";
  const v = (a: boolean, b: boolean) => clipVerdicts([row("a", R, true, a), row("b", R, true, b)], "cloud", t);
  it("keeps a cheaper change with the same verdicts", () => expect(keepDecision(v(true, false), v(true, false), 0.8)).toBe("keep"));
  it("keeps a gain with no loss up to 2x", () => expect(keepDecision(v(true, false), v(true, true), 1.9)).toBe("keep"));
  it("asks when a gain comes with a loss", () => expect(keepDecision(v(true, false), v(false, true), 1)).toBe("ask"));
  it("asks when a gain costs more than 2x", () => expect(keepDecision(v(true, false), v(true, true), 2.5)).toBe("ask"));
  it("drops a pricier change with no gain", () => expect(keepDecision(v(true, false), v(true, false), 1.2)).toBe("drop"));
});

describe("reportMarkdown", () => {
  it("lists every rule of every record with cloud and app precision/recall and $ per call", () => {
    const gated: Outcome = { ...row("m", "smoke-alarm", false, true), gate: { triggered: true, alarmPattern: null } };
    const r: SweepRecord = { config: { ...LIVE_CONFIG, label: "live" }, date: "d", complete: true, costUsd: 0.002, rows: [gated, row("s", "smoke-alarm", true, true)] };
    const md = reportMarkdown([r], t);
    expect(md).toContain("### live");
    expect(md).toContain("| rule | n+ | n− | cloud P | cloud R | app P | app R | $/row | errors |");
    // Cloud: 1 TP + 1 FP → P 50%; app drops the microwave → P 100%.
    expect(md).toContain("| smoke-alarm | 1 | 1 | 50% | 100% | 100% | 100% | $0.00100 | 0 |");
  });
});

describe("compareMarkdown", () => {
  const rec = (label: string, match: boolean): SweepRecord => ({
    config: { ...LIVE_CONFIG, label },
    date: "2026-11-21T00:00:00Z",
    complete: true,
    costUsd: 0.002,
    rows: [row("a", "baby-crying", true, match), row("v", "unattended-fire", true, true)],
  });
  it("has a header and one row per record; the first is the base", () => {
    const table = compareMarkdown([rec("live", true), rec("x", false)], t)
      .split("\n")
      .filter((l) => l.startsWith("|"));
    expect(table).toHaveLength(4);
    expect(table[2]).toContain("| live |");
    expect(table[2]).toContain("base");
    expect(table[3]).toContain("drop");
  });

  it("says n/a when a config shares no clip with the base (seen in the live smoke run)", () => {
    const visualOnly: SweepRecord = { ...rec("v", true), rows: [row("v", "unattended-fire", true, true, 0, 0.005)] };
    const audioOnly: SweepRecord = { ...rec("a", true), rows: [row("a", "baby-crying", true, true, 0, 0.0001)] };
    const table = compareMarkdown([audioOnly, visualOnly], t)
      .split("\n")
      .filter((l) => l.startsWith("|"));
    expect(table[3]).toContain("n/a");
  });

  it("compares cost on the clips both configs scored, not on everything each ran", () => {
    // The candidate only re-runs the visual clip, at the base's visual price: same verdicts, same cost → keep.
    const base: SweepRecord = { ...rec("base", true), rows: [row("a", "baby-crying", true, true, 0, 0.0001), row("v", "unattended-fire", true, true, 0, 0.005)] };
    const cand: SweepRecord = { ...rec("cand", true), rows: [row("v", "unattended-fire", true, true, 0, 0.005)] };
    const table = compareMarkdown([base, cand], t)
      .split("\n")
      .filter((l) => l.startsWith("|"));
    expect(table[3]).toContain("keep");
  });
});
