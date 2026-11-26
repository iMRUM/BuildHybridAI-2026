// P77: a heartbeat audio event asks only the mic's custom audio rules, within half the daily cap.
import { describe, expect, it, vi } from "vitest";
import { BUILTINS } from "../../rules/builtins";
import { CooldownGate } from "../../rules/cooldown";
import type { CustomRule, Rule, Source } from "../../rules/model";
import type { AudioTriggerEvent } from "../../triggers";
import type { CloudResult } from "../cloud";
import { AudioCoordinator, type AudioDeps } from "./audio";
import { STOP_REASON } from "./cap";
import type { Decision } from "./stats";

const mic: Source = { id: "mic1", name: "Garden mic", room: "Garden", kind: "local", modalities: ["audio"] };
const custom = (id: string, over: Partial<CustomRule> = {}): CustomRule => ({
  id, name: id, kind: "custom", modality: "audio", detect: "Birds singing", sources: "all", severity: "info",
  actions: [], cooldownSec: 300, confirmInCloud: true, enabled: true, ...over,
});
const birdsong = custom("birdsong");
const ok = (ruleId: string, match: boolean): CloudResult => ({
  ruleId, ok: true, match, confidence: match ? 0.99 : 0.01, alertText: "", note: "", latencyMs: 900, model: "m", promptVersion: 5,
  usage: { inputTokens: 100, outputTokens: 20 },
});
const beat = (over: Partial<AudioTriggerEvent> = {}): AudioTriggerEvent => ({
  sourceId: "mic1", sourceName: "Garden mic", room: "Garden", reason: "heartbeat", at: 1000, levelDbfs: -40, floorDbfs: -42,
  alarmPattern: null, frame: null, clip: () => Promise.resolve(new Blob(["wav"], { type: "audio/wav" })), ...over,
});

function setup(matches: string[], over: Partial<AudioDeps> = {}) {
  const log: Decision[] = [];
  const writes: string[] = [];
  const classify = vi.fn(async (input: { rules: Rule[] }) => input.rules.map((r) => ok(r.id, matches.includes(r.id))));
  const deps: AudioDeps = {
    classify: classify as unknown as AudioDeps["classify"],
    tryCall: () => true,
    stop: () => null,
    callsUsed: () => 0,
    cooldown: new CooldownGate(),
    now: () => 1000,
    setTimer: () => {},
    write: async (w) => void writes.push(w.rule.id),
    log: (d) => void log.push(d),
    addTokens: vi.fn(),
    blobToBase64: async () => "d2F2",
    ...over,
  };
  const flush = () => new Promise((r) => setTimeout(r, 0));
  return { a: new AudioCoordinator(deps), classify, log, writes, flush };
}
const asked = (c: ReturnType<typeof vi.fn>) => (c.mock.calls[0][0] as { rules: Rule[] }).rules.map((r) => r.id);

describe("AudioCoordinator heartbeat (P77)", () => {
  it("heartbeat asks only custom audio rules", async () => {
    const { a, classify, log, flush } = setup([]);
    a.handle(mic, [...BUILTINS, birdsong], beat());
    await flush();
    expect(classify).toHaveBeenCalledTimes(1);
    expect(asked(classify)).toEqual(["birdsong"]);
    expect(log[0]).toMatchObject({ outcome: "no-match", trigger: "heartbeat", ruleIds: ["birdsong"] });
  });

  it("heartbeat with only built-in audio rules makes no call and no log", async () => {
    const { a, classify, log, flush } = setup([]);
    a.handle(mic, [...BUILTINS], beat());
    await flush();
    expect(classify).not.toHaveBeenCalled();
    expect(log).toEqual([]);
  });

  it("custom rule on another mic makes no call", async () => {
    const { a, classify, flush } = setup([]);
    a.handle(mic, [...BUILTINS, custom("birdsong", { sources: ["mic2"] })], beat());
    await flush();
    expect(classify).not.toHaveBeenCalled();
  });

  it("heartbeat budget: skipped at half the daily cap", async () => {
    const at250 = setup([], { callsUsed: () => 250 });
    at250.a.handle(mic, [birdsong], beat());
    await at250.flush();
    expect(at250.classify).not.toHaveBeenCalled();
    expect(at250.log[0]).toMatchObject({ outcome: "skipped", reason: "heartbeat budget", ruleIds: ["birdsong"] });
    const at249 = setup([], { callsUsed: () => 249 });
    at249.a.handle(mic, [birdsong], beat());
    await at249.flush();
    expect(at249.classify).toHaveBeenCalledTimes(1);
  });

  it("paused cloud past the heartbeat budget logs the pause, not the budget", async () => {
    const { a, classify, log, flush } = setup([], { callsUsed: () => 300, tryCall: () => false, stop: () => "paused" });
    a.handle(mic, [birdsong], beat());
    await flush();
    expect(classify).not.toHaveBeenCalled();
    expect(log[0]).toMatchObject({ outcome: "skipped", reason: STOP_REASON.paused });
  });

  it("paused cloud skips the heartbeat", async () => {
    const { a, classify, log, flush } = setup([], { tryCall: () => false, stop: () => "paused" });
    a.handle(mic, [birdsong], beat());
    await flush();
    expect(classify).not.toHaveBeenCalled();
    expect(log[0]).toMatchObject({ outcome: "skipped", reason: STOP_REASON.paused });
  });

  it("cooling custom rule is left out of the heartbeat", async () => {
    const cooldown = new CooldownGate();
    const frogs = custom("frogs");
    cooldown.allow(frogs, "mic1", 900);
    const { a, classify, flush } = setup([], { cooldown });
    a.handle(mic, [birdsong, frogs], beat());
    await flush();
    expect(asked(classify)).toEqual(["birdsong"]);
  });

  it("heartbeat match writes the event", async () => {
    const { a, writes, log, flush } = setup(["birdsong"]);
    a.handle(mic, [...BUILTINS, birdsong], beat());
    await flush();
    expect(writes).toEqual(["birdsong"]);
    expect(log[0]).toMatchObject({ outcome: "match", trigger: "heartbeat" });
  });

  it("a level event still asks built-in and custom rules together", async () => {
    const { a, classify, flush } = setup([]);
    a.handle(mic, [...BUILTINS, birdsong], beat({ reason: "spike" }));
    await flush();
    expect(asked(classify)).toContain("birdsong");
    expect(asked(classify)).toContain("baby-crying");
  });
});
