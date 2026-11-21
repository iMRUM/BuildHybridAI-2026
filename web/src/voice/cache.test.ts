import { describe, expect, it, vi } from "vitest";
import { createSpeechCache, memoryStore, SPEECH_DAILY_CAP } from "./cache";
import type { KV } from "../inference/router/cap";

const memKV = (): KV => {
  const m = new Map<string, string>();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k) };
};
const bytesFor = (t: string) => new TextEncoder().encode(t);

function setup(synthImpl?: (t: string) => Promise<Uint8Array>) {
  const synth = vi.fn(synthImpl ?? (async (t: string) => bytesFor(t)));
  const log = vi.fn();
  let t = Date.UTC(2026, 10, 21, 12);
  const cache = createSpeechCache({ synth, store: memoryStore(), kv: memKV(), now: () => t, log });
  return { cache, synth, log, advanceDays: (d: number) => (t += d * 86_400_000) };
}

describe("speech cache", () => {
  it("second get of same text makes no synth call", async () => {
    const { cache, synth, log } = setup();
    const a = await cache.get("Off the counter!");
    const b = await cache.get("Off the counter!");
    expect(synth).toHaveBeenCalledTimes(1);
    expect(cache.stats().synthCalls).toBe(1);
    expect(b.key).toBe(a.key);
    expect(a.key).toMatch(/^[0-9a-f]{64}$/);
    expect(log).toHaveBeenCalledTimes(1);
    expect(log).toHaveBeenCalledWith(`[tts] synth ${a.key}`);
  });

  it("concurrent gets share one synth", async () => {
    const { cache, synth } = setup();
    await Promise.all([cache.get("Hi"), cache.get("Hi"), cache.get("Hi")]);
    expect(synth).toHaveBeenCalledTimes(1);
  });

  it("store hit makes no synth call", async () => {
    const store = memoryStore();
    const synth = vi.fn(async (t: string) => bytesFor(t));
    const first = createSpeechCache({ synth, store, kv: memKV(), log: () => {} });
    const { key } = await first.get("Hi");
    const second = createSpeechCache({ synth, store, kv: memKV(), log: () => {} });
    const r = await second.get("Hi");
    expect(r.key).toBe(key);
    expect(synth).toHaveBeenCalledTimes(1);
    expect(second.stats().synthCalls).toBe(0);
  });

  it("failure is not cached", async () => {
    let n = 0;
    const { cache, synth } = setup(async (t) => {
      if (n++ === 0) throw new Error("boom");
      return bytesFor(t);
    });
    await expect(cache.get("Hi")).rejects.toThrow("boom");
    await expect(cache.get("Hi")).resolves.toBeTruthy();
    expect(synth).toHaveBeenCalledTimes(2);
  });

  it("different text gets a different key", async () => {
    const { cache } = setup();
    expect(await cache.keyOf("a")).not.toBe(await cache.keyOf("b"));
  });

  it("failed syntheses do not use up the daily cap", async () => {
    const { cache } = setup(async () => {
      throw new Error("403");
    });
    for (let i = 0; i < SPEECH_DAILY_CAP + 5; i++) await expect(cache.get(`p${i}`)).rejects.toThrow("403");
    const ok = setup();
    await expect(ok.cache.get("fine")).resolves.toBeTruthy();
  });

  it("a hung synthesis times out and is not remembered", async () => {
    // Real timers: WebCrypto's digest completes outside fake time.
    let n = 0;
    const synth = vi.fn((t: string) => (n++ === 0 ? new Promise<Uint8Array>(() => {}) : Promise.resolve(bytesFor(t))));
    const cache = createSpeechCache({ synth, store: memoryStore(), log: () => {}, synthTimeoutMs: 50 });
    await expect(cache.get("Hi")).rejects.toThrow("speech timed out");
    await expect(cache.get("Hi")).resolves.toBeTruthy();
    expect(synth).toHaveBeenCalledTimes(2);
  });

  it("caps new phrases per day; cache hits still work; resets next day", async () => {
    const { cache, advanceDays } = setup();
    for (let i = 0; i < SPEECH_DAILY_CAP; i++) await cache.get(`p${i}`);
    await expect(cache.get("one more")).rejects.toThrow("speech limit");
    await expect(cache.get("p0")).resolves.toBeTruthy();
    advanceDays(1);
    await expect(cache.get("one more")).resolves.toBeTruthy();
  });
});
