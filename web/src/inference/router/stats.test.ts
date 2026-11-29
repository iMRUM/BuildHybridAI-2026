import { describe, expect, it } from "vitest";
import { counterText, LOG_SIZE, RouterStats, STATS_NOTIFY_MS, type Decision } from "./stats";

const d = (over: Partial<Decision>): Decision => ({
  at: 0,
  where: "device",
  kind: "frame-check",
  sourceName: "Kitchen cam",
  room: "Kitchen",
  ruleIds: [],
  outcome: "no-match",
  latencyMs: 100,
  framesSent: 0,
  ...over,
});

function setup() {
  const timers: { fn: () => void; ms: number }[] = [];
  const s = new RouterStats(
    () => 0,
    (fn, ms) => timers.push({ fn, ms }),
  );
  return { s, timers };
}

describe("RouterStats", () => {
  it("counts device checks, matches and failures", () => {
    const { s } = setup();
    s.record(d({ outcome: "match" }));
    s.record(d({ outcome: "no-match" }));
    s.record(d({ outcome: "failed", latencyMs: null }));
    s.record(d({ outcome: "dropped", latencyMs: null }));
    s.record(d({ outcome: "paused", latencyMs: null }));
    const v = s.snapshot().device;
    expect(v).toMatchObject({ checks: 3, matches: 1, failures: 1, dropped: 1, paused: 1 });
    expect(v.latency.last).toBe(100);
  });

  it("snapshot decisions count as frames that left the home and nothing else", () => {
    const { s } = setup();
    s.record(d({ where: "cloud", kind: "snapshot", outcome: "confirmed", framesSent: 1, latencyMs: null }));
    s.record(d({ where: "cloud", kind: "snapshot", outcome: "confirmed", framesSent: 1, latencyMs: null }));
    s.record(d({ where: "cloud", kind: "snapshot", outcome: "error", framesSent: 0, latencyMs: null, reason: "snapshot: x" }));
    const snap = s.snapshot();
    expect(snap.framesUploaded).toEqual({ confirm: 0, vision: 0, snapshot: 2 });
    expect(snap.cloud).toMatchObject({ confirmations: 0, confirmed: 0, audio: 0, vision: 0 });
    expect(snap.cloud.latency.median).toBeNull();
    expect(counterText(snap)).toContain("2 frames uploaded");
  });

  it("clip decisions count confirmed uploads as video clips and nothing else", () => {
    const { s } = setup();
    s.record(d({ where: "cloud", kind: "clip", outcome: "confirmed", framesSent: 0, latencyMs: null }));
    s.record(d({ where: "cloud", kind: "clip", outcome: "error", framesSent: 0, latencyMs: null, reason: "clip: x" }));
    const snap = s.snapshot();
    expect(snap.videoClipsUploaded).toBe(1);
    expect(snap.framesUploaded).toEqual({ confirm: 0, vision: 0, snapshot: 0 });
    expect(snap.cloud.confirmations).toBe(0);
    expect(snap.log).toHaveLength(2);
  });

  it("splits confirm outcomes and adds framesSent to framesUploaded.confirm", () => {
    const { s } = setup();
    s.record(d({ where: "cloud", kind: "confirm", outcome: "confirmed", framesSent: 3 }));
    s.record(d({ where: "cloud", kind: "confirm", outcome: "dismissed", framesSent: 5 }));
    s.record(d({ where: "cloud", kind: "confirm", outcome: "undecided", framesSent: 2 }));
    const snap = s.snapshot();
    expect(snap.cloud).toMatchObject({ confirmations: 3, confirmed: 1, dismissed: 1, undecided: 1 });
    expect(snap.framesUploaded).toEqual({ confirm: 10, vision: 0, snapshot: 0 });
    expect(snap.framesUploadedWithoutCause).toBe(0);
  });

  it("vision decisions count as cloud, never as device checks", () => {
    const { s } = setup();
    s.record(d({ where: "cloud", kind: "vision", outcome: "match", framesSent: 1 }));
    s.record(d({ where: "cloud", kind: "vision", outcome: "capped", latencyMs: null }));
    const snap = s.snapshot();
    expect(snap.device.checks).toBe(0);
    expect(snap.cloud.vision).toBe(2);
    expect(snap.cloud.capped).toBe(0);
    expect(snap.cloud.spaced).toBe(1);
    expect(snap.framesUploaded.vision).toBe(1);
  });

  it("vision frames held back by spacing count apart from the cap (P80)", () => {
    const { s } = setup();
    s.record(d({ where: "cloud", kind: "vision", outcome: "capped", latencyMs: null }));
    s.record(d({ where: "cloud", kind: "vision", outcome: "capped", latencyMs: null, reason: "daily cloud cap" }));
    s.record(d({ where: "cloud", kind: "vision", outcome: "capped", latencyMs: null, reason: "cloud paused" }));
    const snap = s.snapshot();
    expect(snap.cloud.spaced).toBe(1);
    expect(snap.cloud.capped).toBe(2);
    expect(snap.cloud.vision).toBe(3);
  });

  it("counts audio checks and tokens", () => {
    const { s } = setup();
    s.record(d({ where: "cloud", kind: "audio", outcome: "match" }));
    s.addTokens(250);
    s.addTokens(50);
    expect(s.snapshot().cloud).toMatchObject({ audio: 1, tokens: 300 });
  });

  it("log-only outcomes do not change counters", () => {
    const { s } = setup();
    for (const outcome of ["cooldown", "no-rule", "rejected", "error", "skipped"] as const)
      s.record(d({ outcome, latencyMs: null }));
    const snap = s.snapshot();
    expect(snap.device.checks).toBe(0);
    expect(snap.log).toHaveLength(5);
  });

  it("median and p95 over the last 100 latencies", () => {
    const { s } = setup();
    for (let i = 1; i <= 120; i++) s.record(d({ latencyMs: i }));
    const l = s.snapshot().device.latency;
    expect(l.last).toBe(120);
    expect(l.median).toBe(70.5);
    expect(l.p95).toBe(115);
  });

  it("log is newest first and capped", () => {
    const { s } = setup();
    for (let i = 0; i < LOG_SIZE + 10; i++) s.record(d({ at: i }));
    const log = s.snapshot().log;
    expect(log).toHaveLength(LOG_SIZE);
    expect(log[0].at).toBe(LOG_SIZE + 9);
  });

  it("snapshot identity is stable until a change", () => {
    const { s } = setup();
    const a = s.snapshot();
    expect(s.snapshot()).toBe(a);
    s.setQueueDepth(2);
    const b = s.snapshot();
    expect(b).not.toBe(a);
    expect(b.queueDepth).toBe(2);
    s.setQueueDepth(2);
    expect(s.snapshot()).toBe(b);
  });

  it("subscribe is throttled with a trailing call", () => {
    const { s, timers } = setup();
    let calls = 0;
    const off = s.subscribe(() => calls++);
    s.record(d({}));
    s.record(d({}));
    s.setState("running");
    expect(timers).toHaveLength(1);
    expect(timers[0].ms).toBe(STATS_NOTIFY_MS);
    expect(calls).toBe(0);
    timers[0].fn();
    expect(calls).toBe(1);
    s.record(d({}));
    expect(timers).toHaveLength(2);
    off();
    timers[1].fn();
    expect(calls).toBe(1);
  });
});

describe("counterText", () => {
  it("summarises the hybrid split", () => {
    const { s } = setup();
    for (let i = 0; i < 3; i++) s.record(d({}));
    s.record(d({ where: "cloud", kind: "confirm", outcome: "confirmed", framesSent: 4 }));
    expect(counterText(s.snapshot())).toBe(
      "3 on-device checks · 1 cloud confirmation · 4 frames uploaded, all with cause",
    );
  });

  it("uses singular for one check and one frame", () => {
    const { s } = setup();
    s.record(d({}));
    s.record(d({ where: "cloud", kind: "vision", outcome: "no-match", framesSent: 1 }));
    expect(counterText(s.snapshot())).toBe(
      "1 on-device check · 0 cloud confirmations · 1 frame uploaded, all with cause",
    );
  });
});

describe("RouterStats latest boxes (P75)", () => {
  const flame = { label: "flame", box: [1, 2, 3, 4] as [number, number, number, number], kind: "rule" as const };

  it("keeps a source's latest boxes after LOG_SIZE newer decisions", () => {
    const { s } = setup();
    s.record(d({ where: "cloud", kind: "confirm", sourceId: "s1", outcome: "confirmed", boxes: [flame], boxesAt: 5 }));
    for (let i = 0; i < LOG_SIZE; i++) s.record(d({ sourceId: "s1" }));
    expect(s.snapshot().log.some((x) => x.boxes)).toBe(false);
    expect(s.snapshot().latestBoxes).toEqual({ s1: { boxes: [flame], at: 5 } });
  });

  it("lets a newer empty box list replace older boxes", () => {
    const { s } = setup();
    s.record(d({ where: "cloud", kind: "confirm", sourceId: "s1", boxes: [flame], boxesAt: 5 }));
    s.record(d({ where: "cloud", kind: "vision", sourceId: "s1", boxes: [], at: 9 }));
    expect(s.snapshot().latestBoxes.s1).toEqual({ boxes: [], at: 9 });
  });

  it("forgets a source's boxes", () => {
    const { s } = setup();
    s.record(d({ where: "cloud", kind: "confirm", sourceId: "s1", boxes: [flame], boxesAt: 5 }));
    s.forgetBoxes("s1");
    expect(s.snapshot().latestBoxes).toEqual({});
  });
});
