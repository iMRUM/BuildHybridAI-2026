// The labelled check-in replies (P49). Schema: docs/superpowers/specs/2026-11-21-p49-voice-eval-design.md "Cases".

export type Outcome = "ok" | "needs-help" | "no-answer";
export const OUTCOMES: Outcome[] = ["ok", "needs-help", "no-answer"];
export const ESCALATING: Outcome[] = ["needs-help", "no-answer"];

export type Segment = { text: string; voice: string; style: string; atMs: number };
export type Bed = { kind: "tv" | "noise" | "none"; text?: string; voice?: string; gainDb: number };
export type Mix = { speechGainDb: number; room: "none" | "small" | "large"; noiseDb: number };
export type Split = "tune" | "holdout";

export type Case = {
  id: string;
  split: Split;
  expect: Outcome;
  alsoAcceptable?: Outcome[];
  tag: string;
  speech: Segment[];
  bed?: Bed;
  mix: Mix;
  file?: string;
};

/** The clip's path under tools/voiceeval/ (`file` is relative to cases/). */
export function clipRel(c: Case): string {
  return `cases/${c.file ?? `audio/${c.id}.webm`}`;
}

/** Minimum cases per outcome in each split. */
export const MIN_PER_OUTCOME: Record<Split, number> = { tune: 10, holdout: 4 };
export const MIN_TOTAL: Record<Split, number> = { tune: 36, holdout: 12 };

const isOutcome = (o: unknown): o is Outcome => OUTCOMES.includes(o as Outcome);

/** Validates the case file; throws one Error listing every problem. */
export function validateCases(raw: unknown): Case[] {
  if (!Array.isArray(raw)) throw new Error("cases.json must be an array");
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const [i, c] of (raw as Record<string, unknown>[]).entries()) {
    const at = `case ${i} (${String(c?.id)})`;
    if (typeof c?.id !== "string" || !c.id) problems.push(`${at}: id`);
    else if (seen.has(c.id)) problems.push(`${at}: duplicate id`);
    else seen.add(c.id);
    if (c?.split !== "tune" && c?.split !== "holdout") problems.push(`${at}: split`);
    if (!isOutcome(c?.expect)) problems.push(`${at}: expect`);
    if (c?.alsoAcceptable !== undefined) {
      const a = c.alsoAcceptable;
      const okList = Array.isArray(a) && a.every((o) => ESCALATING.includes(o as Outcome));
      if (!okList || !ESCALATING.includes(c.expect as Outcome)) problems.push(`${at}: alsoAcceptable (only escalating, on escalating cases)`);
    }
    if (!Array.isArray(c?.speech)) problems.push(`${at}: speech`);
    const mix = c?.mix as Mix | undefined;
    if (!mix || typeof mix.speechGainDb !== "number" || typeof mix.noiseDb !== "number" || !["none", "small", "large"].includes(mix.room))
      problems.push(`${at}: mix`);
  }
  if (problems.length === 0) {
    const cases = raw as Case[];
    for (const split of ["tune", "holdout"] as Split[]) {
      const inSplit = cases.filter((c) => c.split === split);
      if (inSplit.length < MIN_TOTAL[split]) problems.push(`${split}: ${inSplit.length} cases, need ${MIN_TOTAL[split]}`);
      for (const o of OUTCOMES) {
        const n = inSplit.filter((c) => c.expect === o).length;
        if (n < MIN_PER_OUTCOME[split]) problems.push(`${split}: ${o} ${n}, need ${MIN_PER_OUTCOME[split]}`);
      }
    }
  }
  if (problems.length) throw new Error(problems.join("\n"));
  return raw as Case[];
}
