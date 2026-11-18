import { describe, expect, it } from "vitest";
import { createBudget } from "./budget";
import { costUsd, estimateCall, PRICES } from "./pricing";

function memStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

describe("createBudget", () => {
  it("persists spend across instances", () => {
    const s = memStorage();
    const b = createBudget(s);
    b.add(0.4);
    b.add(0.4);
    expect(createBudget(s).spentUsd()).toBeCloseTo(0.8);
  });

  it("refuses an estimate that would cross the $1.50 cap", () => {
    const b = createBudget(memStorage());
    b.add(1.4);
    expect(b.capUsd).toBe(1.5);
    expect(b.canAfford(0.2)).toBe(false);
    expect(b.canAfford(0.1)).toBe(true);
  });

  it("falls back to memory when storage throws", () => {
    const bad = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    };
    const b = createBudget(bad);
    b.add(0.3);
    expect(b.spentUsd()).toBeCloseTo(0.3);
    expect(createBudget(null).spentUsd()).toBe(0);
  });
});

describe("pricing", () => {
  it("prices known models and refuses unknown ones", () => {
    expect(costUsd({ inputTokens: 1_000_000, outputTokens: 0 }, "gemini-3.5-flash-lite")).toBeCloseTo(PRICES["gemini-3.5-flash-lite"].inPerM);
    expect(() => costUsd({ inputTokens: 1, outputTokens: 1 }, "mystery-model")).toThrow();
  });

  it("estimates more tokens for more frames", () => {
    expect(estimateCall("visual", 5, 0).inputTokens).toBeGreaterThan(estimateCall("visual", 1, 0).inputTokens);
    expect(estimateCall("audio", 0, 5).inputTokens).toBeGreaterThan(0);
  });
});
