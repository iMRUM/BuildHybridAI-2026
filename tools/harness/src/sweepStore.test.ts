import { describe, expect, it } from "vitest";
import { LIVE_CONFIG, type SweepRecord } from "./sweep";
import { createSweepStore } from "./sweepStore";

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), m };
};
const rec = (label: string, date = "2026-11-21T00:00:00Z", complete = true): SweepRecord => ({
  config: { ...LIVE_CONFIG, label },
  date,
  complete,
  rows: [],
  costUsd: 0,
});

describe("sweepStore", () => {
  it("keeps every saved record across store instances", () => {
    const s = mem();
    createSweepStore(s).save(rec("a"));
    createSweepStore(s).save(rec("b"));
    expect(createSweepStore(s).list().map((r) => r.config.label)).toEqual(["a", "b"]);
  });
  it("replaces a record with the same label and date (a partial becomes complete)", () => {
    const st = createSweepStore(mem());
    st.save(rec("a", "d1", false));
    st.save(rec("a", "d1", true));
    expect(st.list()).toHaveLength(1);
    expect(st.list()[0].complete).toBe(true);
  });
  it("reads corrupt storage as empty", () => {
    const s = mem();
    s.setItem("hearthguard.p46.sweep", "{not json");
    expect(createSweepStore(s).list()).toEqual([]);
  });
  it("works in memory without storage, and clears", () => {
    const st = createSweepStore(null);
    st.save(rec("a"));
    expect(st.list()).toHaveLength(1);
    st.clear();
    expect(st.list()).toEqual([]);
  });
});
