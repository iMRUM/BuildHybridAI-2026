// @vitest-environment node
import { describe, expect, it } from "vitest";
import { decodeClip, hasFfmpeg } from "./clipFixtures";
import { TriggerEngine, type AudioEngineEvent } from "./engine";
import { concat, noise, RATE } from "./testSignals";

const DIR = "tools/harness/clips/audio/";

/** 4 s of a real room recording (warm-up, as the hub hears before anything happens), the clip, 2 s of faint noise. */
function run(name: string): AudioEngineEvent[] {
  const clip = decodeClip(DIR + name)!;
  const room = decodeClip(DIR + "room-tone.mp3")!.subarray(0, 4 * RATE);
  const sig = concat(room, clip, noise(2, 0.001, 12));
  const e = new TriggerEngine(0);
  const out: AudioEngineEvent[] = [];
  const n = RATE / 50;
  for (let i = 0; i < sig.length; i += n) {
    const c = sig.subarray(i, Math.min(sig.length, i + n));
    out.push(...e.pushPcm(c, ((i + c.length) * 1000) / RATE));
  }
  return out;
}

describe.skipIf(!hasFfmpeg)("real harness clips", () => {
  it.each(["smoke-alarm-real-1.mp3", "smoke-alarm-real-2.mp3", "smoke-alarm-t3-noisy.mp3"])(
    "%s carries the T3 hint",
    (name) => {
      expect(run(name).some((e) => e.alarmPattern === "t3")).toBe(true);
    },
  );

  it("kettle whistle never carries a pattern", () => {
    expect(run("kettle-whistle.mp3").filter((e) => e.alarmPattern)).toEqual([]);
  });

  it("room tone raises no event", () => {
    expect(run("room-tone.mp3")).toEqual([]);
  });

  // Crying starts with a spike, and the 10 s gap holds the sustained report back in a 6 s clip.
  it.each(["baby-crying-2.mp3", "baby-crying-3.mp3", "baby-crying-far.mp3"])("%s raises an event", (name) => {
    expect(run(name).length).toBeGreaterThan(0);
  });

  it("microwave beeps (observation only)", () => {
    const ev = run("microwave-beeps.mp3");
    console.info("microwave-beeps:", ev.map((e) => `${e.reason}/${e.alarmPattern ?? "-"}`).join(", "));
  });
});
