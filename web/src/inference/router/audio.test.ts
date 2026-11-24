import { describe, expect, it, vi } from "vitest";
import { BUILTINS } from "../../rules/builtins";
import { CooldownGate } from "../../rules/cooldown";
import type { Rule, Source } from "../../rules/model";
import type { AudioTriggerEvent } from "../../triggers";
import type { CloudResult } from "../cloud";
import { ALARM_HOLD_MS, AudioCoordinator, type AudioDeps } from "./audio";
import type { Decision } from "./stats";

const mic: Source = { id: "mic1", name: "Hall mic", room: "Hall", kind: "local", modalities: ["audio"] };
const rules: Rule[] = [...BUILTINS];

const ok = (ruleId: string, match: boolean): CloudResult => ({
  ruleId,
  ok: true,
  match,
  confidence: match ? 0.99 : 0.01,
  alertText: `${ruleId} heard in the Hall.`,
  note: "",
  latencyMs: 900,
  model: "m",
  promptVersion: 2,
  usage: { inputTokens: 100, outputTokens: 20 },
});

const ev = (over: Partial<AudioTriggerEvent> = {}): AudioTriggerEvent => ({
  sourceId: "mic1",
  sourceName: "Hall mic",
  room: "Hall",
  reason: "spike",
  at: 1000,
  levelDbfs: -10,
  floorDbfs: -50,
  alarmPattern: null,
  frame: null,
  clip: () => Promise.resolve(new Blob(["wav"], { type: "audio/wav" })),
  ...over,
});

function setup(matches: string[], over: Partial<AudioDeps> = {}) {
  let now = 1000;
  const timers: { fn: () => void; at: number }[] = [];
  const log: Decision[] = [];
  const writes: string[] = [];
  const classify = vi.fn(async (input: { rules: Rule[] }) => input.rules.map((r) => ok(r.id, matches.includes(r.id))));
  const deps: AudioDeps = {
    classify: classify as unknown as AudioDeps["classify"],
    tryCall: () => true,
    stop: () => null,
    callsUsed: () => 0,
    cooldown: new CooldownGate(),
    now: () => now,
    setTimer: (fn, ms) => timers.push({ fn, at: now + ms }),
    write: async (w) => void writes.push(w.rule.id),
    log: (d) => void log.push(d),
    addTokens: vi.fn(),
    blobToBase64: async () => "d2F2",
    ...over,
  };
  const a = new AudioCoordinator(deps);
  const flush = () => new Promise((r) => setTimeout(r, 0));
  const advance = async (to: number) => {
    now = to;
    for (const t of timers.splice(0).filter((t) => t.at <= to)) t.fn();
    await flush();
  };
  return { a, classify, log, writes, flush, advance, deps };
}

describe("AudioCoordinator", () => {
  it("makes one classify call per sound, deduped across the alarm-pattern follow-up", async () => {
    const { a, classify, flush } = setup([]);
    a.handle(mic, rules, ev());
    a.handle(mic, rules, ev({ reason: "alarm-pattern", alarmPattern: "t3" }));
    await flush();
    expect(classify).toHaveBeenCalledTimes(1);
    const input = classify.mock.calls[0][0] as { rules: Rule[]; clip: { mimeType: string; data: string } };
    expect(input.rules.map((r) => r.id)).toEqual(["smoke-alarm", "baby-crying"]);
    expect(input.clip).toMatchObject({ mimeType: "audio/wav", data: "d2F2" });
  });

  it("writes a baby-crying match at once and logs one cloud audio decision", async () => {
    const { a, writes, log, flush, deps } = setup(["baby-crying"]);
    a.handle(mic, rules, ev());
    await flush();
    expect(writes).toEqual(["baby-crying"]);
    expect(log[0]).toMatchObject({ where: "cloud", kind: "audio", outcome: "match", latencyMs: 900, sourceId: "mic1" });
    expect(deps.addTokens).toHaveBeenCalledWith(120);
  });

  it("names the matched rules in decidedRuleIds, so the tile shows glass, not the first rule asked (P16)", async () => {
    const { a, log, flush } = setup(["glass-breaking"]);
    a.handle(mic, rules.map((r) => ({ ...r, enabled: true })), ev());
    await flush();
    expect(log[0]).toMatchObject({ outcome: "match", decidedRuleIds: ["glass-breaking"] });
    expect(log[0].ruleIds[0]).toBe("smoke-alarm");
  });

  it("writes a smoke-alarm match with t3 already present at once", async () => {
    const { a, writes, flush } = setup(["smoke-alarm"]);
    a.handle(mic, rules, ev({ alarmPattern: "t3" }));
    await flush();
    expect(writes).toEqual(["smoke-alarm"]);
  });

  it("holds a smoke-alarm match without a pattern and writes it when the follow-up arrives", async () => {
    const { a, writes, flush, advance } = setup(["smoke-alarm"]);
    a.handle(mic, rules, ev());
    await flush();
    expect(writes).toEqual([]);
    await advance(4000);
    a.handle(mic, rules, ev({ reason: "alarm-pattern", alarmPattern: "t3" }));
    await flush();
    expect(writes).toEqual(["smoke-alarm"]);
    await advance(1000 + ALARM_HOLD_MS);
    expect(writes).toEqual(["smoke-alarm"]);
  });

  it("rejects a smoke-alarm match with no pattern by the end of the hold", async () => {
    const { a, writes, log, flush, advance } = setup(["smoke-alarm"]);
    a.handle(mic, rules, ev());
    await flush();
    await advance(1000 + ALARM_HOLD_MS);
    expect(writes).toEqual([]);
    expect(log.some((d) => d.outcome === "rejected" && d.reason === "no alarm pattern")).toBe(true);
  });

  it("sends the 5 s clip duration (P55)", async () => {
    const { a, classify, flush } = setup([]);
    a.handle(mic, rules, ev());
    await flush();
    const input = classify.mock.calls[0][0] as unknown as { clip: { durationMs: number } };
    expect(input.clip.durationMs).toBe(5000);
  });

  describe("smoke-alarm hold with the 3 s tail (P55)", () => {
    // The clip is ready at trigger + 3 s, so the cloud verdict lands near trigger + 5 s.
    const lateClip = () => {
      let release!: () => void;
      const ready = new Promise<void>((r) => (release = r));
      const clip = () => ready.then(() => new Blob(["wav"], { type: "audio/wav" }));
      return { clip, release };
    };

    it("accepts a verdict after the tail when the pattern follows before the hold ends", async () => {
      const { a, writes, flush, advance } = setup(["smoke-alarm"]);
      const c = lateClip();
      a.handle(mic, rules, ev({ clip: c.clip }));
      await advance(6000);
      c.release();
      await flush();
      expect(writes).toEqual([]);
      await advance(6500);
      a.handle(mic, rules, ev({ reason: "alarm-pattern", alarmPattern: "t3", clip: c.clip }));
      await flush();
      expect(writes).toEqual(["smoke-alarm"]);
    });

    it("rejects a verdict after the tail when no pattern comes by trigger + 6 s", async () => {
      const { a, writes, log, flush, advance } = setup(["smoke-alarm"]);
      const c = lateClip();
      a.handle(mic, rules, ev({ clip: c.clip }));
      await advance(6000);
      c.release();
      await flush();
      await advance(1000 + ALARM_HOLD_MS);
      expect(writes).toEqual([]);
      expect(log.some((d) => d.outcome === "rejected" && d.reason === "no alarm pattern")).toBe(true);
    });

    it("a slow verdict after the hold is accepted when the pattern came earlier", async () => {
      const { a, writes, flush, advance } = setup(["smoke-alarm"]);
      const c = lateClip();
      a.handle(mic, rules, ev({ clip: c.clip }));
      await advance(5000);
      a.handle(mic, rules, ev({ reason: "alarm-pattern", alarmPattern: "t3", clip: c.clip }));
      await advance(8000);
      c.release();
      await flush();
      expect(writes).toEqual(["smoke-alarm"]);
    });

    it("a slow verdict after the hold is rejected at once without a pattern", async () => {
      const { a, writes, log, flush, advance } = setup(["smoke-alarm"]);
      const c = lateClip();
      a.handle(mic, rules, ev({ clip: c.clip }));
      await advance(8000);
      c.release();
      await flush();
      await advance(8000);
      expect(writes).toEqual([]);
      expect(log.some((d) => d.outcome === "rejected" && d.reason === "no alarm pattern")).toBe(true);
    });
  });

  it("a write carries the sound's camera frame (P24)", async () => {
    const frames: (Blob | null)[] = [];
    const crib = new Blob(["crib"], { type: "image/jpeg" });
    const { a, flush } = setup(["baby-crying"], { write: async (w) => void frames.push(w.frame) });
    a.handle(mic, rules, ev({ frame: crib }));
    await flush();
    expect(frames).toEqual([crib]);
  });

  it("a held smoke-alarm write carries the onset's frame, not the follow-up's (P24)", async () => {
    const frames: (Blob | null)[] = [];
    const onset = new Blob(["onset"], { type: "image/jpeg" });
    const { a, flush, advance } = setup(["smoke-alarm"], { write: async (w) => void frames.push(w.frame) });
    a.handle(mic, rules, ev({ frame: onset }));
    await flush();
    await advance(4000);
    a.handle(mic, rules, ev({ reason: "alarm-pattern", alarmPattern: "t3", frame: new Blob(["later"]) }));
    await flush();
    expect(frames).toEqual([onset]);
  });

  it("classifies a standalone alarm-pattern event with a new at", async () => {
    const { a, classify, writes, flush } = setup(["smoke-alarm"]);
    a.handle(mic, rules, ev({ reason: "alarm-pattern", at: 50_000, alarmPattern: "t3" }));
    await flush();
    expect(classify).toHaveBeenCalledTimes(1);
    expect(writes).toEqual(["smoke-alarm"]);
  });

  it("writes nothing for an undecided result and logs the reason", async () => {
    const fail: CloudResult = {
      ruleId: "baby-crying",
      ok: false,
      reason: "timeout",
      message: "slow",
      latencyMs: 15000,
      model: "m",
      promptVersion: 2,
      usage: null,
    };
    const { a, writes, log, flush } = setup([], {
      classify: (async () => [fail, { ...fail, ruleId: "smoke-alarm" }]) as AudioDeps["classify"],
    });
    a.handle(mic, rules, ev());
    await flush();
    expect(writes).toEqual([]);
    expect(log[0]).toMatchObject({ outcome: "undecided", reason: "timeout" });
  });

  it("logs a clip failure and does not classify", async () => {
    const { a, classify, log, flush } = setup([]);
    a.handle(mic, rules, ev({ clip: () => Promise.reject(new RangeError("clip expired")) }));
    await flush();
    expect(classify).not.toHaveBeenCalled();
    expect(log[0]).toMatchObject({ outcome: "error", reason: "clip expired" });
  });

  it("skips the upload when the daily cap is reached", async () => {
    const clip = vi.fn(() => Promise.resolve(new Blob()));
    const { a, classify, log, flush } = setup([], { tryCall: () => false, stop: () => "limit" });
    a.handle(mic, rules, ev({ clip }));
    await flush();
    expect(clip).not.toHaveBeenCalled();
    expect(classify).not.toHaveBeenCalled();
    expect(log[0]).toMatchObject({ outcome: "skipped", reason: "daily cloud cap", sourceId: "mic1" });
  });

  it("a cloud paused by the owner is logged as paused, not the cap (P58)", async () => {
    const { a, log, flush } = setup([], { tryCall: () => false, stop: () => "paused" });
    a.handle(mic, rules, ev());
    await flush();
    expect(log[0]).toMatchObject({ outcome: "skipped", reason: "cloud paused", sourceId: "mic1" });
  });

  it("ignores a mic with no active audio rules", async () => {
    const { a, classify, log, flush } = setup([]);
    a.handle(mic, rules.filter((r) => r.modality === "visual"), ev());
    await flush();
    expect(classify).not.toHaveBeenCalled();
    expect(log).toEqual([]);
  });

  it("applies the cooldown to repeated matches", async () => {
    const { a, classify, writes, log, flush } = setup(["baby-crying"]);
    a.handle(mic, rules, ev({ at: 1000 }));
    await flush();
    a.handle(mic, rules, ev({ at: 20_000 }));
    await flush();
    expect(writes).toEqual(["baby-crying"]);
    // P57: the cooling rule is not asked again; the decision names it as held.
    expect(classify.mock.calls.map((c) => (c[0] as { rules: Rule[] }).rules.map((r) => r.id))).toEqual([["smoke-alarm", "baby-crying"], ["smoke-alarm"]]);
    expect(log[1]).toMatchObject({ outcome: "no-match", ruleIds: ["smoke-alarm"], heldRuleIds: ["baby-crying"] });
  });

  it("logs a write failure", async () => {
    const { a, log, flush } = setup(["baby-crying"], { write: () => Promise.reject(new Error("denied")) });
    a.handle(mic, rules, ev());
    await flush();
    await flush();
    expect(log.some((d) => d.outcome === "error" && d.reason === "denied")).toBe(true);
  });

  describe("cooldown before the cloud (P57)", () => {
    const baby = rules.find((r) => r.id === "baby-crying")!;
    const smoke = rules.find((r) => r.id === "smoke-alarm")!;
    const asked = (classify: ReturnType<typeof setup>["classify"]) =>
      classify.mock.calls.map((c) => (c[0] as { rules: Rule[] }).rules.map((r) => r.id));

    it("a looping sound while its only rule cools makes no cloud call and spends no cap", async () => {
      const tryCall = vi.fn(() => true);
      const { a, classify, log, writes, advance } = setup(["baby-crying"], { tryCall });
      a.handle(mic, [baby], ev({ at: 1000 }));
      await advance(1000);
      for (const at of [7000, 13_000, 19_000]) {
        a.handle(mic, [baby], ev({ at }));
        await advance(at);
      }
      expect(classify).toHaveBeenCalledTimes(1);
      expect(tryCall).toHaveBeenCalledTimes(1);
      expect(writes).toEqual(["baby-crying"]);
      const held = log.filter((d) => d.outcome === "cooldown");
      expect(held).toHaveLength(3);
      expect(held[0]).toMatchObject({ kind: "audio", where: "cloud", ruleIds: ["baby-crying"], reason: "cooling down", framesSent: 0, latencyMs: null, sourceId: "mic1" });
    });

    it("asks only about the rules that are not cooling", async () => {
      const { a, classify, deps, flush } = setup([]);
      deps.cooldown.allow(baby, "mic1", 500);
      a.handle(mic, rules, ev({ at: 1000 }));
      await flush();
      expect(asked(classify)).toEqual([["smoke-alarm"]]);
    });

    it("an alarm-pattern follow-up for a cooling trigger makes no call", async () => {
      const { a, classify, deps, flush } = setup([]);
      deps.cooldown.allow(baby, "mic1", 500);
      deps.cooldown.allow(smoke, "mic1", 500);
      a.handle(mic, rules, ev({ at: 7000 }));
      a.handle(mic, rules, ev({ at: 7000, reason: "alarm-pattern", alarmPattern: "t3" }));
      await flush();
      expect(classify).not.toHaveBeenCalled();
    });

    it("another mic is not held by mic1's cooldown", async () => {
      const { a, classify, deps, flush } = setup([]);
      deps.cooldown.allow(baby, "mic1", 500);
      deps.cooldown.allow(smoke, "mic1", 500);
      const mic2: Source = { ...mic, id: "mic2", name: "Nursery mic" };
      a.handle(mic2, rules, ev({ sourceId: "mic2", at: 1000 }));
      await flush();
      expect(asked(classify)).toEqual([["smoke-alarm", "baby-crying"]]);
    });

    it("reaches the cloud again once the cooldown ends", async () => {
      const { a, classify, deps, flush } = setup([]);
      deps.cooldown.allow(baby, "mic1", 0);
      a.handle(mic, [baby], ev({ at: baby.cooldownSec * 1000 }));
      await flush();
      expect(classify).toHaveBeenCalledTimes(1);
    });

    it("the smoke-alarm hold still writes after the pattern while baby-crying cools", async () => {
      const { a, classify, writes, deps, flush, advance } = setup(["smoke-alarm"]);
      deps.cooldown.allow(baby, "mic1", 500);
      a.handle(mic, rules, ev());
      await flush();
      expect(asked(classify)).toEqual([["smoke-alarm"]]);
      expect(writes).toEqual([]);
      await advance(4000);
      a.handle(mic, rules, ev({ reason: "alarm-pattern", alarmPattern: "t3" }));
      await flush();
      expect(writes).toEqual(["smoke-alarm"]);
    });

    it("the smoke-alarm hold still rejects with no pattern while baby-crying cools", async () => {
      const { a, writes, log, deps, flush, advance } = setup(["smoke-alarm"]);
      deps.cooldown.allow(baby, "mic1", 500);
      a.handle(mic, rules, ev());
      await flush();
      await advance(1000 + ALARM_HOLD_MS);
      expect(writes).toEqual([]);
      expect(log.some((d) => d.outcome === "rejected" && d.reason === "no alarm pattern")).toBe(true);
    });
  });
});
