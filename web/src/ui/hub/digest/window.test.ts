import { act, renderHook } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AWAY_MIN_MS, DAY_MS, digestWindowStart, wasAway, lastSeenKey, readLastSeen, useLastSeen, writeLastSeen } from "./window";

describe("useLastSeen", () => {
  it("returns the time the tab was hidden when it is shown again", () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(NOW - 5 * 3_600_000);
      const s = fakeStorage({ [lastSeenKey("h1")]: String(NOW - 10 * 3_600_000) });
      const { result, rerender } = renderHook(({ hidden }) => useLastSeen("h1", hidden, s), { initialProps: { hidden: false } });
      expect(result.current).toBe(NOW - 10 * 3_600_000);
      vi.setSystemTime(NOW - 4 * 3_600_000);
      rerender({ hidden: true }); // hidden at T-4h
      vi.setSystemTime(NOW);
      act(() => rerender({ hidden: false }));
      expect(result.current).toBe(NOW - 4 * 3_600_000);
    } finally {
      vi.useRealTimers();
    }
  });
});

const NOW = 1_800_000_000_000;

function fakeStorage(init: Record<string, string> = {}): Storage {
  const m = new Map(Object.entries(init));
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    get length() {
      return m.size;
    },
  };
}

describe("wasAway (P14: a reload is not being out)", () => {
  it("no last-seen → not away", () => expect(wasAway(null, NOW)).toBe(false));
  it("a reload or a short tab switch → not away", () => expect(wasAway(NOW - 30_000, NOW)).toBe(false));
  it("gone for a few minutes → away", () => expect(wasAway(NOW - AWAY_MIN_MS, NOW)).toBe(true));
});

describe("digestWindowStart", () => {
  it("a reload a moment ago → last 24 h, not 'since 30 s ago'", () => expect(digestWindowStart(NOW - 30_000, NOW)).toBe(NOW - DAY_MS));
  it("no last-seen → last 24 h", () => expect(digestWindowStart(null, NOW)).toBe(NOW - DAY_MS));
  it("recent last-seen → since then", () => expect(digestWindowStart(NOW - 3_600_000, NOW)).toBe(NOW - 3_600_000));
  it("older than a day → capped at 24 h", () => expect(digestWindowStart(NOW - 2 * DAY_MS, NOW)).toBe(NOW - DAY_MS));
  it("future last-seen → last 24 h", () => expect(digestWindowStart(NOW + 1e6, NOW)).toBe(NOW - DAY_MS));
});

describe("last-seen storage", () => {
  it("garbage last-seen falls back", () => {
    const s = fakeStorage({ [lastSeenKey("h1")]: "abc" });
    expect(readLastSeen("h1", s)).toBeNull();
  });
  it("round-trips per household", () => {
    const s = fakeStorage();
    writeLastSeen("h1", NOW, s);
    expect(readLastSeen("h1", s)).toBe(NOW);
    expect(readLastSeen("h2", s)).toBeNull();
    expect(lastSeenKey("h1")).toBe("hearthguard.hubLastSeen.h1");
  });
  it("storage errors are swallowed", () => {
    const s = {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    } as unknown as Storage;
    expect(readLastSeen("h1", s)).toBeNull();
    expect(() => writeLastSeen("h1", NOW, s)).not.toThrow();
  });
});
