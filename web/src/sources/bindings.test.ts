import { describe, expect, it } from "vitest";
import { loadBindings, removeBinding, saveBinding } from "./bindings";

function fakeStorage(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    get length() {
      return m.size;
    },
  };
}

describe("source bindings", () => {
  it("round-trips per source id", () => {
    const s = fakeStorage();
    saveBinding("a", { videoDeviceId: "cam1" }, s);
    saveBinding("b", { fileUrl: "/x.mp4", fileName: "x.mp4" }, s);
    removeBinding("b", s);
    expect(loadBindings(s)).toEqual({ a: { videoDeviceId: "cam1" } });
  });

  it("reads corrupt JSON as empty", () => {
    const s = fakeStorage();
    s.setItem("hearthguard.sourceBindings", "{nope");
    expect(loadBindings(s)).toEqual({});
  });

  it("swallows storage errors", () => {
    const bad = {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    } as unknown as Storage;
    expect(loadBindings(bad)).toEqual({});
    expect(() => saveBinding("a", {}, bad)).not.toThrow();
  });
});
