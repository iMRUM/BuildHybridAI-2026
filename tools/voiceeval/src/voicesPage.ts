// TTS voice comparison (P49, Task 5).
import type { AI } from "firebase/ai";

export type VoicesDeps = {
  ai: AI;
  guard: () => void;
  spend: (usd: number) => void;
  log: (m: string) => void;
  save: (rel: string, body: Blob | string) => Promise<void>;
  synth: (text: string, voice: string, style: string) => Promise<{ wav: Uint8Array; usd: number }>;
};

export async function runVoices(_deps: VoicesDeps): Promise<string> {
  throw new Error("not built yet");
}
