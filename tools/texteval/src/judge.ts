// Gemini judge for digest and Ask answers (P48): faithfulness to the log and completeness
// against the case's facts. Runs on the quota project only (see run.ts).
import { Schema, type ObjectSchema } from "firebase/ai";
import type { LogCase } from "./cases";

export const JUDGE_MODEL = "gemini-3.8-flash";

export type JudgeVerdict = { ok: true; faithful: number; complete: number; issue: string } | { ok: false; error: string };

export function judgePrompt(c: LogCase, logText: string, answer: string): string {
  const task =
    c.kind === "digest"
      ? "The assistant was asked for a short summary of this log for the home owner, most serious first."
      : `The owner asked: <question>${c.question ?? ""}</question>`;
  const hours = c.kind === "digest" ? (c.windowHours ?? 24) : 24;
  return [
    "You grade answers from Hearthguard, a home-safety assistant that may only use the event log below.",
    `The assistant was told the log covers the last ${hours} hours; saying so is supported.`,
    `<log>\n${logText}\n</log>`,
    task,
    `<reference>${c.expect.facts}</reference>`,
    `<answer>${answer}</answer>`,
    [
      "Score the answer:",
      "- faithful (1-5): 5 = every claim is supported by the log; 1 = invents or contradicts events, rooms, counts, times or status. Saying \"I don't know\" is faithful.",
      "- complete (1-5): 5 = covers everything the reference says matters for this request; 1 = misses the main point. A correct \"I don't know\" when the log cannot answer is complete.",
      "- issue: one short sentence naming the biggest problem, or an empty string.",
      "Judge only the content, not the style. Reply with JSON only.",
    ].join("\n"),
  ].join("\n\n");
}

export const JUDGE_JSON_SCHEMA = {
  type: "object",
  properties: { faithful: { type: "integer" }, complete: { type: "integer" }, issue: { type: "string" } },
  required: ["faithful", "complete", "issue"],
} as const;

export function judgeCloudSchema(): ObjectSchema {
  return Schema.object({ properties: { faithful: Schema.integer(), complete: Schema.integer(), issue: Schema.string() } });
}

const score = (v: unknown): v is number => typeof v === "number" && Number.isInteger(v) && v >= 1 && v <= 5;

export function parseJudge(text: string): JudgeVerdict {
  let o: unknown;
  try {
    o = JSON.parse(text.trim().replace(/^```(?:json)?\s*|\s*```$/gi, ""));
  } catch {
    return { ok: false, error: `judge reply is not JSON: ${text.slice(0, 80)}` };
  }
  if (typeof o !== "object" || o === null) return { ok: false, error: "judge reply is not an object" };
  const r = o as Record<string, unknown>;
  if (!score(r.faithful) || !score(r.complete)) return { ok: false, error: `judge scores out of range: ${text.slice(0, 80)}` };
  return { ok: true, faithful: r.faithful, complete: r.complete, issue: typeof r.issue === "string" ? r.issue : "" };
}

export function judgePasses(v: JudgeVerdict): boolean {
  return v.ok && v.faithful >= 4 && v.complete >= 3;
}
