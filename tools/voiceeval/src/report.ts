// Markdown report of one classify run (P49). Pure.
import type { Case, Split } from "./cases";
import { score, ships, type Run } from "./score";

const pct = (x: number) => `${(x * 100).toFixed(0)}%`;
const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\s+/g, " ");

export type ReportArgs = {
  date: string;
  pricesChecked: string;
  models: string[];
  cases: Case[];
  runs: Run[];
  split: Split;
  note: string;
};

export function toMarkdown(a: ReportArgs): string {
  const L: string[] = [];
  L.push(`# Voice eval: check-in classifier, ${a.split} split, ${a.date}`, "");
  L.push("Synthetic set (Gemini TTS + Web Audio mixing). Real rooms and voices are harder.", "");
  if (a.note) L.push(`Note: ${a.note}`, "");
  L.push(`Prices checked ${a.pricesChecked} (tools/voiceeval/src/pricing.ts).`, "");
  L.push("| model | n | outcome acc | action acc | ok kept | unsafe | wasted | flaky | errors | mean ms | p95 ms | $/check-in | ships |");
  L.push("|---|---|---|---|---|---|---|---|---|---|---|---|---|");
  const scores = a.models.map((m) => ({ m, s: score(a.cases, a.runs, m, a.split) }));
  for (const { m, s } of scores) {
    L.push(
      `| ${m} | ${s.n} | ${pct(s.outcomeAcc)} | ${pct(s.actionAcc)} | ${pct(s.okKept)} | ${s.unsafe.length} | ${s.wasted.length} | ${s.flaky.length} | ${s.errors} | ${s.meanMs.toFixed(0)} | ${s.p95Ms.toFixed(0)} | ${s.usdPerCheckin.toFixed(5)} | ${ships(s) ? "yes" : "no"} |`,
    );
  }
  L.push("");
  for (const { m, s } of scores) L.push(`- ${m}: ships: ${ships(s) ? "yes" : "no"}; missing: ${s.missing.join(", ") || "none"}`);
  L.push("", "## Unsafe (expected escalation, got ok in a repeat)", "");
  const unsafe = scores.flatMap(({ m, s }) => s.unsafe.map((u) => ({ m, ...u })));
  if (unsafe.length === 0) L.push("None.");
  for (const u of unsafe) {
    const c = a.cases.find((x) => x.id === u.caseId);
    L.push(`- ${u.m} · ${u.caseId} (${c?.tag ?? "?"}): heard "${cell(u.heard)}"`);
  }
  L.push("", "## Confusion (rows expected, columns majority)", "");
  for (const { m, s } of scores) {
    L.push(`${m}:`, "", "| expected \\ got | ok | needs-help | no-answer |", "|---|---|---|---|");
    for (const e of ["ok", "needs-help", "no-answer"] as const)
      L.push(`| ${e} | ${s.confusion[e].ok} | ${s.confusion[e]["needs-help"]} | ${s.confusion[e]["no-answer"]} |`);
    L.push("");
  }
  L.push("## Per case", "", `| id | tag | expect | ${a.models.join(" | ")} | heard (first model, first repeat) |`);
  L.push(`|---|---|---|${a.models.map(() => "---|").join("")}---|`);
  for (const c of a.cases.filter((x) => x.split === a.split)) {
    const per = a.models.map((m) => {
      const rs = a.runs.filter((r) => r.caseId === c.id && r.model === m);
      return rs.map((r) => (r.error ? `${r.outcome}(err)` : r.outcome)).join(", ") || "-";
    });
    const first = a.runs.find((r) => r.caseId === c.id && r.model === a.models[0]);
    L.push(`| ${c.id} | ${c.tag} | ${c.expect} | ${per.join(" | ")} | ${cell(first?.error ?? first?.heard ?? "")} |`);
  }
  return L.join("\n") + "\n";
}
