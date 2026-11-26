// Cloud verifier (spec §5.1). Pure: it never writes Firestore and never rejects for
// model or network problems; failures come back as typed `ok: false` results.
import {
  AIError,
  getGenerativeModel,
  InferenceMode,
  ThinkingLevel,
  type AI,
  type ObjectSchema,
} from "firebase/ai";
import { recordCost, type CostKind } from "../cost/ledger";
import type { CloudConfig } from "./config";
import { audioSourceFor, CLOUD_PROMPTS, type CloudPrompt } from "./prompts";
import { BOX_PROMPT } from "./boxes";
import { audioSchema, parseAudio, parseSounds, parseVisual, soundsSchema, visualSchema } from "./schema";
import type { AudioInput, CloudFailReason, CloudResult, ParsedVerdict, Usage, VisualInput } from "./types";

export type ModelCall = (args: {
  model: string;
  prompt: string;
  parts: { inlineData: { mimeType: string; data: string } }[];
  schema: ObjectSchema;
  timeoutMs: number;
  /** P46: thinking override; undefined = "auto". */
  thinking?: ThinkingMode;
}) => Promise<{ text: string; usage: Usage | null }>;

/** "auto" = the model's lowest accepted level (thinkingLevelFor); "off" sends no thinking config. */
export type ThinkingMode = "auto" | "minimal" | "low" | "off";

export const DEFAULT_TIMEOUT_MS = 15_000;
export const MAX_FRAMES = 5;

/**
 * Frames a cloud visual check sends (P46 sweep, 2026-11-21, owner's choice): the fire question
 * and stove-left-on scored 100/100 on the newest frame alone, at half the price and ~0.7 s
 * faster. Falls are judged on a sequence and had only 3 test clips, and custom rules were never
 * measured, so they keep MAX_FRAMES.
 */
const ONE_FRAME_RULES = new Set(["unattended-fire", "fire-attended", "stove-left-on"]);
export function cloudFramesFor(ruleId: string): number {
  return ONE_FRAME_RULES.has(ruleId) ? 1 : MAX_FRAMES;
}

/**
 * Lowest thinking level a model accepts. gemini-3.8-flash rejects MINIMAL with HTTP 400
 * (harness, 2026-11-18); flash-lite accepts it.
 */
export function thinkingLevelFor(model: string, mode: ThinkingMode = "auto"): string | undefined {
  if (mode === "off") return undefined;
  if (mode === "minimal") return ThinkingLevel.MINIMAL;
  if (mode === "low") return ThinkingLevel.LOW;
  return /flash-lite/i.test(model) ? ThinkingLevel.MINIMAL : ThinkingLevel.LOW;
}

/** Runs with the model's thinking level; if the model rejects the level, retries once without one. */
export async function withThinkingFallback<T>(
  model: string,
  run: (level: string | undefined) => Promise<T>,
  mode: ThinkingMode = "auto",
): Promise<T> {
  const level = thinkingLevelFor(model, mode);
  if (level === undefined) return run(undefined);
  try {
    return await run(level);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (!/thinking.?level/i.test(message)) throw err;
    return run(undefined);
  }
}

/** The cost-ledger kind of a call, from its first media part (P50). */
export function costKindOf(parts: { inlineData: { mimeType: string; data: string } }[]): CostKind {
  const mime = parts[0]?.inlineData.mimeType ?? "";
  if (mime.startsWith("image/")) return "visual";
  if (mime.startsWith("audio/")) return "audio";
  return "text";
}

/** The real call through Firebase AI Logic, cloud only. Built per call so the model can change. */
export function firebaseModelCall(ai: AI, opts: { kind?: CostKind } = {}): ModelCall {
  return async ({ model, prompt, parts, schema, timeoutMs, thinking }) => {
    const content = [prompt, ...parts.map((p) => ({ type: "inlineData" as const, ...p }))];
    const res = await withThinkingFallback(model, (level) =>
      getGenerativeModel(
        ai,
        {
          mode: InferenceMode.ONLY_IN_CLOUD,
          inCloudParams: {
            model,
            generationConfig: {
              responseMimeType: "application/json",
              responseSchema: schema,
              temperature: 0,
              ...(level ? { thinkingConfig: { thinkingLevel: level as ThinkingLevel } } : {}),
            },
          },
        },
        { timeout: timeoutMs },
      ).generateContent(content),
      thinking,
    );
    const u = res.response.usageMetadata;
    const usage = u
      ? { inputTokens: u.promptTokenCount ?? 0, outputTokens: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) }
      : null;
    recordCost({
      at: Date.now(),
      kind: opts.kind ?? costKindOf(parts),
      model,
      where: "cloud",
      inputTokens: usage?.inputTokens ?? 0,
      outputTokens: usage?.outputTokens ?? 0,
    });
    return { text: res.response.text(), usage };
  };
}

export function classifyError(err: unknown): { reason: CloudFailReason; message: string } {
  const message = err instanceof Error ? err.message : String(err);
  const status = err instanceof AIError ? err.customErrorData?.status : undefined;
  if (status === 429 || /quota|resource.?exhausted|\b429\b/i.test(message)) return { reason: "quota", message };
  if (/timeout|timed out|abort/i.test(message)) return { reason: "timeout", message };
  if (err instanceof AIError && (err.code === "parse-failed" || err.code === "response-error"))
    return { reason: "invalid_response", message };
  return { reason: "unavailable", message };
}

class TimeoutError extends Error {}

function withTimeout<T>(p: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const t = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new TimeoutError(`Cloud call timeout after ${ms} ms`)), ms);
  });
  return Promise.race([p, t]).finally(() => clearTimeout(timer));
}

export function createCloudVerifier(opts: { call: ModelCall; config: CloudConfig; timeoutMs?: number; thinking?: ThinkingMode }) {
  const { call, config } = opts;
  const timeoutMs = opts.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const prompt = CLOUD_PROMPTS[config.promptVersion];
  if (!prompt) throw new RangeError(`No cloud prompt version ${config.promptVersion}`);
  const meta = { model: config.modelName, promptVersion: config.promptVersion };

  async function run(promptText: string, parts: { inlineData: { mimeType: string; data: string } }[], schema: ObjectSchema) {
    const t0 = performance.now();
    try {
      const out = await withTimeout(call({ model: config.modelName, prompt: promptText, parts, schema, timeoutMs, thinking: opts.thinking }), timeoutMs);
      return { ok: true as const, ...out, latencyMs: Math.round(performance.now() - t0) };
    } catch (err) {
      return { ok: false as const, ...classifyError(err), latencyMs: Math.round(performance.now() - t0) };
    }
  }

  const okResult = (v: ParsedVerdict, latencyMs: number, usage: Usage | null): CloudResult => ({
    ok: true,
    ...v,
    latencyMs,
    usage,
    ...meta,
  });
  const failResult = (ruleId: string, reason: CloudFailReason, message: string, latencyMs: number, usage: Usage | null): CloudResult => ({
    ok: false,
    ruleId,
    reason,
    message,
    latencyMs,
    usage,
    ...meta,
  });

  /**
   * Prompt v8 (P69): the audio call answers the built-in rules and lists the sounds it hears, without
   * seeing the custom rules; a text-only call matches that list against the custom rules. Results come
   * back in input order; the summed usage rides on the first one; custom rules carry both calls' latency.
   */
  async function describeFirst(
    input: AudioInput,
    p: NonNullable<CloudPrompt["describeFirst"]>,
    audioPart: { inlineData: { mimeType: string; data: string } }[],
  ): Promise<CloudResult[]> {
    const builtins = input.rules.filter((x) => x.kind !== "custom");
    const customs = input.rules.filter((x) => x.kind === "custom");
    const builtinIds = builtins.map((x) => x.id);
    const customIds = customs.map((x) => x.id);
    const order = input.rules.map((x) => x.id);
    const a = await run(p.describe({ ...input, rules: builtins }), audioPart, soundsSchema(builtinIds));
    if (!a.ok) return order.map((id) => failResult(id, a.reason, a.message, a.latencyMs, null));

    const byId = new Map<string, CloudResult>();
    const parsedA = parseAudio(a.text, builtinIds);
    for (const id of builtinIds) {
      const v = parsedA.get(id);
      byId.set(id, v ? okResult(v, a.latencyMs, null) : failResult(id, "invalid_response", "rule missing from reply", a.latencyMs, null));
    }
    let usage = a.usage;
    const sounds = parseSounds(a.text);
    if (sounds === null) {
      for (const id of customIds) byId.set(id, failResult(id, "invalid_response", "no sounds in reply", a.latencyMs, null));
    } else {
      const b = await run(p.match({ ...input, rules: customs }, sounds), [], audioSchema(customIds));
      const latency = a.latencyMs + b.latencyMs;
      if (!b.ok) {
        for (const id of customIds) byId.set(id, failResult(id, b.reason, b.message, latency, null));
      } else {
        if (b.usage) usage = { inputTokens: (usage?.inputTokens ?? 0) + b.usage.inputTokens, outputTokens: (usage?.outputTokens ?? 0) + b.usage.outputTokens };
        const parsedB = parseAudio(b.text, customIds);
        for (const id of customIds) {
          const v = parsedB.get(id);
          byId.set(id, v ? okResult(v, latency, null) : failResult(id, "invalid_response", "rule missing from reply", latency, null));
        }
      }
    }
    // Usage rides on the first entry only, so totals are not double-counted.
    return order.map((id, i) => ({ ...byId.get(id)!, usage: i === 0 ? usage : null }));
  }

  return {
    config,

    /** `boxes` (P72): ask for boxes on the last frame in the same call. Off = today's prompt and schema. */
    async verifyVisual(input: VisualInput, opts: { boxes?: boolean } = {}): Promise<CloudResult> {
      if (input.frames.length === 0) throw new RangeError("verifyVisual needs at least one frame");
      const frames = [...input.frames].sort((a, b) => a.atMs - b.atMs).slice(-cloudFramesFor(input.rule.id));
      const text = prompt.visual({ ...input, frames });
      const r = await run(
        opts.boxes ? `${text}\n\n${BOX_PROMPT}` : text,
        frames.map((f) => ({ inlineData: { mimeType: f.mimeType, data: f.data } })),
        visualSchema({ boxes: opts.boxes }),
      );
      const id = input.rule.id;
      if (!r.ok) return failResult(id, r.reason, r.message, r.latencyMs, null);
      const v = parseVisual(r.text, id, { boxes: opts.boxes });
      return v ? okResult(v, r.latencyMs, r.usage) : failResult(id, "invalid_response", r.text.slice(0, 200), r.latencyMs, r.usage);
    },

    async classifyAudio(input: AudioInput): Promise<CloudResult[]> {
      if (input.rules.length === 0) throw new RangeError("classifyAudio needs at least one rule");
      const ids = input.rules.map((x) => x.id);
      // MediaRecorder gives "audio/webm;codecs=opus"; the API's types have no parameters.
      const audioPart = [{ inlineData: { mimeType: input.clip.mimeType.split(";")[0].trim(), data: input.clip.data } }];
      if (prompt.describeFirst && input.rules.some((x) => x.kind === "custom")) return describeFirst(input, prompt.describeFirst, audioPart);
      const r = await run(prompt.audio(input), audioPart, audioSchema(ids, { source: audioSourceFor(prompt, input) }));
      // Usage rides on the first entry only, so totals are not double-counted.
      if (!r.ok) return ids.map((id) => failResult(id, r.reason, r.message, r.latencyMs, null));
      const parsed = parseAudio(r.text, ids);
      return ids.map((id, i) => {
        const usage = i === 0 ? r.usage : null;
        const v = parsed.get(id);
        return v ? okResult(v, r.latencyMs, usage) : failResult(id, "invalid_response", "rule missing from reply", r.latencyMs, usage);
      });
    },
  };
}

export type CloudVerifier = ReturnType<typeof createCloudVerifier>;
