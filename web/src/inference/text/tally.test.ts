import { describe, expect, it, vi } from "vitest";
import { createTextTally } from "./tally";

describe("text tally", () => {
  it("counts device and cloud, ignores unknown", () => {
    const t = createTextTally();
    t.record("device");
    t.record("cloud");
    t.record("device");
    t.record("unknown");
    expect(t.get()).toEqual({ device: 2, cloud: 1 });
  });
  it("get is stable between changes and subscribe fires on record", () => {
    const t = createTextTally();
    const a = t.get();
    expect(t.get()).toBe(a);
    const cb = vi.fn();
    const off = t.subscribe(cb);
    t.record("cloud");
    expect(cb).toHaveBeenCalledTimes(1);
    expect(t.get()).not.toBe(a);
    off();
    t.record("cloud");
    expect(cb).toHaveBeenCalledTimes(1);
  });
});
