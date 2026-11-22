// Digest and Ask entry points (P56): prompt → pick (PREFER_ON_DEVICE) → render from the data.
// A pick the app can't trust is asked once more in the cloud and labelled "cloud".
import type { CostKind } from "../cost/ledger";
import type { TextAnswer, TextAssistant, TextUsage } from "./assistant";
import type { CompactLog } from "./compact";
import { parsePick, PICK_JSON_SCHEMA, pickCloudSchema, renderAsk, renderDigest, type Pick } from "./pick";
import { askPickPrompt, digestPickPrompt } from "./prompts";

const addUsage = (a?: TextUsage, b?: TextUsage): TextUsage | undefined =>
  a || b ? { inputTokens: (a?.inputTokens ?? 0) + (b?.inputTokens ?? 0), outputTokens: (a?.outputTokens ?? 0) + (b?.outputTokens ?? 0) } : undefined;

async function pickAnswer(assistant: TextAssistant, prompt: string, log: CompactLog, kind: CostKind, render: (p: Pick) => string): Promise<TextAnswer> {
  const json = { device: PICK_JSON_SCHEMA, cloud: pickCloudSchema() };
  // The first attempt is counted only if its pick is used, so a rejected Nano pick never shows
  // in the hybrid strip as an on-device answer (the retry counts itself).
  const first = await assistant.ask(prompt, { json, kind, uncounted: true });
  const p1 = parsePick(first.text, log);
  if (p1.ok) {
    assistant.count?.(first.source);
    return { ...first, text: render(p1.pick) };
  }
  const second = await assistant.ask(prompt, { json, kind, forceCloud: true });
  const p2 = parsePick(second.text, log);
  if (!p2.ok) throw new Error(`the answer couldn't be read (${p2.reason})`);
  const answer: TextAnswer = { text: render(p2.pick), source: "cloud", latencyMs: first.latencyMs + second.latencyMs };
  const usage = addUsage(first.usage, second.usage);
  if (usage) answer.usage = usage;
  return answer;
}

export function answerDigest(assistant: TextAssistant, log: CompactLog, window: { from: number; now: number; timeZone?: string }): Promise<TextAnswer> {
  // No real events: the digest is a fixed sentence from the log, so no model is asked (and none can fail it).
  if (log.header.real === 0) return Promise.resolve({ text: renderDigest({ answer: "none", lines: [] }, log, window), source: "log", latencyMs: 0 });
  return pickAnswer(assistant, digestPickPrompt(log, window), log, "digest", (p) => renderDigest(p, log, window));
}

export function answerAsk(assistant: TextAssistant, log: CompactLog, question: string, opts: { now: number; timeZone?: string }): Promise<TextAnswer> {
  return pickAnswer(assistant, askPickPrompt(log, question, opts.now, opts.timeZone), log, "ask", (p) => renderAsk(p, log, opts));
}
