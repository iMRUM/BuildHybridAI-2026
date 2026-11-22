import { describe, expect, it } from "vitest";
import { LevelDetector, rmsDbfs } from "./audioLevel";
import { concat, mix, noise, silence, tone, windows } from "./testSignals";

type Fire = { at: number; kind: "spike" | "sustained" };

function run(sig: Float32Array): Fire[] {
  const d = new LevelDetector(0);
  const fires: Fire[] = [];
  for (const [w, at] of windows(sig)) {
    const r = d.push(w, at);
    if (r.fired) fires.push({ at, kind: r.fired });
  }
  return fires;
}

const room = (sec: number, seed = 1) => noise(sec, 0.002, seed);

describe("rmsDbfs", () => {
  it("is about -3 dBFS for a full-scale sine and -120 for silence", () => {
    expect(rmsDbfs(tone(1000, 0.05, 1))).toBeCloseTo(-3.01, 1);
    expect(rmsDbfs(silence(0.05))).toBe(-120);
  });
});

describe("LevelDetector", () => {
  it("fires a spike on a short loud burst over room tone", () => {
    const fires = run(concat(room(5), mix(room(0.1, 2), tone(800, 0.1, 0.5)), room(2, 3)));
    expect(fires).toEqual([{ at: expect.closeTo(5050, -2), kind: "spike" }]);
  });

  it("never fires during the 3 s warm-up", () => {
    expect(run(concat(room(1), tone(800, 0.1, 0.5), room(3, 4)))).toEqual([]);
  });

  it("fires sustained about 2 s into a steady moderate sound", () => {
    // amp 0.006 ≈ -47 dBFS: 11 dB over room tone, so sustained but not a spike.
    const fires = run(concat(room(5), mix(room(3, 5), tone(500, 3, 0.006))));
    expect(fires.map((f) => f.kind)).toEqual(["sustained"]);
    expect(fires[0].at - 5000).toBeGreaterThanOrEqual(1900);
    expect(fires[0].at - 5000).toBeLessThanOrEqual(2200);
  });

  it("tolerates a 200 ms dip but not a 500 ms one", () => {
    const quiet = (s: number) => room(s, 6);
    const loud = (s: number) => mix(room(s, 7), tone(500, s, 0.006));
    const dip200 = run(concat(room(5), loud(1), quiet(0.2), loud(2)));
    expect(dip200.some((f) => f.kind === "sustained" && f.at <= 5000 + 2200 + 200)).toBe(true);
    const dip500 = run(concat(room(5), loud(1), quiet(0.5), loud(0.7)));
    expect(dip500).toEqual([]);
  });

  it("fires once for two spikes 5 s apart, twice for 11 s apart", () => {
    const burst = () => tone(800, 0.1, 0.5);
    expect(run(concat(room(5), burst(), room(5, 8), burst(), room(1, 9)))).toHaveLength(1);
    expect(run(concat(room(5), burst(), room(11, 8), burst(), room(1, 9)))).toHaveLength(2);
  });

  it("re-reports a continuing loud sound after the gap, until the floor adapts", () => {
    const fires = run(concat(room(4), noise(120, 0.05, 10)));
    expect(fires.length).toBeGreaterThanOrEqual(2);
    expect(fires.length).toBeLessThanOrEqual(4);
    expect(fires.every((f) => f.at < 4000 + 45_000)).toBe(true);
  });
});

describe("LevelDetector startup (review fix)", () => {
  it("does not fire after a silent first window followed by room tone", () => {
    expect(run(concat(silence(0.05), room(60, 21)))).toEqual([]);
  });

  it("counts warm-up from the first window, not from construction", () => {
    const d = new LevelDetector(0);
    const fires: string[] = [];
    // Audio only starts 5 s after the detector was created (permission prompt, worklet load).
    for (const [w, at] of windows(concat(silence(0.05), room(10, 22)), 50, 5000)) {
      const r = d.push(w, at);
      if (r.fired) fires.push(r.fired);
    }
    expect(fires).toEqual([]);
  });
});
