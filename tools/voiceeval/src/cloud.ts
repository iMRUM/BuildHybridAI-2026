// The eval's cloud calls (P49): the same options as the app's, plus the raw usage for cost.
import { getGenerativeModel, InferenceMode, ResponseModality, Schema, type AI, type ThinkingLevel } from "firebase/ai";
import type { ModelCall } from "../../../web/src/inference/cloud/verifier";
import { withThinkingFallback } from "../../../web/src/inference/cloud/verifier";
import { base64ToBytes, TTS_MODEL } from "../../../web/src/voice/tts";
import { isWav, pcmToWav } from "../../../web/src/voice/wav";
import { usageCostUsd, type UsageMetadataLike } from "./pricing";
import { withRetry } from "./retry";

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

const NON_ENGLISH = /in (spanish|french|german|italian|portuguese)/i;

/** The 3.8 TTS request (P98): the text is read verbatim, so the style rides in speechMetadata, as in createFirebaseSynth. */
export function ttsParts(text: string, style: string) {
  // Case styles end in ":" ("Say calmly:"); the style field takes the note alone, as clipgen sends it (P109).
  return [{ type: "text" as const, text, speechMetadata: { style: style.replace(/\s*:\s*$/, "") } }];
}

/** 3.8 unary replies are already a WAV file; raw PCM is still wrapped. */
export function asWav(bytes: Uint8Array): Uint8Array {
  return isWav(bytes) ? bytes : pcmToWav(bytes);
}

/**
 * TTS with a voice and a style line, as the app's createFirebaseSynth does (same model and output),
 * but with the case's own style and the usage kept for cost. Non-English styles drop the en-US hint.
 */
export function evalSynth(ai: AI, spend: Spend, guard: () => void) {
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
    const r = await withRetry(() => modelFor(voice, !NON_ENGLISH.test(style)).generateContent(ttsParts(text, style)), { guard });
    const usd = usageCostUsd((r.response.usageMetadata ?? {}) as UsageMetadataLike, TTS_MODEL);
    spend(usd);
    const data = r.response.inlineDataParts()?.[0]?.inlineData.data;
    if (!data) throw new Error(`no audio for "${text.slice(0, 30)}" (${voice})`);
    return { wav: asWav(base64ToBytes(data)), usd };
  };
}

export const transcriptSchema = Schema.object({ properties: { text: Schema.string() } });
