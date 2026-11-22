import { describe, expect, it } from "vitest";
import { TRIGGER_DEFAULTS } from "./defaults";
import { TriggerEngine, type AudioEngineEvent } from "./engine";
import { concat, mix, noise, RATE, silence, tone } from "./testSignals";

const W = 160 * 90;
const flat = () => new Uint8Array(W).fill(100);
function block(): Uint8Array {
  const f = flat();
  for (let i = 0; i < 2000; i++) f[i] = 220;
  return f;
}

/** Push a 16 kHz signal in 20 ms chunks starting at `startAt`; returns all events. */
function feed(e: TriggerEngine, sig: Float32Array, startAt = 0): AudioEngineEvent[] {
  const out: AudioEngineEvent[] = [];
  const n = RATE / 50;
  for (let i = 0; i < sig.length; i += n) {
    const chunk = sig.subarray(i, Math.min(sig.length, i + n));
    out.push(...e.pushPcm(chunk, startAt + ((i + chunk.length) * 1000) / RATE));
  }
  return out;
}

describe("TriggerEngine video", () => {
  it("emits motion for a moving block", () => {
    const e = new TriggerEngine(0);
    e.pushGrey(flat(), 0);
    expect(e.pushGrey(block(), 333).candidate).toBe("motion");
  });

  it("emits exactly one heartbeat in 30 s of a still picture", () => {
    const e = new TriggerEngine(0);
    const kinds = [];
    for (let t = 0; t <= 30_333; t += 333) kinds.push(e.pushGrey(flat(), t).candidate);
    expect(kinds.filter((k) => k === "heartbeat")).toHaveLength(1);
  });

  it("a forced heartbeat pushes the next one 30 s out", () => {
    const e = new TriggerEngine(0);
    expect(e.forceHeartbeat(10_000)).toBe("heartbeat");
    expect(e.pushGrey(flat(), 30_000).candidate).toBeNull();
    expect(e.heartbeatInSec(30_000)).toBe(10);
  });
});

describe("TriggerEngine audio", () => {
  const room = (s: number, seed = 1) => noise(s, 0.002, seed);
  const t3 = () => {
    const beep = () => tone(3100, 0.5, 0.3);
    const sig = concat(beep(), silence(0.5), beep(), silence(0.5), beep(), silence(2));
    return mix(sig, room(sig.length / RATE, 2));
  };

  it("reports a T3 alarm after room tone", () => {
    const e = new TriggerEngine(0);
    const events = feed(e, concat(room(4), t3()));
    expect(events.some((ev) => ev.alarmPattern === "t3")).toBe(true);
    expect(events[0].reason).toBe("spike");
  });

  it("the clip window is 2 s before + 3 s after the trigger (P55)", () => {
    expect(TRIGGER_DEFAULTS).toMatchObject({ clipBeforeMs: 2000, clipAfterMs: 3000 });
  });

  it("clip() waits for the 3 s tail, then gives a 5 s WAV", async () => {
    const e = new TriggerEngine(0);
    const events = feed(e, concat(room(4), tone(800, 0.1, 0.5)));
    expect(events).toHaveLength(1);
    let blob: Blob | null = null;
    const p = e.clip(events[0].at).then((b) => (blob = b));
    await Promise.resolve();
    expect(blob).toBeNull();
    feed(e, room(1.2, 3), 4100);
    await Promise.resolve();
    expect(blob).toBeNull();
    feed(e, room(2, 4), 5300);
    await p;
    expect(blob!.type).toBe("audio/wav");
    expect(blob!.size).toBe(44 + 5 * RATE * 2);
  });

  it("clip() rejects once the window has left the ring", async () => {
    const e = new TriggerEngine(0);
    const events = feed(e, concat(room(4), tone(800, 0.1, 0.5), room(12, 4)));
    await expect(e.clip(events[0].at)).rejects.toThrow(RangeError);
  });
});

describe("TriggerEngine clip lifecycle (review fixes)", () => {
  const room = (s: number, seed = 1) => noise(s, 0.002, seed);

  it("dispose() settles a clip still waiting for its tail", async () => {
    const e = new TriggerEngine(0);
    const [ev] = feed(e, concat(room(4), tone(800, 0.1, 0.5)));
    const p = e.clip(ev.at);
    e.dispose();
    const blob = await p;
    expect(blob.type).toBe("audio/wav");
    expect(blob.size).toBeGreaterThan(44);
  });

  it("an event in the first seconds gets a shorter clip, not 'expired'", async () => {
    const e = new TriggerEngine(0, { warmupSec: 0.2 });
    const events = feed(e, concat(room(0.5), tone(800, 0.1, 0.5), room(3.5, 3))); // the 3 s tail must arrive
    expect(events.length).toBeGreaterThan(0);
    await expect(e.clip(events[0].at)).resolves.toBeInstanceOf(Blob);
  });

  it("a late alarm-pattern follow-up still has its clip", async () => {
    const e = new TriggerEngine(0);
    const beep = () => tone(3100, 0.5, 0.3);
    const t3 = concat(beep(), silence(0.5), beep(), silence(0.5), beep(), silence(1));
    const sig = concat(room(4), tone(800, 0.1, 0.5), room(3.3, 5), mix(t3, room(t3.length / RATE, 6)));
    const events = feed(e, sig);
    const follow = events.find((ev) => ev.reason === "alarm-pattern");
    expect(follow).toBeDefined();
    expect(follow!.at).toBeLessThan(4200); // carries the clap's time
    await expect(e.clip(follow!.at)).resolves.toBeInstanceOf(Blob);
  });
});
