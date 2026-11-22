import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { ConfirmedEvent } from "../inference/router/router";
import type { Action, Rule, Source } from "../rules/model";
import type { Reply } from "../sources/webrtc/commands";
import type { PlayResult, SoundPlayer, SoundRef } from "./player";
import { createActionRunner, MUTE_TAIL_MS, SIREN_MAX_MS, type PhoneTarget, type RunnerDeps } from "./runner";

const HUB_IDS = ["cam", "file1"];

function fakePlayer() {
  const listeners = new Set<(s: "on" | "blocked") => void>();
  const results = new Map<string, PlayResult | Error>();
  const playing = new Set<string>();
  const p = {
    play: vi.fn(async (s: SoundRef, _opts?: { loop?: boolean; maxMs?: number }): Promise<PlayResult> => {
      const r = results.get(s.id) ?? { result: "played", durationMs: 1000 };
      if (r instanceof Error) throw r;
      if (r.result === "played") playing.add(s.id);
      return r;
    }),
    playBytes: vi.fn(async (id: string, _bytes: Uint8Array): Promise<PlayResult> => {
      const r = results.get(id) ?? { result: "played", durationMs: 1000 };
      if (r instanceof Error) throw r;
      if (r.result === "played") playing.add(id);
      return r;
    }),
    stop: vi.fn((id?: string) => {
      if (id === undefined) playing.clear();
      else playing.delete(id);
    }),
    isPlaying: (id: string) => playing.has(id),
    state: () => "on" as const,
    onState: (cb: (s: "on" | "blocked") => void) => {
      listeners.add(cb);
      return () => {
        listeners.delete(cb);
      };
    },
  };
  return {
    player: p as unknown as SoundPlayer,
    play: p.play,
    playBytes: p.playBytes,
    stop: p.stop,
    results,
    emit: (s: "on" | "blocked") => listeners.forEach((cb) => cb(s)),
  };
}

type FakePhone = PhoneTarget & { send: ReturnType<typeof vi.fn> };
function phone(id: string, name: string, reply: (cmd: Record<string, unknown>) => Promise<Reply>): FakePhone {
  return { id, name, send: vi.fn(reply) };
}
const played = (durationMs: number) => async (): Promise<Reply> => ({ id: "r", type: "played", durationMs });

const rule = (actions: Action[]): Rule => ({
  id: "r1",
  kind: "custom",
  name: "Dog on couch",
  modality: "visual",
  detect: "dog",
  sources: "all",
  severity: "warning",
  actions,
  cooldownSec: 0,
  confirmInCloud: false,
  enabled: true,
});
const LOCAL: Source = { id: "cam", name: "Hub cam", room: "Den", kind: "local", modalities: ["video"] };
const KITCHEN: Source = { id: "p1", name: "Kitchen phone", room: "Kitchen", kind: "webrtc", modalities: ["video"] };
const ev = (actions: Action[], source: Source = LOCAL, eventId = "e1"): ConfirmedEvent => ({
  eventId,
  rule: rule(actions),
  source,
  at: 0,
});
const resolve = async (id: string): Promise<SoundRef> => ({ id, url: `/sounds/${id}.mp3` });

let fp: ReturnType<typeof fakePlayer>;
let mute: ReturnType<typeof vi.fn<(ids: string[], until: number) => void>>;
let phones: FakePhone[];

function make(over: Partial<RunnerDeps> = {}) {
  return createActionRunner({
    player: fp.player,
    resolve,
    phones: () => phones,
    hubSourceIds: () => HUB_IDS,
    mute,
    toPhoneUrl: (u) => `PHONE:${u}`,
    now: () => Date.now(),
    ...over,
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(100_000);
  fp = fakePlayer();
  mute = vi.fn<(ids: string[], until: number) => void>();
  phones = [];
});
afterEach(() => {
  vi.useRealTimers();
});

describe("action runner", () => {
  it("detecting on a webrtc source sends play-sound with the phone URL to that phone only", async () => {
    const p1 = phone("p1", "Kitchen phone", played(800));
    const p2 = phone("p2", "Hall phone", played(800));
    phones = [p1, p2];
    const r = make();
    await r.handle(ev([{ type: "sound", sound: "bark", on: "detecting" }], KITCHEN));
    expect(p1.send).toHaveBeenCalledWith({ type: "play-sound", sound: "bark", url: "PHONE:/sounds/bark.mp3" });
    expect(p2.send).not.toHaveBeenCalled();
    expect(fp.play).not.toHaveBeenCalled();
    expect(r.log()[0]).toMatchObject({
      eventId: "e1",
      ruleName: "Dog on couch",
      sound: "bark",
      device: "Kitchen phone",
      result: "played",
    });
  });

  it("detecting on a local source plays on the hub", async () => {
    phones = [phone("p1", "Kitchen phone", played(800))];
    const r = make();
    await r.handle(ev([{ type: "sound", sound: "bark", on: "detecting" }]));
    expect(fp.play).toHaveBeenCalledWith({ id: "bark", url: "/sounds/bark.mp3" }, {});
    expect(phones[0].send).not.toHaveBeenCalled();
    expect(r.log()[0]).toMatchObject({ device: "Hub", result: "played" });
  });

  it("hub plays on the hub; all plays on the hub and every phone", async () => {
    const p1 = phone("p1", "Kitchen phone", played(800));
    const p2 = phone("p2", "Hall phone", played(800));
    phones = [p1, p2];
    const r = make();
    await r.handle(ev([{ type: "sound", sound: "clap", on: "hub" }], KITCHEN));
    expect(fp.play).toHaveBeenCalledTimes(1);
    expect(p1.send).not.toHaveBeenCalled();
    fp.stop("clap");
    await r.handle(ev([{ type: "sound", sound: "clap", on: "all" }], KITCHEN, "e2"));
    expect(fp.play).toHaveBeenCalledTimes(2);
    expect(p1.send).toHaveBeenCalledTimes(1);
    expect(p2.send).toHaveBeenCalledTimes(1);
    expect(
      r
        .log()
        .filter((l) => l.eventId === "e2")
        .map((l) => l.device)
        .sort(),
    ).toEqual(["Hall phone", "Hub", "Kitchen phone"]);
  });

  it('a phone whose send rejects "channel closed" logs offline; one that times out after 5 s logs error "timed out"; the hub still plays', async () => {
    const closed = phone("p1", "Kitchen phone", async () => {
      throw new Error("channel closed");
    });
    const hung = phone("p2", "Hall phone", () => new Promise<Reply>(() => {}));
    phones = [closed, hung];
    const r = make();
    const done = r.handle(ev([{ type: "sound", sound: "bark", on: "all" }]));
    await vi.advanceTimersByTimeAsync(4_999);
    expect(r.log().find((l) => l.device === "Hall phone")).toBeUndefined();
    await vi.advanceTimersByTimeAsync(1);
    await done;
    const log = r.log();
    expect(log.find((l) => l.device === "Kitchen phone")).toMatchObject({ result: "offline" });
    expect(log.find((l) => l.device === "Hall phone")).toMatchObject({ result: "error", reason: "timed out" });
    expect(log.find((l) => l.device === "Hub")).toMatchObject({ result: "played" });
    // the failed phones' 10 s mutes are cleared
    expect(mute).toHaveBeenCalledWith(["p1"], 100_000);
    expect(mute).toHaveBeenCalledWith(["p2"], 105_000);
  });

  it("a send that rejects with the channel's own timeout logs error timed out", async () => {
    phones = [
      phone("p1", "Kitchen phone", async () => {
        throw new Error("command timed out");
      }),
    ];
    const r = make();
    await r.handle(ev([{ type: "sound", sound: "bark", on: "detecting" }], KITCHEN));
    expect(r.log()[0]).toMatchObject({ result: "error", reason: "timed out" });
  });

  it("a detecting phone missing from phones() logs offline", async () => {
    const r = make();
    await r.handle(ev([{ type: "sound", sound: "bark", on: "detecting" }], KITCHEN));
    expect(r.log()[0]).toMatchObject({ device: "Kitchen phone", result: "offline" });
    expect(fp.play).not.toHaveBeenCalled();
  });

  it("a phone played reply mutes that phone until now + durationMs + 2000", async () => {
    phones = [phone("p1", "Kitchen phone", played(800))];
    const r = make();
    await r.handle(ev([{ type: "sound", sound: "bark", on: "detecting" }], KITCHEN));
    expect(mute).toHaveBeenNthCalledWith(1, ["p1"], 100_000 + 10_000);
    expect(mute).toHaveBeenLastCalledWith(["p1"], 100_000 + 800 + MUTE_TAIL_MS);
  });

  it("a phone's skipped/blocked reply logs it and clears the mute", async () => {
    phones = [phone("p1", "Kitchen phone", async () => ({ id: "r", type: "blocked" }))];
    const r = make();
    await r.handle(ev([{ type: "sound", sound: "bark", on: "detecting" }], KITCHEN));
    expect(r.log()[0]).toMatchObject({ result: "blocked" });
    expect(mute).toHaveBeenLastCalledWith(["p1"], 100_000);
  });

  it("phone skipped while a prior play is active keeps the mute", async () => {
    const p1 = phone("p1", "Kitchen phone", played(8_000));
    phones = [p1];
    const r = make();
    await r.handle(ev([{ type: "sound", sound: "bark", on: "detecting" }], KITCHEN));
    expect(mute).toHaveBeenLastCalledWith(["p1"], 100_000 + 8_000 + MUTE_TAIL_MS);
    await vi.advanceTimersByTimeAsync(1_000);
    p1.send.mockImplementation(async () => ({ id: "r", type: "skipped" }));
    await r.handle(ev([{ type: "sound", sound: "bark", on: "detecting" }], KITCHEN, "e2"));
    expect(r.log()[0]).toMatchObject({ eventId: "e2", result: "skipped" });
    expect(mute).toHaveBeenLastCalledWith(["p1"], 100_000 + 8_000 + MUTE_TAIL_MS);
    for (const [, until] of mute.mock.calls.slice(1)) expect(until).toBeGreaterThanOrEqual(110_000);
  });

  it("a phone's pending mute and a shorter played reply never shrink a longer active mute", async () => {
    const p1 = phone("p1", "Kitchen phone", played(30_000));
    phones = [p1];
    const r = make();
    await r.handle(ev([{ type: "sound", sound: "long", on: "detecting" }], KITCHEN));
    const longEnd = 100_000 + 30_000 + MUTE_TAIL_MS;
    expect(mute).toHaveBeenLastCalledWith(["p1"], longEnd);
    mute.mockClear();
    p1.send.mockImplementation(played(500));
    await r.handle(ev([{ type: "sound", sound: "bark", on: "detecting" }], KITCHEN, "e2"));
    // pending 10 s mute (110 000) and the short reply (102 500) are both floored to the long sound's end
    expect(mute.mock.calls).toEqual([
      [["p1"], longEnd],
      [["p1"], longEnd],
    ]);
  });

  it("hub playback mutes hub sources until now + durationMs + 2000", async () => {
    fp.results.set("bark", { result: "played", durationMs: 1500 });
    const r = make();
    await r.handle(ev([{ type: "sound", sound: "bark", on: "hub" }]));
    expect(mute).toHaveBeenNthCalledWith(1, HUB_IDS, 100_000 + 10_000);
    expect(mute).toHaveBeenLastCalledWith(HUB_IDS, 100_000 + 1500 + MUTE_TAIL_MS);
  });

  it("a hub sound during the siren does not shorten the siren's mute", async () => {
    const r = make();
    await r.handle(ev([{ type: "siren" }]));
    await r.handle(ev([{ type: "sound", sound: "bark", on: "hub" }], LOCAL, "e2"));
    expect(mute).toHaveBeenLastCalledWith(HUB_IDS, 100_000 + SIREN_MAX_MS + MUTE_TAIL_MS);
  });

  it("siren loops on the hub, a second siren event extends until without a second play call", async () => {
    const r = make();
    const seen = vi.fn();
    r.subscribe(seen);
    await r.handle(ev([{ type: "siren" }]));
    expect(fp.play).toHaveBeenCalledTimes(1);
    expect(fp.play).toHaveBeenCalledWith({ id: "siren", url: "/sounds/siren.mp3" }, { loop: true });
    expect(r.siren()).toEqual({ eventIds: ["e1"], until: 100_000 + SIREN_MAX_MS });
    expect(mute).toHaveBeenLastCalledWith(HUB_IDS, 100_000 + SIREN_MAX_MS + MUTE_TAIL_MS);
    expect(seen).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(60_000);
    await r.handle(ev([{ type: "siren" }], LOCAL, "e2"));
    expect(fp.play).toHaveBeenCalledTimes(1);
    expect(r.siren()).toEqual({ eventIds: ["e1", "e2"], until: 160_000 + SIREN_MAX_MS });
    expect(mute).toHaveBeenLastCalledWith(HUB_IDS, 160_000 + SIREN_MAX_MS + MUTE_TAIL_MS);
    // the original deadline no longer ends it
    await vi.advanceTimersByTimeAsync(SIREN_MAX_MS - 60_000);
    expect(r.siren()).not.toBeNull();
  });

  it("ack of a sirened event stops the siren and shortens the mute to now + 2000", async () => {
    const r = make();
    await r.handle(ev([{ type: "siren" }]));
    r.ack("other");
    expect(r.siren()).not.toBeNull();
    await vi.advanceTimersByTimeAsync(5_000);
    r.ack("e1");
    expect(fp.stop).toHaveBeenCalledWith("siren");
    expect(r.siren()).toBeNull();
    expect(mute).toHaveBeenLastCalledWith(HUB_IDS, 105_000 + MUTE_TAIL_MS);
  });

  it("acking one of two sirened events keeps the siren for the other", async () => {
    const r = make();
    await r.handle(ev([{ type: "siren" }]));
    await r.handle(ev([{ type: "siren" }], LOCAL, "e2"));
    r.ack("e1");
    expect(fp.stop).not.toHaveBeenCalled();
    expect(r.siren()?.eventIds).toEqual(["e2"]);
    r.ack("e2");
    expect(fp.stop).toHaveBeenCalledWith("siren");
    expect(r.siren()).toBeNull();
  });

  it("stopSiren stops it; it ends by itself at SIREN_MAX_MS", async () => {
    const r = make();
    await r.handle(ev([{ type: "siren" }]));
    r.stopSiren();
    expect(fp.stop).toHaveBeenCalledWith("siren");
    expect(r.siren()).toBeNull();

    fp.stop.mockClear();
    await r.handle(ev([{ type: "siren" }], LOCAL, "e2"));
    expect(fp.play).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(SIREN_MAX_MS - 1);
    expect(r.siren()).not.toBeNull();
    await vi.advanceTimersByTimeAsync(1);
    expect(r.siren()).toBeNull();
    expect(fp.stop).toHaveBeenCalledWith("siren");
  });

  it("a blocked siren plays once the player turns on", async () => {
    fp.results.set("siren", { result: "blocked" });
    const r = make();
    await r.handle(ev([{ type: "siren" }]));
    expect(r.siren()).not.toBeNull();
    expect(r.log()[0]).toMatchObject({ device: "Hub", sound: "siren", result: "blocked" });
    fp.results.delete("siren");
    fp.emit("on");
    await vi.advanceTimersByTimeAsync(0);
    expect(fp.play).toHaveBeenCalledTimes(2);
    expect(fp.play).toHaveBeenLastCalledWith({ id: "siren", url: "/sounds/siren.mp3" }, { loop: true });
    expect(r.log()[0]).toMatchObject({ sound: "siren", result: "played" });
  });

  it("a skipped play logs skipped", async () => {
    fp.results.set("bark", { result: "skipped" });
    const r = make();
    await r.handle(ev([{ type: "sound", sound: "bark", on: "hub" }]));
    expect(r.log()[0]).toMatchObject({ device: "Hub", result: "skipped" });
    // the 10 s pre-mute is cleared
    expect(mute).toHaveBeenLastCalledWith(HUB_IDS, 100_000);
  });

  it("a rejected play logs error with the message, and handle does not throw", async () => {
    fp.results.set("bark", new Error("decode failed"));
    phones = [phone("p1", "Kitchen phone", async () => ({ id: "r", type: "error", reason: "url not allowed" }))];
    const r = make();
    await expect(r.handle(ev([{ type: "sound", sound: "bark", on: "all" }]))).resolves.toBeUndefined();
    expect(r.log().find((l) => l.device === "Hub")).toMatchObject({ result: "error", reason: "decode failed" });
    expect(r.log().find((l) => l.device === "Kitchen phone")).toMatchObject({
      result: "error",
      reason: "url not allowed",
    });
  });

  it("push and escalate actions do nothing", async () => {
    phones = [phone("p1", "Kitchen phone", played(800))];
    const r = make();
    await r.handle(ev([{ type: "push" }, { type: "escalate" }]));
    expect(fp.play).not.toHaveBeenCalled();
    expect(phones[0].send).not.toHaveBeenCalled();
    expect(mute).not.toHaveBeenCalled();
    expect(r.log()).toEqual([]);
  });

  it("the log keeps the newest 100 entries", async () => {
    fp.results.set("bark", { result: "skipped" });
    const r = make();
    for (let i = 0; i < 105; i++) await r.handle(ev([{ type: "sound", sound: "bark", on: "hub" }], LOCAL, `e${i}`));
    const log = r.log();
    expect(log).toHaveLength(100);
    expect(log[0].eventId).toBe("e104");
    expect(log[99].eventId).toBe("e5");
  });

  it("dispose clears the siren timer and stops listening to the player", async () => {
    fp.results.set("siren", { result: "blocked" });
    const r = make();
    await r.handle(ev([{ type: "siren" }]));
    r.dispose();
    fp.emit("on");
    await vi.advanceTimersByTimeAsync(SIREN_MAX_MS);
    expect(fp.play).toHaveBeenCalledTimes(1);
  });
});

describe("speech (P35)", () => {
  const clip = (text: string) => ({ key: `k-${text}`, bytes: new Uint8Array([1, 2]) });
  const speechOk = () => ({ get: vi.fn(async (text: string) => clip(text)) });
  const critical = (actions: Action[], alertText?: string): ConfirmedEvent => ({
    ...ev(actions),
    rule: { ...rule(actions), severity: "critical", name: "Unattended fire" },
    ...(alertText !== undefined ? { alertText } : {}),
  });

  it("speak on hub plays the phrase bytes and mutes hub sources", async () => {
    const speech = speechOk();
    const r = make({ speech });
    await r.handle(ev([{ type: "speak", text: "Off the counter!", on: "hub" }]));
    expect(speech.get).toHaveBeenCalledWith("Off the counter!");
    expect(fp.playBytes).toHaveBeenCalledWith("speak:k-Off the counter!", expect.any(Uint8Array));
    expect(mute).toHaveBeenLastCalledWith(HUB_IDS, 100_000 + 1000 + MUTE_TAIL_MS);
    expect(r.log()[0]).toMatchObject({ sound: "“Off the counter!”", device: "Hub", result: "played" });
  });

  it("speak without a speech service logs an error", async () => {
    const r = make();
    await r.handle(ev([{ type: "speak", text: "Hi", on: "hub" }]));
    expect(r.log()[0]).toMatchObject({ result: "error", reason: "speech unavailable" });
  });

  it("a critical event speaks its alert text before the siren", async () => {
    const speech = speechOk();
    const order: string[] = [];
    fp.playBytes.mockImplementation(async (id: string) => (order.push(id), { result: "played", durationMs: 1000 }));
    fp.play.mockImplementation(async (s: SoundRef) => (order.push(s.id), { result: "played", durationMs: 1000 }));
    const r = make({ speech, readCriticalAloud: () => true });
    const p = r.handle(critical([{ type: "siren" }], "Smoke in the Kitchen"));
    await vi.advanceTimersByTimeAsync(0);
    expect(speech.get).toHaveBeenCalledWith("Smoke in the Kitchen");
    expect(order).toEqual(["speak:k-Smoke in the Kitchen"]);
    await vi.advanceTimersByTimeAsync(1000);
    await p;
    expect(order).toEqual(["speak:k-Smoke in the Kitchen", "siren"]);
  });

  it("siren starts after 8 s when read-aloud hangs", async () => {
    const speech = { get: vi.fn(() => new Promise<never>(() => {})) };
    const r = make({ speech, readCriticalAloud: () => true });
    void r.handle(critical([{ type: "siren" }], "Smoke"));
    await vi.advanceTimersByTimeAsync(7_999);
    expect(fp.play).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(fp.play).toHaveBeenCalledWith(expect.objectContaining({ id: "siren" }), { loop: true });
  });

  it("read-aloud failure logs an error and the siren starts at once", async () => {
    const speech = { get: vi.fn(async () => Promise.reject(new Error("speech limit"))) };
    const r = make({ speech, readCriticalAloud: () => true });
    await r.handle(critical([{ type: "siren" }], "Smoke"));
    expect(fp.play).toHaveBeenCalledWith(expect.objectContaining({ id: "siren" }), { loop: true });
    expect(r.log().find((l) => l.sound === "“Smoke”")).toMatchObject({ result: "error", reason: "speech limit" });
  });

  it("does not read aloud when the setting is off or the event is not critical", async () => {
    const speech = speechOk();
    await make({ speech, readCriticalAloud: () => false }).handle(critical([{ type: "push" }], "Smoke"));
    await make({ speech, readCriticalAloud: () => true }).handle(ev([{ type: "push" }]));
    expect(speech.get).not.toHaveBeenCalled();
  });

  it("falls back to rule name and room when the event has no alert text", async () => {
    const speech = speechOk();
    const p = make({ speech, readCriticalAloud: () => true }).handle(critical([]));
    await vi.advanceTimersByTimeAsync(1000);
    await p;
    expect(speech.get).toHaveBeenCalledWith("Unattended fire in the Den.");
  });

  it("an ack during the read-aloud means no siren", async () => {
    const r = make({ speech: speechOk(), readCriticalAloud: () => true });
    const p = r.handle(critical([{ type: "siren" }], "Smoke"));
    await vi.advanceTimersByTimeAsync(0);
    r.ack("e1");
    await vi.advanceTimersByTimeAsync(1000);
    await p;
    expect(fp.play).not.toHaveBeenCalled();
    expect(r.siren()).toBeNull();
  });

  it("dispose during the read-aloud means no siren", async () => {
    const r = make({ speech: speechOk(), readCriticalAloud: () => true });
    const p = r.handle(critical([{ type: "siren" }], "Smoke"));
    await vi.advanceTimersByTimeAsync(0);
    r.dispose();
    await vi.advanceTimersByTimeAsync(1000);
    await p;
    expect(fp.play).not.toHaveBeenCalled();
  });

  it("two critical events with the same text speak once, and both sirens wait for it", async () => {
    const speech = speechOk();
    const order: string[] = [];
    fp.playBytes.mockImplementation(async (id: string) => (order.push(id), { result: "played", durationMs: 2000 }));
    fp.play.mockImplementation(async (s: SoundRef) => (order.push(s.id), { result: "played", durationMs: 1000 }));
    const r = make({ speech, readCriticalAloud: () => true });
    const a = r.handle(critical([{ type: "siren" }], "Smoke"));
    const b = r.handle({ ...critical([{ type: "siren" }], "Smoke"), eventId: "e2" });
    await vi.advanceTimersByTimeAsync(1999);
    expect(order).toEqual(["speak:k-Smoke"]);
    await vi.advanceTimersByTimeAsync(1);
    await Promise.all([a, b]);
    expect(order).toEqual(["speak:k-Smoke", "siren"]);
  });

  it("two critical events with different texts are read one after the other", async () => {
    const order: string[] = [];
    fp.playBytes.mockImplementation(async (id: string) => (order.push(`${id}@${Date.now()}`), { result: "played", durationMs: 2000 }));
    const r = make({ speech: speechOk(), readCriticalAloud: () => true });
    void r.handle(critical([], "Smoke in the Kitchen"));
    void r.handle({ ...critical([], "Smoke in the Hall"), eventId: "e2" });
    await vi.advanceTimersByTimeAsync(4000);
    expect(order).toEqual(["speak:k-Smoke in the Kitchen@100000", "speak:k-Smoke in the Hall@102000"]);
  });

  it("does not read aloud while the siren is already sounding", async () => {
    const speech = speechOk();
    const r = make({ speech, readCriticalAloud: () => true });
    const p = r.handle(critical([{ type: "siren" }], "One"));
    await vi.advanceTimersByTimeAsync(1000);
    await p;
    expect(r.siren()).not.toBeNull();
    speech.get.mockClear();
    await r.handle({ ...critical([{ type: "siren" }], "Two"), eventId: "e2" });
    expect(speech.get).not.toHaveBeenCalled();
  });

  it("a read-aloud that times out is logged and never plays late", async () => {
    let release!: (c: { key: string; bytes: Uint8Array }) => void;
    const speech = { get: vi.fn(() => new Promise<{ key: string; bytes: Uint8Array }>((r) => (release = r))) };
    const r = make({ speech, readCriticalAloud: () => true });
    void r.handle(critical([{ type: "siren" }], "Smoke"));
    await vi.advanceTimersByTimeAsync(8000);
    expect(r.log().find((l) => l.sound === "“Smoke”")).toMatchObject({ result: "error", reason: "timed out" });
    release({ key: "k", bytes: new Uint8Array([1]) });
    await vi.advanceTimersByTimeAsync(0);
    expect(fp.playBytes).not.toHaveBeenCalled();
  });

  describe("on phones", () => {
    const BYTES = 16384 * 2 + 10; // three chunks
    const bigSpeech = () => ({ get: vi.fn(async (text: string) => ({ key: `k-${text}`, bytes: new Uint8Array(BYTES) })) });
    /** A phone that has `known` keys cached and stores what it is sent. */
    function speakingPhone(id: string, name: string, known: string[] = []) {
      const have = new Set(known);
      return phone(id, name, async (cmd) => {
        if (cmd.type === "speak-chunk") {
          if ((cmd.i as number) === (cmd.n as number) - 1) have.add(cmd.key as string);
          return { id: "r", type: "ok" };
        }
        if (cmd.type === "speak") return have.has(cmd.key as string) ? { id: "r", type: "played", durationMs: 900 } : { id: "r", type: "need-audio" };
        return { id: "r", type: "error", reason: "?" };
      });
    }

    it("a phone that has the phrase plays it without chunks", async () => {
      const p1 = speakingPhone("p1", "Kitchen phone", ["k-Off!"]);
      phones = [p1];
      const r = make({ speech: bigSpeech() });
      await r.handle(ev([{ type: "speak", text: "Off!", on: "detecting" }], KITCHEN));
      expect(p1.send).toHaveBeenCalledTimes(1);
      expect(p1.send).toHaveBeenCalledWith({ type: "speak", key: "k-Off!" });
      expect(fp.playBytes).not.toHaveBeenCalled();
      expect(r.log()[0]).toMatchObject({ device: "Kitchen phone", sound: "“Off!”", result: "played" });
      expect(mute).toHaveBeenLastCalledWith(["p1"], 100_000 + 900 + MUTE_TAIL_MS);
    });

    it("a phone missing the phrase gets every chunk, then plays", async () => {
      const p1 = speakingPhone("p1", "Kitchen phone");
      phones = [p1];
      const r = make({ speech: bigSpeech() });
      await r.handle(ev([{ type: "speak", text: "Off!", on: "detecting" }], KITCHEN));
      const types = p1.send.mock.calls.map((c) => (c[0] as { type: string; i?: number }).type + (c[0].i ?? ""));
      expect(types).toEqual(["speak", "speak-chunk0", "speak-chunk1", "speak-chunk2", "speak"]);
      expect(p1.send.mock.calls[1]![0]).toMatchObject({ key: "k-Off!", n: 3, data: expect.any(String) });
      expect(r.log()[0]).toMatchObject({ result: "played" });
    });

    it("a phone closing mid-chunk logs offline", async () => {
      let sent = 0;
      const p1 = phone("p1", "Kitchen phone", async (cmd) => {
        if (cmd.type === "speak") return { id: "r", type: "need-audio" };
        if (sent++ === 1) throw new Error("channel closed");
        return { id: "r", type: "ok" };
      });
      phones = [p1];
      const r = make({ speech: bigSpeech() });
      await r.handle(ev([{ type: "speak", text: "Off!", on: "detecting" }], KITCHEN));
      expect(r.log()[0]).toMatchObject({ device: "Kitchen phone", result: "offline" });
    });

    it("a phone that still lacks the phrase after the transfer is an error", async () => {
      const p1 = phone("p1", "Kitchen phone", async (cmd) =>
        cmd.type === "speak" ? { id: "r", type: "need-audio" } : { id: "r", type: "ok" },
      );
      phones = [p1];
      const r = make({ speech: bigSpeech() });
      await r.handle(ev([{ type: "speak", text: "Off!", on: "detecting" }], KITCHEN));
      expect(r.log()[0]).toMatchObject({ result: "error", reason: "phone lost audio" });
    });

    it("speak on all plays on the hub and on each phone", async () => {
      const p1 = speakingPhone("p1", "Kitchen phone", ["k-Hi"]);
      const p2 = speakingPhone("p2", "Hall phone", ["k-Hi"]);
      phones = [p1, p2];
      const r = make({ speech: bigSpeech() });
      await r.handle(ev([{ type: "speak", text: "Hi", on: "all" }]));
      expect(fp.playBytes).toHaveBeenCalledTimes(1);
      expect(r.log().map((l) => l.device).sort()).toEqual(["Hall phone", "Hub", "Kitchen phone"]);
    });

    it("detecting on an offline phone logs offline", async () => {
      phones = [];
      const r = make({ speech: bigSpeech() });
      await r.handle(ev([{ type: "speak", text: "Hi", on: "detecting" }], KITCHEN));
      expect(r.log()[0]).toMatchObject({ device: "Kitchen phone", result: "offline" });
    });

    it("a clip over 1 MB is not sent", async () => {
      const p1 = speakingPhone("p1", "Kitchen phone");
      phones = [p1];
      const speech = { get: vi.fn(async () => ({ key: "huge", bytes: new Uint8Array(1_048_577) })) };
      const r = make({ speech });
      await r.handle(ev([{ type: "speak", text: "Hi", on: "detecting" }], KITCHEN));
      expect(r.log()[0]).toMatchObject({ result: "error", reason: "clip too large" });
      expect(p1.send.mock.calls.filter((c) => c[0].type === "speak-chunk")).toHaveLength(0);
    });
  });
});
