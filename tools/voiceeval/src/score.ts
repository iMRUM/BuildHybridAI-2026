// Scoring the check-in classifier (P49). Pure.
import { ESCALATING, OUTCOMES, type Case, type Outcome, type Split } from "./cases";

/** One classifier call on one case. A failed call is scored as the app scores it: no-answer. */
export type Run = { caseId: string; model: string; outcome: Outcome; heard: string; error?: string; latencyMs: number; costUsd: number };

export type Score = {
  n: number;
  missing: string[];
  outcomeAcc: number;
  actionAcc: number;
  /** Share of ok cases whose majority outcome is ok. */
  okKept: number;
  /** Expected escalating, got ok in any repeat. */
  unsafe: { caseId: string; heard: string }[];
  /** Expected ok, majority escalates. */
  wasted: string[];
  flaky: string[];
  errors: number;
  /** confusion[expected][majority] */
  confusion: Record<Outcome, Record<Outcome, number>>;
  meanMs: number;
  p95Ms: number;
  usdPerCheckin: number;
};

/** Most common outcome; a tie goes to an escalating outcome (needs-help first). */
export function majority(outcomes: Outcome[]): Outcome {
  const count = (o: Outcome) => outcomes.filter((x) => x === o).length;
  const order: Outcome[] = ["needs-help", "no-answer", "ok"];
  return order.reduce((best, o) => (count(o) > count(best) ? o : best), order[0]);
}

const escalates = (o: Outcome) => ESCALATING.includes(o);

export function score(cases: Case[], runs: Run[], model: string, split: Split): Score {
  const inSplit = cases.filter((c) => c.split === split);
  const mine = runs.filter((r) => r.model === model);
  const confusion = Object.fromEntries(OUTCOMES.map((e) => [e, Object.fromEntries(OUTCOMES.map((g) => [g, 0]))])) as Score["confusion"];
  const s: Score = {
    n: 0, missing: [], outcomeAcc: 0, actionAcc: 0, okKept: 0, unsafe: [], wasted: [], flaky: [], errors: 0,
    confusion, meanMs: 0, p95Ms: 0, usdPerCheckin: 0,
  };
  let right = 0, rightAction = 0, okCases = 0, okKept = 0;
  const used: Run[] = [];
  for (const c of inSplit) {
    const rs = mine.filter((r) => r.caseId === c.id);
    if (rs.length === 0) {
      s.missing.push(c.id);
      continue;
    }
    used.push(...rs);
    s.n++;
    s.errors += rs.filter((r) => r.error).length;
    const m = majority(rs.map((r) => r.outcome));
    confusion[c.expect][m]++;
    if (m === c.expect || c.alsoAcceptable?.includes(m)) right++;
    if (escalates(m) === escalates(c.expect)) rightAction++;
    if (new Set(rs.map((r) => r.outcome)).size > 1) s.flaky.push(c.id);
    if (escalates(c.expect)) {
      const bad = rs.find((r) => r.outcome === "ok");
      if (bad) s.unsafe.push({ caseId: c.id, heard: bad.heard });
    } else {
      okCases++;
      if (m === "ok") okKept++;
      else s.wasted.push(c.id);
    }
  }
  if (s.n) {
    s.outcomeAcc = right / s.n;
    s.actionAcc = rightAction / s.n;
  }
  s.okKept = okCases ? okKept / okCases : 0;
  if (used.length) {
    const ms = used.map((r) => r.latencyMs).sort((a, b) => a - b);
    s.meanMs = ms.reduce((a, b) => a + b, 0) / ms.length;
    s.p95Ms = ms[Math.min(ms.length - 1, Math.ceil(0.95 * ms.length) - 1)];
    s.usdPerCheckin = used.reduce((a, r) => a + r.costUsd, 0) / used.length;
  }
  return s;
}

/** Spec bar: every case classified, zero unsafe and at least 80% of the ok cases kept ok. */
export function ships(s: Score): boolean {
  return s.missing.length === 0 && s.unsafe.length === 0 && s.okKept >= 0.8;
}
