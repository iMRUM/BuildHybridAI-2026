import { describe, expect, it } from "vitest";
import { DAY_MS, digestWindowStart, lastSeenKey, readLastSeen, writeLastSeen } from "./window";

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

describe("digestWindowStart", () => {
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
