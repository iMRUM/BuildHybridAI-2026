// P46 sweep: run configs, presets, the quota cutoff, the keep rule and the comparison table.
// Spec: docs/superpowers/specs/2026-11-21-p46-cost-quality-sweep-design.md §5.2–5.4.
import type { ThinkingMode } from "../../../web/src/inference/cloud/verifier";
import { appDecision, scoreRun, usd, type Column, type Outcome } from "./metrics";
import { decide } from "../../../web/src/inference/cloud/decide";
import { AUDIO_RULES, VISUAL_RULES, type CustomAudioWith } from "./plan";
import { TRIGGER_DEFAULTS } from "../../../web/src/triggers/defaults";

export type RunConfig = {
  label: string;
  model: string;
  promptVersion: number;
  thinking: ThinkingMode;
  /** Last N frames of each clip's frame spec (1–5). */
  frames: number;
  jpegMaxSide: number;
  jpegQuality: number;
  /** Audio before the trigger (app: clipBeforeMs 2000). */
  audioBeforeMs: number;
  /** Audio after the trigger (app: clipAfterMs 3000). */
  audioAfterMs: number;
  /** Harness-only example sounds before the clip (P46 Task 7). */
  references: boolean;
  rules: string[];
  repeats: number;
  /** P69: "builtin" asks custom audio rules inside the built-in audio call, as the app does. Absent: "own". */
  customAudioWith?: CustomAudioWith;
};

/** P69: the two P53 custom audio rules (tools/harness/clips/custom-rules.json). */
export const P53_AUDIO = ["chainsaw-forest", "frogs-calling"];

/** What the hosted app runs (P55, 2026-11-22: audio 2 s before + 3 s after the trigger). */
export const LIVE_CONFIG: RunConfig = {
  label: "live",
  model: "gemini-3.5-flash-lite",
  promptVersion: 5,
  thinking: "auto",
  frames: 5,
  jpegMaxSide: 640,
  jpegQuality: 0.8,
  audioBeforeMs: TRIGGER_DEFAULTS.clipBeforeMs,
  audioAfterMs: TRIGGER_DEFAULTS.clipAfterMs,
  references: false,
  rules: [...VISUAL_RULES, ...AUDIO_RULES],
  repeats: 3,
};

/** Spec §5.4. Each entry overrides LIVE_CONFIG; edit the JSON in the page before running. */
export const PRESETS: Record<"baseline" | "price" | "accuracy" | "final" | "p69" | "p69b", Partial<RunConfig>[]> = {
  baseline: [{ label: "live" }],
  price: [
    { label: "think-off", thinking: "off", repeats: 2 },
    { label: "think-low", thinking: "low", repeats: 2 },
    { label: "frames-1", frames: 1, rules: VISUAL_RULES, repeats: 2 },
    { label: "frames-3", frames: 3, rules: VISUAL_RULES, repeats: 2 },
    { label: "jpeg-384", jpegMaxSide: 384, rules: VISUAL_RULES, repeats: 2 },
    { label: "jpeg-960", jpegMaxSide: 960, rules: VISUAL_RULES, repeats: 2 },
    { label: "audio-3s", audioBeforeMs: 2000, rules: AUDIO_RULES, repeats: 2 },
    { label: "audio-2+3", audioBeforeMs: 2000, audioAfterMs: 3000, rules: AUDIO_RULES, repeats: 2 },
    { label: "audio-1+4", audioBeforeMs: 1000, audioAfterMs: 4000, rules: AUDIO_RULES, repeats: 2 },
  ],
  accuracy: [
    { label: "v6", promptVersion: 6, rules: AUDIO_RULES, repeats: 2 },
    { label: "v6-refs", promptVersion: 6, references: true, rules: AUDIO_RULES, repeats: 2 },
    { label: "flash-v6", model: "gemini-3.8-flash", promptVersion: 6, repeats: 2 },
  ],
  final: [{ label: "final" }],
  // P69: custom audio over-fire (spec docs/superpowers/specs/2026-11-23-p69-custom-audio-over-fire-design.md).
  p69: [
    { label: "c-v5-lite", promptVersion: 5, rules: P53_AUDIO, repeats: 2 },
    { label: "c-v7-lite", promptVersion: 7, rules: P53_AUDIO, repeats: 2 },
    { label: "c-v7-flash", model: "gemini-3.8-flash", promptVersion: 7, rules: P53_AUDIO, repeats: 2 },
    { label: "b-v5", promptVersion: 5, rules: AUDIO_RULES, repeats: 3 },
    { label: "b-v7-mixed", promptVersion: 7, rules: [...AUDIO_RULES, ...P53_AUDIO], customAudioWith: "builtin", repeats: 3 },
  ],
  // P69 sweep 2: describe-first (prompt v8), after v7 missed the bar.
  p69b: [
    { label: "c-v8-lite", promptVersion: 8, rules: P53_AUDIO, repeats: 2 },
    { label: "c-v8-flash", model: "gemini-3.8-flash", promptVersion: 8, rules: P53_AUDIO, repeats: 2 },
    { label: "b-v8-mixed", promptVersion: 8, rules: [...AUDIO_RULES, ...P53_AUDIO], customAudioWith: "builtin", repeats: 3 },
  ],
};

/** The quota project is free until Sun 2026-11-22 23:59:59 PT (PST, UTC−8); after that it bills. */
export const QUOTA_ENDS_MS = Date.parse("2026-11-23T07:59:59Z");
export const quotaOpen = (nowMs: number): boolean => nowMs <= QUOTA_ENDS_MS;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const THINKING: ThinkingMode[] = ["auto", "minimal", "low", "off"];

export function parseSweep(
  json: unknown,
  knownRules: string[],
  knownPrompts: number[],
  opts: { referencesAvailable?: boolean } = {},
): { configs: RunConfig[]; errors: string[] } {
  if (!Array.isArray(json)) return { configs: [], errors: ["a sweep is a JSON list of configs"] };
  const configs: RunConfig[] = [];
  const errors: string[] = [];
  const labels = new Set<string>();
  json.forEach((entry, i) => {
    if (!isObj(entry)) return errors.push(`#${i}: not an object`);
    const c = { ...LIVE_CONFIG, ...entry } as RunConfig;
    const id = typeof c.label === "string" && c.label ? c.label : `#${i}`;
    const before = errors.length;
    const err = (m: string) => errors.push(`${id}: ${m}`);
    const range = (k: keyof RunConfig, lo: number, hi: number, int = false) => {
      const v = c[k];
      if (typeof v !== "number" || !Number.isFinite(v) || v < lo || v > hi || (int && !Number.isInteger(v))) err(`${k} must be ${lo}–${hi}`);
    };
    if (typeof entry.label !== "string" || !entry.label) err("missing label");
    else if (labels.has(entry.label)) err("duplicate label");
    else labels.add(entry.label);
    if (typeof c.model !== "string" || !c.model.trim()) err("missing model");
    if (!knownPrompts.includes(c.promptVersion)) err(`unknown prompt version ${String(c.promptVersion)}`);
    if (!THINKING.includes(c.thinking)) err("thinking must be auto, minimal, low or off");
    range("frames", 1, 5, true);
    range("jpegMaxSide", 128, 1600, true);
    range("jpegQuality", 0.3, 1);
    range("audioBeforeMs", 1000, 4000, true);
    range("audioAfterMs", 500, 4000, true);
    range("repeats", 1, 3, true);
    if (!Array.isArray(c.rules) || c.rules.length === 0) err("rules must list at least one rule");
    else for (const r of c.rules) if (!knownRules.includes(r)) err(`unknown rule "${String(r)}"`);
    if (c.customAudioWith !== undefined && c.customAudioWith !== "own" && c.customAudioWith !== "builtin")
      err("customAudioWith must be own or builtin");
    if (typeof c.references !== "boolean") err("references must be true or false");
    else if (c.references && !opts.referencesAvailable) err("references not available yet");
    if (errors.length === before) configs.push(c);
  });
  return { configs, errors };
}

const decideIn = (o: Outcome, column: Column, threshold: number) =>
  column === "app" ? appDecision(o, threshold) : decide(o.result, threshold);

/** rule → clip → correct (a strict majority of the clip's repeats were decided correctly). */
export type ClipVerdict = Map<string, Map<string, boolean>>;

export function clipVerdicts(outcomes: Outcome[], column: Column, thresholdFor: (id: string) => number): ClipVerdict {
  const counts = new Map<string, Map<string, { ok: number; n: number }>>();
  for (const o of outcomes) {
    const d = decideIn(o, column, thresholdFor(o.ruleId));
    const right = d !== "undecided" && (d === "confirmed") === o.label;
    const byClip = counts.get(o.ruleId) ?? new Map<string, { ok: number; n: number }>();
    counts.set(o.ruleId, byClip);
    const c = byClip.get(o.clipId) ?? { ok: 0, n: 0 };
    byClip.set(o.clipId, { ok: c.ok + (right ? 1 : 0), n: c.n + 1 });
  }
  return new Map([...counts].map(([r, m]) => [r, new Map([...m].map(([clip, c]) => [clip, c.ok * 2 > c.n]))]));
}

/**
 * The owner's keep rule (spec §5.4): keep when no pricier and no clip lost, or ≤ 2x per call with at
 * least one clip gained and none lost. A gain with a loss, or a gain over 2x, goes to the owner.
 * Only clips scored in both runs count.
 */
export function keepDecision(base: ClipVerdict, cand: ClipVerdict, costRatio: number): "keep" | "ask" | "drop" {
  let gains = 0;
  let losses = 0;
  for (const [rule, clips] of base)
    for (const [clip, was] of clips) {
      const now = cand.get(rule)?.get(clip);
      if (now === undefined) continue;
      if (now && !was) gains++;
      if (was && !now) losses++;
    }
  if (losses === 0 && gains === 0) return costRatio <= 1 ? "keep" : "drop";
  if (losses === 0) return costRatio <= 2 ? "keep" : "ask";
  return gains > 0 ? "ask" : "drop";
}

export type SweepRecord = { config: RunConfig; date: string; complete: boolean; rows: Outcome[]; costUsd: number; error?: string };

const AUDIO = new Set(AUDIO_RULES);
function callCounts(rows: Outcome[]): { visual: number; audio: number; visualUsd: number; audioUsd: number } {
  const audioCalls = new Set<string>();
  let visual = 0;
  let visualUsd = 0;
  let audioUsd = 0;
  for (const r of rows) {
    if (AUDIO.has(r.ruleId)) {
      audioCalls.add(`${r.clipId}#${r.repeat ?? 0}`);
      audioUsd += r.costUsd ?? 0;
    } else {
      visual++;
      visualUsd += r.costUsd ?? 0;
    }
  }
  return { visual, audio: audioCalls.size, visualUsd, audioUsd };
}

const pct = (v: number | null) => (v === null ? "–" : `${Math.round(v * 100)}%`);

/** Per record, per rule: label counts, cloud-alone and app precision/recall, $ per scored row, errors. */
export function reportMarkdown(records: SweepRecord[], thresholdFor: (id: string) => number): string {
  const out: string[] = [];
  for (const r of records) {
    const cloud = scoreRun(r.rows, thresholdFor, "cloud");
    const app = new Map(scoreRun(r.rows, thresholdFor, "app").map((s) => [s.ruleId, s]));
    const c = r.config;
    out.push(
      `### ${c.label}${r.complete ? "" : " (partial)"}`,
      "",
      `${c.model}, prompt v${c.promptVersion}, thinking ${c.thinking}, ${c.frames} frames, ${c.jpegMaxSide} px q${c.jpegQuality}, ` +
        `audio ${c.audioBeforeMs / 1000}+${(c.audioAfterMs ?? 1000) / 1000} s${c.references ? ", example sounds" : ""}, ${c.repeats} repeats; total ${usd(r.costUsd)}`,
      "",
      "| rule | n+ | n− | cloud P | cloud R | app P | app R | $/row | errors |",
      "|---|---|---|---|---|---|---|---|---|",
    );
    for (const s of cloud) {
      const a = app.get(s.ruleId)!;
      const rows = r.rows.filter((o) => o.ruleId === s.ruleId);
      const pos = new Set(rows.filter((o) => o.label).map((o) => o.clipId)).size;
      const neg = new Set(rows.filter((o) => !o.label).map((o) => o.clipId)).size;
      out.push(
        `| ${s.ruleId} | ${pos} | ${neg} | ${pct(s.precision)} | ${pct(s.recall)} | ${pct(a.precision)} | ${pct(a.recall)} | ${usd(s.costUsd / rows.length)} | ${s.errors + s.invalid} |`,
      );
    }
    out.push("");
  }
  return out.join("\n");
}
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);
const perCall = (usdTotal: number, n: number) => (n ? usd(usdTotal / n) : "–");

/** One row per record (app column); the first record is the base the others are judged against. */
export function compareMarkdown(records: SweepRecord[], thresholdFor: (id: string) => number): string {
  const lines = [
    "| config | macro P | macro R | worst R | $/visual call | $/audio call | $/correct | p50 | vs base |",
    "|---|---|---|---|---|---|---|---|---|",
  ];
  const base = records[0];
  const baseVerdicts = base ? clipVerdicts(base.rows, "app", thresholdFor) : null;
  for (const [i, r] of records.entries()) {
    const stats = scoreRun(r.rows, thresholdFor, "app");
    const precisions = stats.map((s) => s.precision).filter((v): v is number => v !== null);
    const recalls = stats.map((s) => s.recall).filter((v): v is number => v !== null);
    const correct = stats.reduce((a, s) => a + s.tp + s.tn, 0);
    const lat = r.rows.filter((o) => o.result.ok).map((o) => o.result.latencyMs).sort((a, b) => a - b);
    const calls = callCounts(r.rows);
    let vs = "base";
    if (i > 0 && baseVerdicts && base) {
      // Judge only on what both configs scored: cost per scored row on the shared (rule, clip) pairs.
      const key = (o: Outcome) => `${o.ruleId}|${o.clipId}`;
      const baseKeys = new Set(base.rows.map(key));
      const shared = new Set(r.rows.map(key).filter((k) => baseKeys.has(k)));
      if (shared.size === 0) vs = "n/a";
      else {
        const avg = (rows: Outcome[]) => {
          const s = rows.filter((o) => shared.has(key(o)));
          return s.reduce((a, o) => a + (o.costUsd ?? 0), 0) / s.length;
        };
        const b = avg(base.rows);
        vs = keepDecision(baseVerdicts, clipVerdicts(r.rows, "app", thresholdFor), b ? avg(r.rows) / b : 1);
      }
    }
    const label = `${r.config.label}${r.complete ? "" : " (partial)"}${r.error ? ` (error: ${r.error})` : ""}`;
    lines.push(
      `| ${label} | ${pct(mean(precisions))} | ${pct(mean(recalls))} | ${pct(recalls.length ? Math.min(...recalls) : null)} | ` +
        `${perCall(calls.visualUsd, calls.visual)} | ${perCall(calls.audioUsd, calls.audio)} | ${correct ? usd(r.costUsd / correct) : "–"} | ` +
        `${lat.length ? `${(lat[Math.floor((lat.length - 1) / 2)] / 1000).toFixed(1)} s` : "–"} | ${vs} |`,
    );
  }
  return lines.join("\n");
}
