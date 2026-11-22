// One eval case through one target (P48): the app's prompts, the fixed checks, then the judge.
// Never throws: errors and timeouts become failed results.
import type { TextAnswer, TextAssistant, TextUsage } from "../../../web/src/inference/text/assistant";
import { compactLog } from "../../../web/src/inference/text/compact";
import { askPrompt, digestPrompt } from "../../../web/src/inference/text/prompts";
import { tidyAnswer } from "../../../web/src/inference/text/tidy";
import { RULE_DRAFT_JSON_SCHEMA, ruleDraftCloudSchema, ruleWriterPrompt } from "../../../web/src/inference/text/rulePrompt";
import { logEvents, type Home, type LogCase, type RuleCase } from "./cases";
import { checkLog, gradeRule } from "./grade";
import { JUDGE_JSON_SCHEMA, JUDGE_MODEL, judgeCloudSchema, judgePasses, judgePrompt, parseJudge } from "./judge";
import { costUsd, PRICES } from "./pricing";
import type { CaseResult } from "./report";

/** Mon 2026-11-23 23:59 PT: after this the quota project is billed (docs/firebase.md). */
export const QUOTA_END_MS = Date.parse("2026-11-24T07:59:00Z");
export const CALL_TIMEOUT_MS = 60_000;
const TZ = "UTC";
const HOUR = 3_600_000;

export function cloudAllowed(env: "quota" | "main", now: number, mainTicked: boolean): { ok: true } | { ok: false; reason: string } {
  if (env === "quota") return now < QUOTA_END_MS ? { ok: true } : { ok: false, reason: "The quota project is billed after Mon 2026-11-23 23:59 PT." };
  return mainTicked ? { ok: true } : { ok: false, reason: "This page is on the judged project; tick \"main project\" to spend there, or run texteval:quota." };
}

export type RunItem = { suite: "rules"; c: RuleCase; home: Home } | { suite: "logs"; c: LogCase };
export type RunDeps = {
  now: number;
  judge?: TextAssistant;
  priceModel?: string;
  judgePriceModel?: string;
  timeoutMs?: number;
  /** Waits before each retry of a rate-limited (HTTP 429) call. */
  retryDelaysMs?: number[];
};

export const RETRY_DELAYS_MS = [2_000, 8_000, 20_000];
const RATE_LIMITED = /\b429\b|RESOURCE_EXHAUSTED|too many requests/i;

async function callWithRetry<T>(call: () => Promise<T>, timeoutMs: number, delays: number[]): Promise<T> {
  for (let attempt = 0; ; attempt++) {
    try {
      return await withTimeout(call(), timeoutMs);
    } catch (e) {
      if (attempt >= delays.length || !RATE_LIMITED.test(message(e))) throw e;
      await new Promise((r) => setTimeout(r, delays[attempt]));
    }
  }
}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout after ${ms} ms`)), ms);
    p.then(
      (v) => (clearTimeout(t), resolve(v)),
      (e) => (clearTimeout(t), reject(e)),
    );
  });
}

const price = (usage: TextUsage | undefined, model: string | undefined) => (usage && model && PRICES[model] ? costUsd(usage, model) : null);
const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function promptFor(item: RunItem, now: number): { prompt: string; logText?: string; json: boolean } {
  if (item.suite === "rules") {
    const rooms = [...new Set(item.home.sources.map((s) => s.room))];
    return { prompt: ruleWriterPrompt(item.c.sentence, rooms), json: true };
  }
  const c = item.c;
  const log = compactLog(logEvents(c, now), { now, timeZone: TZ, budget: c.budget });
  const prompt =
    c.kind === "digest"
      ? digestPrompt(log, { from: now - (c.windowHours ?? 24) * HOUR, now, timeZone: TZ })
      : askPrompt(log, c.question ?? "", now, TZ);
  return { prompt, logText: log.text, json: false };
}

export async function runCase(assistant: TextAssistant, target: string, item: RunItem, deps: RunDeps): Promise<CaseResult> {
  const timeoutMs = deps.timeoutMs ?? CALL_TIMEOUT_MS;
  const delays = deps.retryDelaysMs ?? RETRY_DELAYS_MS;
  const base = { target, caseId: item.c.id, suite: item.suite, judgeCostUsd: null } as const;
  const { prompt, logText, json } = promptFor(item, deps.now);
  let answer: TextAnswer;
  try {
    answer = await callWithRetry(
      () => assistant.ask(prompt, json ? { json: { device: RULE_DRAFT_JSON_SCHEMA, cloud: ruleDraftCloudSchema() } } : undefined),
      timeoutMs,
      delays,
    );
  } catch (e) {
    return { ...base, pass: false, error: message(e), checks: [], answer: "", latencyMs: timeoutMs, costUsd: null };
  }
  const costUsdAnswer = price(answer.usage, deps.priceModel);
  // Digest and Ask are graded as the app shows them (DigestCard tidies them).
  if (item.suite === "logs") answer = { ...answer, text: tidyAnswer(answer.text) };
  const common = { ...base, answer: answer.text, latencyMs: answer.latencyMs, costUsd: costUsdAnswer };

  if (item.suite === "rules") {
    const g = gradeRule(item.c, item.home, answer.text);
    return { ...common, pass: g.pass, checks: g.checks };
  }
  const checks = checkLog(item.c, answer.text);
  const checksPass = checks.every((x) => x.pass);
  // The judge only decides cases the fixed checks already pass; a failed check is a fail either way.
  if (!deps.judge || !checksPass) return { ...common, pass: checksPass, checks };
  let reply: TextAnswer;
  try {
    const judgeAssistant = deps.judge;
    reply = await callWithRetry(
      () => judgeAssistant.ask(judgePrompt(item.c, logText ?? "", answer.text), { json: { device: JUDGE_JSON_SCHEMA, cloud: judgeCloudSchema() } }),
      timeoutMs,
      delays,
    );
  } catch (e) {
    return { ...common, pass: false, checks, error: `judge: ${message(e)}` };
  }
  const judge = parseJudge(reply.text);
  const judgeCostUsd = price(reply.usage, deps.judgePriceModel ?? JUDGE_MODEL);
  if (!judge.ok) return { ...common, pass: false, checks, judge, judgeCostUsd, error: `judge: ${judge.error}` };
  return { ...common, pass: judgePasses(judge), checks, judge, judgeCostUsd };
}

/** Rough token sizes per call, for the dry run only. */
const EST = { rules: { in: 900, out: 120 }, logs: { in: 1500, out: 150 }, judge: { in: 1800, out: 80 } };

export function estimateRun(
  targets: { name: string; model: string | null }[],
  counts: { rules: number; logs: number },
  opts: { repeats: number; judge: boolean },
): { calls: number; usd: number } {
  let calls = 0;
  let usd = 0;
  for (const t of targets) {
    const n = (counts.rules + counts.logs) * opts.repeats;
    calls += n;
    if (t.model && PRICES[t.model]) {
      usd += counts.rules * opts.repeats * costUsd({ inputTokens: EST.rules.in, outputTokens: EST.rules.out }, t.model);
      usd += counts.logs * opts.repeats * costUsd({ inputTokens: EST.logs.in, outputTokens: EST.logs.out }, t.model);
    }
    if (opts.judge) {
      calls += counts.logs * opts.repeats;
      usd += counts.logs * opts.repeats * costUsd({ inputTokens: EST.judge.in, outputTokens: EST.judge.out }, JUDGE_MODEL);
    }
  }
  return { calls, usd };
}
