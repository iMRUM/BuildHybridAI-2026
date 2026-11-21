// The eval's cloud calls (P49): the same options as the app's, plus the raw usage for cost.
import { getGenerativeModel, InferenceMode, ResponseModality, Schema, type AI, type ThinkingLevel } from "firebase/ai";
import type { ModelCall } from "../../../web/src/inference/cloud/verifier";
import { withThinkingFallback } from "../../../web/src/inference/cloud/verifier";
import { base64ToBytes, TTS_MODEL } from "../../../web/src/voice/tts";
import { pcmToWav } from "../../../web/src/voice/wav";
import { usageCostUsd, type UsageMetadataLike } from "./pricing";

/** Calls cost money; every call reports its cost here. */
export type Spend = (usd: number) => void;

/** A ModelCall like firebaseModelCall (cloud only, JSON schema, temperature 0, thinking fallback) that keeps the usage. */
export function recordingCall(ai: AI, onUsage: (u: UsageMetadataLike, model: string) => void): ModelCall {
  return async ({ model, prompt, parts, schema, timeoutMs }) => {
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
    );
    const u = (res.response.usageMetadata ?? {}) as UsageMetadataLike;
    onUsage(u, model);
    return {
      text: res.response.text(),
      usage: { inputTokens: u.promptTokenCount ?? 0, outputTokens: (u.candidatesTokenCount ?? 0) + (u.thoughtsTokenCount ?? 0) },
    };
  };
}

/** Retries a call on 429 / 503 with backoff (the quota project may rate-limit a burst). */
export async function withRetry<T>(fn: () => Promise<T>, tries = 4): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await fn();
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e);
      if (i >= tries - 1 || !/429|503|RESOURCE_EXHAUSTED|UNAVAILABLE|overloaded|AppCheck: Fetch/i.test(msg)) throw e;
      await new Promise((r) => setTimeout(r, 2000 * 2 ** i));
    }
  }
}

const NON_ENGLISH = /in (spanish|french|german|italian|portuguese)/i;

/**
 * TTS with a voice and a style line, as the app's createFirebaseSynth does (same model and output),
 * but with the case's own style and the usage kept for cost. Non-English styles drop the en-US hint.
 */
export function evalSynth(ai: AI, spend: Spend) {
  const models = new Map<string, ReturnType<typeof getGenerativeModel>>();
  const modelFor = (voice: string, english: boolean) => {
    const key = `${voice}|${english}`;
    if (!models.has(key))
      models.set(
        key,
        getGenerativeModel(ai, {
          model: TTS_MODEL,
          generationConfig: {
            responseModalities: [ResponseModality.AUDIO],
            speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } }, ...(english ? { languageCode: "en-US" } : {}) },
          },
        }),
      );
    return models.get(key)!;
  };
  return async (text: string, voice: string, style: string): Promise<{ wav: Uint8Array; usd: number }> => {
    const r = await withRetry(() => modelFor(voice, !NON_ENGLISH.test(style)).generateContent(`${style} ${text}`));
    const usd = usageCostUsd((r.response.usageMetadata ?? {}) as UsageMetadataLike, TTS_MODEL);
    spend(usd);
    const data = r.response.inlineDataParts()?.[0]?.inlineData.data;
    if (!data) throw new Error(`no audio for "${text.slice(0, 30)}" (${voice})`);
    return { wav: pcmToWav(base64ToBytes(data)), usd };
  };
}

export const transcriptSchema = Schema.object({ properties: { text: Schema.string() } });
