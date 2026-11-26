// P77: the audio heartbeat (spec docs/superpowers/specs/2026-11-24-p77-audio-heartbeat-design.md).
import { describe, expect, it } from "vitest";
import { TriggerEngine, type AudioEngineEvent } from "./engine";
import { concat, mix, noise, RATE, silence, tone } from "./testSignals";

/** Push a 16 kHz signal in 20 ms chunks; returns all events. */
function feed(e: TriggerEngine, sig: Float32Array): AudioEngineEvent[] {
  const out: AudioEngineEvent[] = [];
  const n = RATE / 50;
  for (let i = 0; i < sig.length; i += n) {
    const chunk = sig.subarray(i, Math.min(sig.length, i + n));
    out.push(...e.pushPcm(chunk, ((i + chunk.length) * 1000) / RATE));
  }
  return out;
}
const beats = (evs: AudioEngineEvent[]) => evs.filter((e) => e.reason === "heartbeat").map((e) => e.at / 1000);
const pcm = async (b: Blob) => new Int16Array((await b.arrayBuffer()).slice(44));

describe("TriggerEngine audio heartbeat", () => {
  it("emits a heartbeat after audioHeartbeatSec with no level event", () => {
    const evs = feed(new TriggerEngine(0, { audioHeartbeatSec: 20 }), noise(41, 0.05));
    const b = beats(evs);
    expect(b).toHaveLength(2);
    expect(b[0]).toBeCloseTo(20, 0);
    expect(b[1]).toBeCloseTo(40, 0);
    expect(evs.filter((x) => x.reason !== "heartbeat" && x.at > 4000)).toHaveLength(0);
  });

  it("a level event resets the heartbeat", () => {
    const sig = concat(noise(15, 0.05), mix(noise(0.5, 0.05, 2), tone(1000, 0.5, 0.6)), noise(25.5, 0.05, 3));
    const evs = feed(new TriggerEngine(0, { audioHeartbeatSec: 20 }), sig);
    expect(evs.some((x) => x.reason === "spike" && Math.abs(x.at - 15_000) < 600)).toBe(true);
    const b = beats(evs);
    expect(b[0]).toBeGreaterThan(34);
    expect(b[0]).toBeLessThan(36.5);
  });

  it("no heartbeat when the ring is silent", () => {
    for (const sig of [silence(41), noise(41, 0.0002)]) expect(beats(feed(new TriggerEngine(0, { audioHeartbeatSec: 20 }), sig))).toEqual([]);
    // The timer still restarts: a quiet steady sound that starts later (level trigger already settled on
    // a faint room, so it stays below spike/sustained) gets a heartbeat within one interval.
    const evs = feed(new TriggerEngine(0, { audioHeartbeatSec: 20 }), concat(noise(30, 0.0002), noise(25, 0.0006, 2)));
    expect(evs.filter((x) => x.reason !== "heartbeat" && x.at > 4000)).toHaveLength(0);
    const b = beats(evs);
    expect(b).toHaveLength(1);
    expect(b[0]).toBeGreaterThan(30);
    expect(b[0]).toBeLessThanOrEqual(50.1);
  });

  it("active clip picks the loudest 5 s", async () => {
    const e = new TriggerEngine(0);
    feed(e, concat(silence(2), tone(800, 1, 0.5), silence(9)));
    const s = await pcm(e.activeClip(12_000)!);
    expect(s.length).toBe(5 * RATE);
    expect(Math.max(...Array.from(s, Math.abs))).toBeGreaterThan(0.3 * 32767);
  });

  it("active clip shorter than 5 s at start", async () => {
    expect(new TriggerEngine(0).activeClip(0)).toBeNull();
    const e = new TriggerEngine(0);
    feed(e, noise(2, 0.05));
    const s = await pcm(e.activeClip(2000)!);
    expect(s.length).toBeGreaterThan(1.9 * RATE);
    expect(s.length).toBeLessThanOrEqual(2 * RATE);
  });
});
