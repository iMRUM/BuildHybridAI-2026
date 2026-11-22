// Pure scoring for the harness's on-device (Nano) mode. No Firebase imports.
import { DEVICE_THRESHOLD, isDeviceMatch, type DeviceAnswer, type Question } from "../../../web/src/inference/router/devicePrompt";
import type { ClipEntry } from "./manifest";
import type { RuleStats } from "./metrics";
import { FIRE_RULES } from "./plan";

export type FrameReply =
  | { ok: true; personPresent: boolean; answers: Map<number, DeviceAnswer>; latencyMs: number }
  | { ok: false; message: string; latencyMs: number };

export type DeviceClipRow = {
  clipId: string;
  labels: Record<string, boolean>;
  unattended: boolean | null;
  questions: Question[];
  frames: FrameReply[];
};

/** The question a label is scored against: its own, or the shared fire question for a fire label. */
function questionFor(row: DeviceClipRow, ruleId: string): Question | undefined {
  return (
    row.questions.find((x) => x.ruleIds.includes(ruleId)) ??
    (FIRE_RULES.includes(ruleId) ? row.questions.find((x) => x.group === "fire") : undefined)
  );
}

function verdictFor(row: DeviceClipRow, q: Question | undefined): "match" | "no-match" | "error" {
  if (!q) return "error";
  let answered = false;
  for (const f of row.frames) {
    if (!f.ok) continue;
    const a = f.answers.get(q.q);
    if (!a) continue;
    answered = true;
    if (isDeviceMatch(a)) return "match";
  }
  return answered ? "no-match" : "error";
}

/** A clip matches when any ok frame matches; a frame that left the question unanswered is not a "no". */
export function clipVerdict(row: DeviceClipRow, ruleId: string): "match" | "no-match" | "error" {
  return verdictFor(row, questionFor(row, ruleId));
}

function percentile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

type Counts = { tp: number; fp: number; fn: number; tn: number; errors: number; pos: number; neg: number; lat: number[] };
const blank = (): Counts => ({ tp: 0, fp: 0, fn: 0, tn: 0, errors: 0, pos: 0, neg: 0, lat: [] });

function finish(ruleId: string, c: Counts, positivesOnly = false): RuleStats {
  const lat = [...c.lat].sort((a, b) => a - b);
  return {
    ruleId,
    tp: c.tp,
    fp: c.fp,
    fn: c.fn,
    tn: c.tn,
    errors: c.errors,
    invalid: 0,
    inputTokens: 0,
    outputTokens: 0,
    costUsd: 0,
    costPerCorrectUsd: null,
    precision: c.tp + c.fp === 0 ? null : c.tp / (c.tp + c.fp),
    recall: c.tp + c.fn === 0 ? null : c.tp / (c.tp + c.fn),
    p50Ms: percentile(lat, 0.5),
    p95Ms: percentile(lat, 0.95),
    enough: c.pos >= 3 && (positivesOnly || c.neg >= 3),
  };
}

function tally(c: Counts, label: boolean, predicted: boolean) {
  if (label) c.pos++;
  else c.neg++;
  if (predicted && label) c.tp++;
  else if (predicted) c.fp++;
  else if (label) c.fn++;
  else c.tn++;
}

const okLatencies = (row: DeviceClipRow) => row.frames.flatMap((f) => (f.ok ? [f.latencyMs] : []));

export function deviceStats(rows: DeviceClipRow[]): RuleStats[] {
  const byRule = new Map<string, Counts>();
  for (const row of rows) {
    for (const [ruleId, label] of Object.entries(row.labels)) {
      const q = questionFor(row, ruleId);
      if (!q) continue; // that rule was not selected for this run
      const c = byRule.get(ruleId) ?? blank();
      byRule.set(ruleId, c);
      const v = verdictFor(row, q);
      c.lat.push(...okLatencies(row));
      if (v === "error") {
        c.errors++;
        if (label) c.pos++;
        else c.neg++;
      } else tally(c, label, v === "match");
    }
  }
  const out = [...byRule.entries()].map(([id, c]) => finish(id, c));

  // Presence: each ok frame of a clip with `unattended` set is one sample.
  const presence = blank();
  let sawPresence = false;
  for (const row of rows) {
    if (row.unattended === null || row.unattended === undefined) continue;
    for (const f of row.frames) {
      if (!f.ok) {
        presence.errors++;
        continue;
      }
      sawPresence = true;
      presence.lat.push(f.latencyMs);
      tally(presence, row.unattended === false, f.personPresent);
    }
  }
  if (sawPresence || presence.errors > 0) out.push(finish("presence", presence));

  // Does the fire question also fire on stove-left-on positives? (Yield cost.)
  const fireOnStove = blank();
  let fireAsked = false;
  for (const row of rows) {
    if (row.labels["stove-left-on"] !== true) continue;
    const fq = row.questions.find((x) => x.group === "fire");
    if (!fq) continue;
    fireAsked = true;
    const v = verdictFor(row, fq);
    if (v === "error") {
      fireOnStove.errors++;
      continue;
    }
    fireOnStove.pos++;
    if (v === "match") fireOnStove.tp++;
    else fireOnStove.fn++;
    fireOnStove.lat.push(...okLatencies(row));
  }
  if (fireAsked) out.push(finish("fire-on-stove+", fireOnStove, true));
  return out;
}

/**
 * The clips an on-device run visits: visual clips with a selected label, the whole list
 * repeated `repeats` times. Each frame is one model call; stop before a clip that would
 * push the total past `maxCalls`.
 */
export function planDeviceClips(
  clips: ClipEntry[],
  selected: string[],
  repeats: number,
  maxCalls: number,
): { clips: ClipEntry[]; truncated: boolean } {
  const once = clips.filter((c) => c.modality === "visual" && selected.some((id) => id in c.labels));
  const out: ClipEntry[] = [];
  let calls = 0;
  for (let r = 0; r < Math.max(1, repeats); r++) {
    for (const c of once) {
      const n = c.frames?.count ?? 1;
      if (calls + n > maxCalls) return { clips: out, truncated: true };
      calls += n;
      out.push(c);
    }
  }
  return { clips: out, truncated: false };
}

export function emptyFramePersonRate(rows: DeviceClipRow[]): { frames: number; withPerson: number } {
  let frames = 0;
  let withPerson = 0;
  for (const row of rows) {
    if (row.unattended !== true) continue;
    for (const f of row.frames) {
      if (!f.ok) continue;
      frames++;
      if (f.personPresent) withPerson++;
    }
  }
  return { frames, withPerson };
}

/** Per-rule threshold map for the markdown table: every on-device row uses the one device threshold. */
export function deviceThresholds(stats: RuleStats[]): Record<string, number> {
  return Object.fromEntries(stats.map((s) => [s.ruleId, DEVICE_THRESHOLD]));
}
