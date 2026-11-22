// P46 §5.4: "cheap model first, better model on doubt" and "a model per rule", worked out offline
// from saved sweep records, so they cost no extra quota calls.
import { scoreRun, type Outcome } from "./metrics";
import { AUDIO_RULES } from "./plan";
import { clipVerdicts, type SweepRecord } from "./sweep";

const AUDIO = new Set(AUDIO_RULES);
const rowKey = (o: Outcome) => `${o.clipId}|${o.ruleId}|${o.repeat ?? 0}`;
/** One cloud call: an audio call covers every audio rule of a clip and repeat; a visual call is one rule. */
const callKey = (o: Outcome) => (AUDIO.has(o.ruleId) ? `${o.clipId}|audio|${o.repeat ?? 0}` : rowKey(o));

const inBand = (o: Outcome, [lo, hi]: [number, number]) => !o.result.ok || (o.result.confidence >= lo && o.result.confidence <= hi);

/**
 * Replays `cheap`; a call with any row in doubt (failed, or confidence within `band`) takes the
 * better run's rows for the same clip, rules and repeat, and pays for both calls. A call the
 * better run lacks keeps the cheap verdicts.
 */
export function simulateHandoff(cheap: SweepRecord, better: SweepRecord, band: [number, number]): SweepRecord {
  const betterRows = new Map(better.rows.map((o) => [rowKey(o), o]));
  const calls = new Map<string, Outcome[]>();
  for (const o of cheap.rows) calls.set(callKey(o), [...(calls.get(callKey(o)) ?? []), o]);
  const rows: Outcome[] = [];
  for (const group of calls.values()) {
    const swap = group.map((o) => betterRows.get(rowKey(o)));
    const handOff = group.some((o) => inBand(o, band)) && swap.every((b) => b !== undefined);
    group.forEach((o, i) => {
      const b = swap[i];
      rows.push(
        handOff && b
          ? {
              ...o,
              result: b.result,
              costUsd: (o.costUsd ?? 0) + (b.costUsd ?? 0),
              inputTokens: (o.inputTokens ?? 0) + (b.inputTokens ?? 0),
              outputTokens: (o.outputTokens ?? 0) + (b.outputTokens ?? 0),
            }
          : o,
      );
    });
  }
  return {
    config: { ...cheap.config, label: `${cheap.config.label} → ${better.config.label} [${band[0]}–${band[1]}]` },
    date: cheap.date,
    complete: cheap.complete && better.complete,
    rows,
    costUsd: rows.reduce((a, o) => a + (o.costUsd ?? 0), 0),
  };
}

export const BANDS: [number, number][] = [
  [0.3, 0.7],
  [0.2, 0.8],
  [0.1, 0.9],
  [0, 1],
];

/** Correct verdicts (app column, all rows) and total cost for each doubt band. */
export function bandSweep(
  cheap: SweepRecord,
  better: SweepRecord,
  thresholdFor: (id: string) => number,
): { band: [number, number]; correct: number; costUsd: number }[] {
  return BANDS.map((band) => {
    const r = simulateHandoff(cheap, better, band);
    const correct = scoreRun(r.rows, thresholdFor, "app").reduce((a, s) => a + s.tp + s.tn, 0);
    return { band, correct, costUsd: r.costUsd };
  });
}

/** rule → label of the record with the most app-correct clips for it, the cheaper on a tie. */
export function perRuleBest(records: SweepRecord[], thresholdFor: (id: string) => number): Record<string, string> {
  const best: Record<string, { label: string; correct: number; cost: number }> = {};
  for (const r of records) {
    const verdicts = clipVerdicts(r.rows, "app", thresholdFor);
    for (const [rule, clips] of verdicts) {
      const correct = [...clips.values()].filter(Boolean).length;
      const cost = r.rows.filter((o) => o.ruleId === rule).reduce((a, o) => a + (o.costUsd ?? 0), 0);
      const cur = best[rule];
      if (!cur || correct > cur.correct || (correct === cur.correct && cost < cur.cost)) best[rule] = { label: r.config.label, correct, cost };
    }
  }
  return Object.fromEntries(Object.entries(best).map(([rule, b]) => [rule, b.label]));
}
