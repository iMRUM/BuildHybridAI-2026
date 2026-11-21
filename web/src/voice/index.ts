// Shared speech cache for this tab (hub, alerts view): Firebase AI Logic TTS + IndexedDB.
import { getAI, GoogleAIBackend } from "firebase/ai";
import { app } from "../firebase/app";
import { browserKV } from "../inference/router/cap";
import { createSpeechCache, type SpeechCache } from "./cache";
import { idbStore } from "./idbStore";
import { createFirebaseSynth } from "./tts";

let shared: SpeechCache | null = null;

export function sharedSpeech(): SpeechCache {
  shared ??= createSpeechCache({
    synth: createFirebaseSynth(getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true })),
    store: idbStore(),
    kv: browserKV(),
  });
  return shared;
}

export type { SpeechCache, SpeechClip } from "./cache";
