// Scores, disagreements and the markdown report for the text eval (P48). Pure.
import type { Check } from "./grade";
import type { JudgeVerdict } from "./judge";

export type Suite = "rules" | "logs";
export type CaseResult = {
  target: string;
  caseId: string;
  suite: Suite;
  pass: boolean;
  error?: string;
  checks: Check[];
  judge?: JudgeVerdict;
  answer: string;
  latencyMs: number;
  costUsd: number | null;
  judgeCostUsd: number | null;
  /** Logs suite (P56): the target's pick couldn't be read, so the app asked the cloud once more. */
  retried?: boolean;
};

export type TargetSummary = {
  target: string;
  suite: Suite;
  n: number;
  passed: number;
  errors: number;
  /** Answers the app had to ask the cloud for again (P56). */
  retried: number;
  passRate: number;
  checkRates: Record<string, number>;
  judgeMeans: { faithful: number; complete: number } | null;
  costPerAnswerUsd: number | null;
  judgeCostUsd: number;
  p50Ms: number | null;
  p90Ms: number | null;
};

const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

function percentile(xs: number[], p: number): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  const i = (s.length - 1) * p;
  const lo = Math.floor(i);
  return s[lo] + (s[Math.ceil(i)] - s[lo]) * (i - lo);
}

export function summarize(results: CaseResult[]): TargetSummary[] {
  const groups = new Map<string, CaseResult[]>();
  for (const r of results) {
    const k = `${r.target}\u0000${r.suite}`;
    groups.set(k, [...(groups.get(k) ?? []), r]);
  }
  return [...groups.values()].map((rs) => {
    const counts = new Map<string, [number, number]>();
    for (const r of rs)
      for (const c of r.checks) {
        const [p, n] = counts.get(c.name) ?? [0, 0];
        counts.set(c.name, [p + Number(c.pass), n + 1]);
      }
    const judged = rs.flatMap((r) => (r.judge?.ok ? [r.judge] : []));
    const lat = rs.filter((r) => !r.error).map((r) => r.latencyMs);
    const passed = rs.filter((r) => r.pass).length;
    const fm = mean(judged.map((j) => j.faithful));
    return {
      target: rs[0].target,
      suite: rs[0].suite,
      n: rs.length,
      passed,
      errors: rs.filter((r) => r.error).length,
      retried: rs.filter((r) => r.retried).length,
      passRate: passed / rs.length,
      checkRates: Object.fromEntries([...counts].map(([k, [p, n]]) => [k, p / n])),
      judgeMeans: fm === null ? null : { faithful: fm, complete: mean(judged.map((j) => j.complete))! },
      costPerAnswerUsd: mean(rs.flatMap((r) => (r.costUsd === null ? [] : [r.costUsd]))),
      judgeCostUsd: rs.reduce((a, r) => a + (r.judgeCostUsd ?? 0), 0),
      p50Ms: percentile(lat, 0.5),
      p90Ms: percentile(lat, 0.9),
    };
  });
}

/** Case ids where the two targets differ; with repeats, a case passes when most repeats pass. */
export function disagreements(results: CaseResult[], a: string, b: string): string[] {
  const vote = (t: string) => {
    const m = new Map<string, [number, number]>();
    for (const r of results.filter((x) => x.target === t)) {
      const [p, n] = m.get(r.caseId) ?? [0, 0];
      m.set(r.caseId, [p + Number(r.pass), n + 1]);
    }
    return new Map([...m].map(([k, [p, n]]) => [k, p * 2 > n]));
  };
  const va = vote(a);
  const vb = vote(b);
  return [...va.keys()].filter((k) => vb.has(k) && va.get(k) !== vb.get(k)).sort();
}

const pct = (x: number) => `${Math.round(x * 100)}%`;
const usd = (x: number | null) => (x === null ? "–" : `$${x.toFixed(6)}`);
const ms = (x: number | null) => (x === null ? "–" : `${(x / 1000).toFixed(1)} s`);

export function toMarkdown(summaries: TargetSummary[], meta: { date: string; pricesChecked: string; judgeModel: string }): string {
  const rows = summaries.map((s) => {
    const weak = Object.entries(s.checkRates)
      .filter(([, r]) => r < 1)
      .sort((x, y) => x[1] - y[1])
      .slice(0, 4)
      .map(([k, r]) => `${k} ${pct(r)}`)
      .join(", ");
    const judge = s.judgeMeans ? `${s.judgeMeans.faithful.toFixed(2)} / ${s.judgeMeans.complete.toFixed(2)}` : "–";
    const retries = s.retried ? ` (${s.retried} cloud ${s.retried === 1 ? "retry" : "retries"})` : "";
    return `| ${s.target} | ${s.suite} | ${s.passed}/${s.n} (${pct(s.passRate)})${retries} | ${s.errors} | ${judge} | ${usd(s.costPerAnswerUsd)} | ${ms(s.p50Ms)} / ${ms(s.p90Ms)} | ${weak || "–"} |`;
  });
  return [
    `Text eval ${meta.date}: judge \`${meta.judgeModel}\`, prices checked ${meta.pricesChecked}.`,
    "",
    "| target | suite | pass | errors | judge faithful / complete | cost per answer | p50 / p90 | weakest checks |",
    "|---|---|---|---|---|---|---|---|",
    ...rows,
  ].join("\n");
}
