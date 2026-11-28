import { describe, expect, it } from "vitest";
import { MODES, getLastMode, setLastMode } from "./modes";

function memoryStorage(): Storage {
  const m = new Map<string, string>();
  return {
    get length() { return m.size; },
    clear: () => m.clear(),
    getItem: (k) => m.get(k) ?? null,
    key: (i) => [...m.keys()][i] ?? null,
    removeItem: (k) => void m.delete(k),
    setItem: (k, v) => void m.set(k, String(v)),
  };
}

function throwingStorage(): Storage {
  const boom = () => { throw new Error("blocked"); };
  return { length: 0, clear: boom, getItem: boom, key: boom, removeItem: boom, setItem: boom };
}

describe("modes", () => {
  it("maps the three modes to their paths", () => {
    expect(MODES.map((m) => m.path)).toEqual(["/hub", "/node", "/alerts"]);
  });

  it("names the modes in plain words (P78)", () => {
    expect(MODES.map((m) => [m.label, m.blurb])).toEqual([
      ["Hub", "This laptop watches the cameras"],
      ["Camera", "This phone is a camera for the hub"],
      ["Alerts", "Get alerts on this phone"],
    ]);
  });

  it("remembers the last mode", () => {
    const s = memoryStorage();
    setLastMode("node", s);
    expect(getLastMode(s)).toBe("node");
    expect(s.getItem("hearthguard.lastMode")).toBe("node");
  });

  it("ignores a stored value that is not a mode", () => {
    const s = memoryStorage();
    s.setItem("hearthguard.lastMode", "garbage");
    expect(getLastMode(s)).toBeNull();
  });

  it("survives storage that throws", () => {
    const s = throwingStorage();
    expect(getLastMode(s)).toBeNull();
    expect(() => setLastMode("hub", s)).not.toThrow();
  });
});
