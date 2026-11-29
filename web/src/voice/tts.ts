// Text to speech through Firebase AI Logic (spec §10.2). Returns WAV bytes.
// P95: gemini-3.1-flash-tts-preview shut down on 2026-11-17 (it now answers 403). The 3.8 TTS
// models read the text verbatim, so the delivery style goes in speechMetadata, and unary replies
// are already a WAV file.
import { getGenerativeModel, ResponseModality, type AI } from "firebase/ai";
import { recordCost } from "../inference/cost/ledger";
import { browserKV, CloudCaps, guardCall } from "../inference/router/cap";
import { isWav, pcmToWav } from "./wav";

export const TTS_MODEL = "gemini-3.8-flash-lite-tts";
export const TTS_VOICE = "Kore";
export const TTS_STYLE = "clear and firm";

export type Synth = (text: string) => Promise<Uint8Array>;

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function createFirebaseSynth(
  ai: AI,
  voice: string = TTS_VOICE,
  deps: { caps?: { tryCall(atMs: number): boolean; canCall(atMs: number): boolean }; now?: () => number } = {},
): Synth {
  const caps = deps.caps ?? new CloudCaps(browserKV());
  const now = deps.now ?? Date.now;
  const model = getGenerativeModel(ai, {
    model: TTS_MODEL,
    generationConfig: {
      responseModalities: [ResponseModality.AUDIO],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } }, languageCode: "en-US" },
    },
  });
  return async (text) => {
    const r = await guardCall(caps, now, () => model.generateContent([{ type: "text", text, speechMetadata: { style: TTS_STYLE } }]));
    const u = r.response.usageMetadata;
    recordCost({
      at: now(),
      kind: "tts",
      model: TTS_MODEL,
      where: "cloud",
      inputTokens: u?.promptTokenCount ?? 0,
      outputTokens: u?.candidatesTokenCount ?? 0,
    });
    const data = r.response.inlineDataParts()?.[0]?.inlineData.data;
    if (!data) throw new Error("no audio in response");
    const bytes = base64ToBytes(data);
    // A raw PCM (audio/l16) reply still needs a header for Web Audio.
    return isWav(bytes) ? bytes : pcmToWav(bytes);
  };
}
