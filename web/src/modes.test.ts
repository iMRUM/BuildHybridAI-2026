import { describe, expect, it } from "vitest";
import { MODES, getLastMode, homePath, modeForPath, roleScreenMode, setLastMode } from "./modes";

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

describe("home (P89)", () => {
  const saved = (mode?: string) => {
    const s = memoryStorage();
    if (mode) s.setItem("hearthguard.lastMode", mode);
    return s;
  };

  it.each([
    ["/hub", "hub"],
    ["/hub/", "hub"],
    ["/node", "node"],
    ["/alerts", "alerts"],
    ["/alerts/h1/e1", "alerts"],
  ])("reads %s as the %s screen", (path, mode) => {
    expect(modeForPath(path)).toBe(mode);
  });

  it.each(["/", "/household", "/join/h/i", "/demo/cameras", "/debug/router", "/hubby", "/alertsx"])(
    "gives %s no role",
    (path) => {
      expect(modeForPath(path)).toBeNull();
    },
  );

  it("matches paths the way the router does, ignoring case (final review M1)", () => {
    expect(modeForPath("/HUB")).toBe("hub");
    expect(roleScreenMode("/Alerts/")).toBe("alerts");
    expect(roleScreenMode("/alerts/h/e")).toBeNull();
  });

  it("the current screen's role wins over the saved one", () => {
    expect(homePath("/node", saved("hub"))).toBe("/node");
  });

  it("a role-less screen goes to the saved role", () => {
    expect(homePath("/household", saved("alerts"))).toBe("/alerts");
    expect(homePath("/", saved("node"))).toBe("/node");
  });

  it("with no role anywhere, home is the picker", () => {
    expect(homePath("/", saved())).toBe("/");
  });

  it("blocked storage still finds home from the path, else the picker", () => {
    expect(homePath("/alerts/h/e", throwingStorage())).toBe("/alerts");
    expect(homePath("/household", throwingStorage())).toBe("/");
  });
});
