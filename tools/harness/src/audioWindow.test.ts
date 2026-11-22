// @vitest-environment node
import { describe, expect, it } from "vitest";
import { decodeClip, hasFfmpeg } from "../../../web/src/triggers/clipFixtures";
import { appAudioWindow, windowToClip } from "./audioWindow";

const RATE = 16000;
const DIR = "tools/harness/clips/audio/";
const room = () => decodeClip(DIR + "room-tone.mp3")!;

describe.skipIf(!hasFfmpeg)("appAudioWindow on real clips", () => {
  it("a real smoke alarm triggers with the T3 pattern and a 5 s window", () => {
    const w = appAudioWindow(decodeClip(DIR + "smoke-alarm-real-1.mp3")!, room());
    expect(w.triggered).toBe(true);
    expect(w.alarmPattern).toBe("t3");
    expect(w.samples.length).toBe(5 * RATE);
  });

  it.each(["kettle-whistle.mp3", "microwave-beeps.mp3"])("%s carries no alarm pattern", (name) => {
    expect(appAudioWindow(decodeClip(DIR + name)!, room()).alarmPattern).toBeNull();
  });

  it("room tone raises no trigger and falls back to a 5 s window", () => {
    const w = appAudioWindow(room(), room());
    expect(w.triggered).toBe(false);
    expect(w.samples.length).toBe(5 * RATE);
  });

  it("the default window is the app's 2 s before + 3 s after (P55)", () => {
    const clip = decodeClip(DIR + "glass-break-1.mp3")!;
    expect(appAudioWindow(clip, room()).samples).toEqual(appAudioWindow(clip, room(), 2000, 3000).samples);
  });

  it("moving the window later keeps 5 s but holds more of the event (2 s before, 3 s after)", () => {
    const clip = decodeClip(DIR + "glass-break-1.mp3")!;
    const early = appAudioWindow(clip, room(), 4000, 1000);
    const late = appAudioWindow(clip, room(), 2000, 3000);
    expect(late.samples.length).toBe(5 * RATE);
    const energy = (s: Float32Array) => s.reduce((a, x) => a + x * x, 0);
    expect(energy(late.samples)).toBeGreaterThan(energy(early.samples));
  });

  it("a shorter before-window gives a 3 s clip", () => {
    const w = appAudioWindow(decodeClip(DIR + "help-shout-1.mp3")!, room(), 2000, 1000);
    expect(w.triggered).toBe(true);
    expect(w.samples.length).toBe(3 * RATE);
  });
});

describe("appAudioWindow edge cases", () => {
  it("a short silent clip with a silent room does not throw", () => {
    const w = appAudioWindow(new Float32Array(RATE / 2), new Float32Array(RATE));
    expect(w.triggered).toBe(false);
    expect(w.samples.length).toBeGreaterThan(0);
    expect(w.samples.length).toBeLessThanOrEqual(5 * RATE);
  });

  it("windowToClip encodes a 16 kHz WAV with the window's duration", async () => {
    const clip = await windowToClip({ samples: new Float32Array(5 * RATE), triggered: true, alarmPattern: null, rate: RATE });
    expect(clip.mimeType).toBe("audio/wav");
    expect(clip.durationMs).toBe(5000);
    expect(clip.data.length).toBeGreaterThan(0);
  });
});
