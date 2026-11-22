// Text to speech through Firebase AI Logic (spec §10.2). Returns WAV bytes.
import { getGenerativeModel, ResponseModality, type AI } from "firebase/ai";
import { pcmToWav } from "./wav";

export const TTS_MODEL = "gemini-3.1-flash-tts-preview";
export const TTS_VOICE = "Kore";
export const TTS_STYLE = "Say clearly and firmly:";

export type Synth = (text: string) => Promise<Uint8Array>;

export function base64ToBytes(b64: string): Uint8Array {
  const bin = atob(b64);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function createFirebaseSynth(ai: AI, voice: string = TTS_VOICE): Synth {
  const model = getGenerativeModel(ai, {
    model: TTS_MODEL,
    generationConfig: {
      responseModalities: [ResponseModality.AUDIO],
      speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: voice } }, languageCode: "en-US" },
    },
  });
  return async (text) => {
    const r = await model.generateContent(`${TTS_STYLE} ${text}`);
    const data = r.response.inlineDataParts()?.[0]?.inlineData.data;
    if (!data) throw new Error("no audio in response");
    return pcmToWav(base64ToBytes(data));
  };
}
