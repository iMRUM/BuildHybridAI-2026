import { describe, expect, it } from "vitest";
import { clearPairing, joinUrl, loadPairing, parsePairing, savePairing } from "./pairing";

function memory(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
  } as Storage;
}
const throwing = (): Storage =>
  ({
    getItem: () => {
      throw new Error("blocked");
    },
    setItem: () => {
      throw new Error("blocked");
    },
    removeItem: () => {
      throw new Error("blocked");
    },
  }) as unknown as Storage;

describe("pairing", () => {
  it("round-trips a join URL, encoding awkward ids", () => {
    const p = { hid: "u/1 &x", sourceId: "s=2" };
    const url = joinUrl("https://hub.example", p);
    expect(url.startsWith("https://hub.example/node?")).toBe(true);
    expect(parsePairing(new URL(url).search)).toEqual(p);
  });
  it("is null when a param is missing or empty", () => {
    expect(parsePairing("?hid=a")).toBeNull();
    expect(parsePairing("?source=b")).toBeNull();
    expect(parsePairing("?hid=&source=b")).toBeNull();
    expect(parsePairing("")).toBeNull();
  });
  it("remembers, loads and clears a pairing", () => {
    const s = memory();
    expect(loadPairing(s)).toBeNull();
    savePairing({ hid: "h", sourceId: "s" }, s);
    expect(loadPairing(s)).toEqual({ hid: "h", sourceId: "s" });
    clearPairing(s);
    expect(loadPairing(s)).toBeNull();
  });
  it("ignores junk in storage", () => {
    const s = memory();
    s.setItem("hearthguard.nodePairing", "{nope");
    expect(loadPairing(s)).toBeNull();
    s.setItem("hearthguard.nodePairing", JSON.stringify({ hid: 1 }));
    expect(loadPairing(s)).toBeNull();
  });
  it("never throws when storage is unavailable", () => {
    const s = throwing();
    expect(loadPairing(s)).toBeNull();
    expect(() => savePairing({ hid: "h", sourceId: "s" }, s)).not.toThrow();
    expect(() => clearPairing(s)).not.toThrow();
  });
});
