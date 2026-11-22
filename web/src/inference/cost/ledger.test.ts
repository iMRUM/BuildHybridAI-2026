import { describe, expect, it } from "vitest";
import type { KV } from "../router/cap";
import { costEntries, costSummary, recordCost, resetCost } from "./ledger";

function memKV(): KV {
  const m = new Map<string, string>();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k) };
}

const DAY1 = new Date(2026, 10, 22, 10, 0).getTime();
const DAY2 = new Date(2026, 10, 23, 10, 0).getTime();
const LITE = "gemini-3.5-flash-lite";

describe("cost ledger", () => {
  it("records and sums by kind", () => {
    const kv = memKV();
    recordCost({ at: DAY1, kind: "visual", model: LITE, where: "cloud", inputTokens: 1000, outputTokens: 100 }, kv);
    recordCost({ at: DAY1, kind: "visual", model: LITE, where: "cloud", inputTokens: 1000, outputTokens: 100 }, kv);
    recordCost({ at: DAY1, kind: "ask", model: "nano", where: "device", inputTokens: 0, outputTokens: 0 }, kv);
    const s = costSummary(DAY1, kv);
    expect(s.calls).toBe(3);
    expect(s.cloudCalls).toBe(2);
    expect(s.byKind.visual.usd).toBeCloseTo((2 * (1000 * 0.3 + 100 * 2.5)) / 1e6, 10);
    expect(s.byKind.ask.calls).toBe(1);
    expect(s.byKind.ask.usd).toBe(0);
  });

  it("an unknown cloud model costs null and is not summed", () => {
    const kv = memKV();
    recordCost({ at: DAY1, kind: "tts", model: "x", where: "cloud", inputTokens: 10, outputTokens: 10 }, kv);
    expect(costEntries(DAY1, kv)[0].usd).toBeNull();
    expect(costSummary(DAY1, kv).usd).toBe(0);
  });

  it("a new day starts empty", () => {
    const kv = memKV();
    recordCost({ at: DAY1, kind: "audio", model: LITE, where: "cloud", inputTokens: 1, outputTokens: 1 }, kv);
    expect(costEntries(DAY2, kv)).toEqual([]);
  });

  it("caps entries at 2000 a day, dropping the oldest", () => {
    const kv = memKV();
    const full = Array.from({ length: 2000 }, (_, i) => ({ at: DAY1 + i, kind: "visual", model: LITE, where: "cloud", inputTokens: 1, outputTokens: 1, usd: 0 }));
    kv.set("hearthguard.costLedger", JSON.stringify({ day: "2026-11-22", entries: full }));
    recordCost({ at: DAY1 + 2000, kind: "visual", model: LITE, where: "cloud", inputTokens: 1, outputTokens: 1 }, kv);
    const e = costEntries(DAY1, kv);
    expect(e).toHaveLength(2000);
    expect(e[0].at).toBe(DAY1 + 1);
  });

  it("reset empties the ledger", () => {
    const kv = memKV();
    recordCost({ at: DAY1, kind: "audio", model: LITE, where: "cloud", inputTokens: 1, outputTokens: 1 }, kv);
    resetCost(kv);
    expect(costEntries(DAY1, kv)).toEqual([]);
  });

  it("blocked storage never throws", () => {
    const bad: KV = {
      get: () => {
        throw new Error("blocked");
      },
      set: () => {
        throw new Error("blocked");
      },
      remove: () => {
        throw new Error("blocked");
      },
    };
    expect(() => recordCost({ at: DAY1, kind: "ask", model: LITE, where: "cloud", inputTokens: 1, outputTokens: 1 }, bad)).not.toThrow();
    expect(() => costSummary(DAY1, bad)).not.toThrow();
    expect(() => resetCost(bad)).not.toThrow();
  });
});
