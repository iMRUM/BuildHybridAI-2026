// Per-rule scoring of a harness run.
import { decide } from "../../../web/src/inference/cloud/decide";
import type { CloudResult } from "../../../web/src/inference/cloud/types";

export type Outcome = { clipId: string; ruleId: string; label: boolean; result: CloudResult };
export type RuleStats = {
  ruleId: string;
  tp: number;
  fp: number;
  fn: number;
  tn: number;
  errors: number;
  invalid: number;
  precision: number | null;
  recall: number | null;
  p50Ms: number | null;
  p95Ms: number | null;
  /** At least 3 positive and 3 negative labels: below that the numbers mean little. */
  enough: boolean;
};

function percentile(sorted: number[], p: number): number | null {
  if (sorted.length === 0) return null;
  const idx = (sorted.length - 1) * p;
  const lo = Math.floor(idx);
  const hi = Math.ceil(idx);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (idx - lo);
}

export function scoreRun(outcomes: Outcome[], thresholdFor: (id: string) => number): RuleStats[] {
  const byRule = new Map<string, Outcome[]>();
  for (const o of outcomes) byRule.set(o.ruleId, [...(byRule.get(o.ruleId) ?? []), o]);
  return [...byRule.entries()].map(([ruleId, os]) => {
    const s = { tp: 0, fp: 0, fn: 0, tn: 0, errors: 0, invalid: 0 };
    const lat: number[] = [];
    let pos = 0;
    let neg = 0;
    for (const o of os) {
      if (o.label) pos++;
      else neg++;
      const d = decide(o.result, thresholdFor(ruleId));
      if (d === "undecided") {
        if (!o.result.ok && o.result.reason === "invalid_response") s.invalid++;
        else s.errors++;
        continue;
      }
      lat.push(o.result.latencyMs);
      const yes = d === "confirmed";
      if (yes && o.label) s.tp++;
      else if (yes) s.fp++;
      else if (o.label) s.fn++;
      else s.tn++;
    }
    lat.sort((a, b) => a - b);
    return {
      ruleId,
      ...s,
      precision: s.tp + s.fp === 0 ? null : s.tp / (s.tp + s.fp),
      recall: s.tp + s.fn === 0 ? null : s.tp / (s.tp + s.fn),
      p50Ms: percentile(lat, 0.5),
      p95Ms: percentile(lat, 0.95),
      enough: pos >= 3 && neg >= 3,
    };
  });
}

const pct = (v: number | null) => (v === null ? "–" : `${Math.round(v * 100)}%`);
const sec = (v: number | null) => (v === null ? "–" : `${(v / 1000).toFixed(1)} s`);

export function toMarkdown(
  stats: RuleStats[],
  meta: { model: string; promptVersion: number; date: string; costUsd: number; thresholds: Record<string, number>; where?: "cloud" | "on-device" },
): string {
  const lines = [
    `Harness run ${meta.date}${meta.where ? `, Where: ${meta.where}` : ""}: model \`${meta.model}\`, ${meta.where === "on-device" ? "device" : "cloud"} prompt v${meta.promptVersion}, cost $${meta.costUsd.toFixed(4)}`,
    "",
    "| rule | TP | FP | FN | TN | precision | recall | p50 | p95 | errors | invalid | threshold | note |",
    "|---|---|---|---|---|---|---|---|---|---|---|---|---|",
    ...stats.map(
      (s) =>
        `| ${s.ruleId} | ${s.tp} | ${s.fp} | ${s.fn} | ${s.tn} | ${pct(s.precision)} | ${pct(s.recall)} | ${sec(s.p50Ms)} | ${sec(s.p95Ms)} | ${s.errors} | ${s.invalid} | ${meta.thresholds[s.ruleId] ?? 0.5} | ${s.enough ? "" : "n too small"} |`,
    ),
  ];
  return lines.join("\n");
}
