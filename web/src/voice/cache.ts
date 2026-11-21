// Phrase cache: memory → ClipStore (IndexedDB) → TTS. Repeats make no TTS call.
import type { KV } from "../inference/router/cap";
import { TTS_MODEL, TTS_STYLE, TTS_VOICE, type Synth } from "./tts";

export type ClipStore = {
  get(key: string): Promise<Uint8Array | null>;
  put(key: string, bytes: Uint8Array): Promise<void>;
};
export type SpeechClip = { key: string; bytes: Uint8Array };
export type SpeechCache = {
  get(text: string): Promise<SpeechClip>;
  keyOf(text: string): Promise<string>;
  stats(): { synthCalls: number };
};

export const SPEECH_DAILY_CAP = 100;
const CAP_KEY = "hg.ttsCount";

export function memoryStore(): ClipStore {
  const m = new Map<string, Uint8Array>();
  return {
    get: async (k) => m.get(k) ?? null,
    put: async (k, b) => void m.set(k, b),
  };
}

const hex = (buf: ArrayBuffer) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");

export function createSpeechCache(deps: {
  synth: Synth;
  store: ClipStore;
  kv?: KV;
  now?: () => number;
  log?: (m: string) => void;
}): SpeechCache {
  const now = deps.now ?? Date.now;
  const log = deps.log ?? ((m: string) => console.info(m));
  const memo = new Map<string, Promise<SpeechClip>>();
  let synthCalls = 0;

  const keyOf = async (text: string) =>
    hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${TTS_MODEL}|${TTS_VOICE}|${TTS_STYLE}|${text}`)));

  /** Takes one unit of today's budget, or throws "speech limit". */
  const spend = () => {
    if (!deps.kv) return;
    const day = new Date(now()).toISOString().slice(0, 10);
    let n = 0;
    try {
      const c = JSON.parse(deps.kv.get(CAP_KEY) ?? "null") as { day?: string; n?: number } | null;
      if (c?.day === day && typeof c.n === "number") n = c.n;
    } catch {
      // corrupt counter: start over
    }
    if (n >= SPEECH_DAILY_CAP) throw new Error("speech limit");
    deps.kv.set(CAP_KEY, JSON.stringify({ day, n: n + 1 }));
  };

  const load = async (text: string): Promise<SpeechClip> => {
    const key = await keyOf(text);
    const stored = await deps.store.get(key).catch(() => null);
    if (stored) return { key, bytes: stored };
    spend();
    synthCalls++;
    log(`[tts] synth ${key}`);
    const bytes = await deps.synth(text);
    await deps.store.put(key, bytes).catch(() => {});
    return { key, bytes };
  };

  return {
    keyOf,
    get(text) {
      let p = memo.get(text);
      if (!p) {
        p = load(text);
        memo.set(text, p);
        p.catch(() => {
          if (memo.get(text) === p) memo.delete(text);
        });
      }
      return p;
    },
    stats: () => ({ synthCalls }),
  };
}
