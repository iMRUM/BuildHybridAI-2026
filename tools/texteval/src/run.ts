// One eval case through one target (P48): the app's prompts, the fixed checks, then the judge.
// Digest and Ask go through the app's own answerDigest / answerAsk (P56).
// Never throws: errors and timeouts become failed results.
import { answerAsk, answerDigest } from "../../../web/src/inference/text/answer";
import type { TextAnswer, TextAssistant, TextUsage } from "../../../web/src/inference/text/assistant";
import { compactLog, type CompactLog } from "../../../web/src/inference/text/compact";
import { RULE_DRAFT_JSON_SCHEMA, ruleDraftCloudSchema, ruleWriterPrompt } from "../../../web/src/inference/text/rulePrompt";
import { logEvents, type Home, type LogCase, type RuleCase } from "./cases";
import { checkLog, gradeRule } from "./grade";
import { JUDGE_JSON_SCHEMA, JUDGE_MODEL, judgeCloudSchema, judgePasses, judgePrompt, parseJudge } from "./judge";
import { costUsd, PRICES } from "./pricing";
import type { CaseResult } from "./report";

/** Sun 2026-11-22 23:59 PT (Mon 00:00 PT): after this the quota project is billed (docs/firebase.md). */
export const QUOTA_END_MS = Date.parse("2026-11-23T07:59:00Z");
export const CALL_TIMEOUT_MS = 60_000;
const TZ = "UTC";
const HOUR = 3_600_000;

export function cloudAllowed(env: "quota" | "main", now: number, mainTicked: boolean): { ok: true } | { ok: false; reason: string } {
  if (env === "quota") return now < QUOTA_END_MS ? { ok: true } : { ok: false, reason: "The quota project is billed after Sun 2026-11-22 23:59 PT (Mon 00:00 PT)." };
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

export function rulePromptFor(item: { c: RuleCase; home: Home }): string {
  const rooms = [...new Set(item.home.sources.map((s) => s.room))];
  return ruleWriterPrompt(item.c.sentence, rooms);
}

export function logFor(c: LogCase, now: number): CompactLog {
  return compactLog(logEvents(c, now), { now, timeZone: TZ, budget: c.budget });
}

/** The card's own call for a log case; `retried` is set when the app had to ask the cloud again. */
async function logAnswer(assistant: TextAssistant, c: LogCase, log: CompactLog, now: number): Promise<TextAnswer & { retried: boolean }> {
  let retried = false;
  const watched: TextAssistant = {
    ask: (prompt, opts) => {
      if (opts?.forceCloud) retried = true;
      return assistant.ask(prompt, opts);
    },
  };
  const a =
    c.kind === "digest"
      ? await answerDigest(watched, log, { from: now - (c.windowHours ?? 24) * HOUR, now, timeZone: TZ })
      : await answerAsk(watched, log, c.question ?? "", { now, timeZone: TZ });
  return { ...a, retried };
}

export async function runCase(assistant: TextAssistant, target: string, item: RunItem, deps: RunDeps): Promise<CaseResult> {
  const timeoutMs = deps.timeoutMs ?? CALL_TIMEOUT_MS;
  const delays = deps.retryDelaysMs ?? RETRY_DELAYS_MS;
  const base = { target, caseId: item.c.id, suite: item.suite, judgeCostUsd: null } as const;
  const log = item.suite === "logs" ? logFor(item.c, deps.now) : undefined;
  let answer: TextAnswer & { retried?: boolean };
  try {
    answer = await callWithRetry(
      () =>
        item.suite === "rules"
          ? assistant.ask(rulePromptFor(item), { json: { device: RULE_DRAFT_JSON_SCHEMA, cloud: ruleDraftCloudSchema() } })
          : logAnswer(assistant, item.c, log!, deps.now),
      timeoutMs,
      delays,
    );
  } catch (e) {
    return { ...base, pass: false, error: message(e), checks: [], answer: "", latencyMs: timeoutMs, costUsd: null };
  }
  const costUsdAnswer = price(answer.usage, deps.priceModel);
  const common = { ...base, answer: answer.text, latencyMs: answer.latencyMs, costUsd: costUsdAnswer, ...(answer.retried ? { retried: true } : {}) };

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
      () => judgeAssistant.ask(judgePrompt(item.c, log?.text ?? "", answer.text), { json: { device: JUDGE_JSON_SCHEMA, cloud: judgeCloudSchema() } }),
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
