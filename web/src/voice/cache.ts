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
export const SYNTH_TIMEOUT_MS = 15_000;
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
  /** A synthesis that takes longer is abandoned, so a hung call can't block its phrase forever. */
  synthTimeoutMs?: number;
}): SpeechCache {
  const synthTimeoutMs = deps.synthTimeoutMs ?? SYNTH_TIMEOUT_MS;
  const now = deps.now ?? Date.now;
  const log = deps.log ?? ((m: string) => console.info(m));
  const memo = new Map<string, Promise<SpeechClip>>();
  let synthCalls = 0;

  const keyOf = async (text: string) =>
    hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(`${TTS_MODEL}|${TTS_VOICE}|${TTS_STYLE}|${text}`)));

  /** Today's count of successful syntheses (UTC day). */
  const used = (): { day: string; n: number } => {
    const day = new Date(now()).toISOString().slice(0, 10);
    try {
      const c = JSON.parse(deps.kv?.get(CAP_KEY) ?? "null") as { day?: string; n?: number } | null;
      if (c?.day === day && typeof c.n === "number") return { day, n: c.n };
    } catch {
      // corrupt counter: start over
    }
    return { day, n: 0 };
  };

  const withTimeout = (p: Promise<Uint8Array>) =>
    new Promise<Uint8Array>((resolve, reject) => {
      const t = setTimeout(() => reject(new Error("speech timed out")), synthTimeoutMs);
      p.then(
        (v) => (clearTimeout(t), resolve(v)),
        (e) => (clearTimeout(t), reject(e)),
      );
    });

  const load = async (text: string): Promise<SpeechClip> => {
    const key = await keyOf(text);
    const stored = await deps.store.get(key).catch(() => null);
    if (stored) return { key, bytes: stored };
    // Only successes count, so a broken setup doesn't use up the day's budget.
    if (deps.kv && used().n >= SPEECH_DAILY_CAP) throw new Error("speech limit");
    synthCalls++;
    log(`[tts] synth ${key}`);
    const bytes = await withTimeout(deps.synth(text));
    if (deps.kv) {
      const u = used();
      deps.kv.set(CAP_KEY, JSON.stringify({ day: u.day, n: u.n + 1 }));
    }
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
