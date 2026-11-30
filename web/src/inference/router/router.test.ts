import { describe, expect, it, vi } from "vitest";
import { BUILTINS } from "../../rules/builtins";
import type { CloudVerdict, EventInput, PresenceDoc, Rule } from "../../rules/model";
import type { LiveSource } from "../../sources/types";
import type { AudioTriggerEvent, FrameCandidate, Pipeline } from "../../triggers";
import type { CloudResult, CloudVerifier, VisualInput } from "../cloud";
import { DEFAULT_CAP_LIMITS, setCapLimits, setGuestCaps, type KV } from "./cap";
import { DEVICE_TIMEOUT_MS, type FrameRunner, type NanoAvailability } from "./deviceModel";
import type { ClipRecorder } from "./clipRecorder";
import { createRouter, VISION_CONCURRENCY, SCENE_FRESH_MS, SCENE_TIMEOUT_MS, SCENE_WAIT_MS, type RouterRepos } from "./router";
import { SCENE_PROMPT } from "./scenePrompt";

const WINDOW_MS = 120_000;

// ---- fakes -------------------------------------------------------------

function memKV(): KV {
  const m = new Map<string, string>();
  return { get: (k) => m.get(k) ?? null, set: (k, v) => void m.set(k, v), remove: (k) => void m.delete(k) };
}

type Handlers = { [K in "frame-candidate" | "audio-event"]?: ((e: never) => void)[] };

function fakePipeline() {
  const handlers: Handlers = {};
  const boost = vi.fn();
  const force = vi.fn(async () => {});
  const p = {
    on(type: "frame-candidate" | "audio-event", cb: (e: never) => void) {
      (handlers[type] ??= []).push(cb);
      return () => {
        handlers[type] = handlers[type]!.filter((x) => x !== cb);
      };
    },
    boost,
    forceHeartbeat: force,
  } as unknown as Pipeline;
  const emit = (type: "frame-candidate" | "audio-event", e: unknown) =>
    handlers[type]?.forEach((cb) => cb(e as never));
  return { p, boost, force, emit };
}

function fakeSource(id: string, room = "Kitchen", modalities: ("video" | "audio")[] = ["video"]): LiveSource {
  return {
    id,
    name: `${id} cam`,
    room,
    kind: "file",
    modalities,
    status: () => "live",
    start: async () => ({}) as MediaStream,
    stop: () => {},
    onStatus: () => () => {},
  };
}

const jpeg = (tag: string) => new Blob([tag], { type: "image/jpeg" });

function candidate(sourceId: string, at: number, reason: "motion" | "heartbeat" = "heartbeat", room = "Kitchen"): FrameCandidate {
  return {
    sourceId,
    sourceName: `${sourceId} cam`,
    room,
    reason,
    at,
    jpeg: jpeg(`${sourceId}@${at}`),
    changedFraction: null,
    recentFrames: () => [jpeg("f1"), jpeg("f2"), jpeg("f3")],
  };
}

/** Reply with the fire question (q1; person-fallen is q2 and stove-left-on q3). */
const reply = (fire: boolean, personPresent: boolean) =>
  JSON.stringify({
    peopleVisible: personPresent ? 1 : 0,
    answers: [
      { q: 1, match: fire, confidence: fire ? 0.96 : 0.02, note: fire ? "flames on the stove" : "" },
      { q: 2, match: false, confidence: 0.01, note: "" },
      { q: 3, match: false, confidence: 0.01, note: "" },
    ],
  });

const cloudOk = (ruleId: string, match: boolean): CloudResult => ({
  ruleId,
  ok: true,
  match,
  confidence: match ? 0.99 : 0.02,
  alertText: match ? "Smoke near the stove in the Kitchen and no one is in the room." : "",
  note: "cloud note",
  latencyMs: 1800,
  model: "gemini-3.5-flash-lite",
  promptVersion: 2,
  usage: { inputTokens: 1000, outputTokens: 30 },
});

const cloudFail = (ruleId: string): CloudResult => ({
  ruleId,
  ok: false,
  reason: "timeout",
  message: "slow",
  latencyMs: 15000,
  model: "m",
  promptVersion: 2,
  usage: null,
});

function setup(
  opts: {
    avail?: NanoAvailability;
    rules?: Rule[];
    kv?: KV;
    visual?: (i: VisualInput) => Promise<CloudResult>;
    uploadSnapshot?: (id: string, actions: Rule["actions"], blob: Blob) => Promise<string | null>;
    clips?: ClipRecorder;
    uploadClip?: (id: string, actions: Rule["actions"], blob: Blob) => Promise<string | null>;
    noScene?: boolean;
    grab?: (source: LiveSource) => Promise<Blob>;
  } = {},
) {
  let now = 200_000;
  const timers: { fn: () => void; at: number; id: number }[] = [];
  let tid = 0;
  const events: (EventInput & { id: string })[] = [];
  const verdicts: { id: string; cloud: CloudVerdict; status: string; alertText?: string }[] = [];
  const failOpen: { id: string; alertText: string; stop?: string }[] = [];
  const presenceSaves: PresenceDoc[][] = [];
  const repos: RouterRepos = {
    createEvent: vi.fn(async (input: EventInput) => {
      const id = `e${events.length + 1}`;
      events.push({ ...input, id });
      return id;
    }),
    recordCloudVerdict: vi.fn(async (id, cloud, status, alertText) => void verdicts.push({ id, cloud, status, alertText })),
    failOpenEvent: vi.fn(async (id, alertText, stop) => void failOpen.push({ id, alertText, ...(stop ? { stop } : {}) })),
    savePresence: vi.fn(async (docs) => void presenceSaves.push(docs)),
    loadPresence: vi.fn(async () => []),
  };
  let deviceReply = reply(false, false);
  const device = vi.fn<FrameRunner>(async () => ({ text: deviceReply, tokens: null }));
  const cloudVision = vi.fn<FrameRunner>(async () => ({ text: deviceReply, tokens: 500 }));
  let sceneReply = JSON.stringify({ scene: "A mug on the counter" });
  const scene = vi.fn<FrameRunner>(async () => ({ text: sceneReply, tokens: null }));
  const verifier = {
    verifyVisual: vi.fn(opts.visual ?? (async (i: VisualInput) => cloudOk(i.rule.id, true))),
    classifyAudio: vi.fn(async (i: { rules: Rule[] }) => i.rules.map((r) => cloudOk(r.id, r.id === "baby-crying"))),
  } as unknown as CloudVerifier & { verifyVisual: ReturnType<typeof vi.fn>; classifyAudio: ReturnType<typeof vi.fn> };
  let avail: NanoAvailability = opts.avail ?? "available";
  const uploadSnapshot = vi.fn(opts.uploadSnapshot ?? (async (id: string) => `households/h/events/${id}/snapshot.jpg`));
  const uploadClip = vi.fn(opts.uploadClip ?? (async (id: string) => `households/h/events/${id}/clip.webm`));
  const router = createRouter({
    repos,
    uploadSnapshot,
    ...(opts.clips ? { clips: opts.clips, uploadClip } : {}),
    verifier,
    device,
    cloudVision,
    ...(opts.noScene ? {} : { scene }),
    ...(opts.grab ? { grab: opts.grab } : {}),
    availability: async () => avail,
    kv: opts.kv ?? memKV(),
    now: () => now,
    setTimer: ((fn: () => void, ms: number) => {
      timers.push({ fn, at: now + ms, id: ++tid });
      return tid;
    }) as unknown as typeof setTimeout,
    clearTimer: ((id: number) => {
      const i = timers.findIndex((t) => t.id === id);
      if (i >= 0) timers.splice(i, 1);
    }) as unknown as typeof clearTimeout,
    blobToBase64: async () => "AAAA",
  });
  router.setRules(opts.rules ?? [...BUILTINS]);
  const flush = async () => {
    for (let i = 0; i < 20; i++) await new Promise((r) => setTimeout(r, 0));
  };
  const advance = async (to: number) => {
    now = to;
    for (const t of timers.filter((t) => t.at <= to).sort((a, b) => a.at - b.at)) {
      timers.splice(timers.indexOf(t), 1);
      t.fn();
    }
    await flush();
  };
  const src = fakeSource("cam1");
  const pipe = fakePipeline();
  return {
    router,
    repos,
    uploadSnapshot,
    uploadClip,
    device,
    cloudVision,
    scene,
    setSceneReply: (r: string) => (sceneReply = r),
    verifier,
    events,
    verdicts,
    failOpen,
    presenceSaves,
    flush,
    advance,
    src,
    pipe,
    getNow: () => now,
    setNow: (v: number) => (now = v),
    setReply: (r: string) => (deviceReply = r),
    setAvail: (a: NanoAvailability) => (avail = a),
    attach: () => router.attach({ source: src, pipeline: pipe.p }),
  };
}

// ---- tests ---------------------------------------------------------------

describe("createRouter: on-device path", () => {
  it("unattended fire: device match → pending event → cloud confirmed", async () => {
    const t = setup();
    await t.router.start();
    t.attach();
    t.setReply(reply(true, false));
    t.setNow(t.getNow() + WINDOW_MS); // past the start-up floor: nobody seen since the hub started
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();

    expect(t.events).toHaveLength(1);
    expect(t.events[0]).toMatchObject({
      ruleId: "unattended-fire",
      severity: "critical",
      status: "pending",
      unattended: true,
      cloud: null,
      sourceId: "cam1",
      room: "Kitchen",
    });
    expect(t.events[0].device).toMatchObject({ match: true, personPresent: false });
    expect(t.verifier.verifyVisual).toHaveBeenCalledTimes(1);
    const vin = t.verifier.verifyVisual.mock.calls[0][0] as VisualInput;
    // P46: the fire question is confirmed on the newest frame only (cloudFramesFor).
    expect(vin.frames).toHaveLength(1);
    expect(vin.unattended).toBe(true);
    expect(t.verdicts).toEqual([
      expect.objectContaining({ id: "e1", status: "confirmed", alertText: expect.stringContaining("Kitchen") }),
    ]);
    const s = t.router.stats.snapshot();
    expect(s.device.checks).toBe(1);
    expect(s.cloud.confirmed).toBe(1);
    expect(s.framesUploaded.confirm).toBe(1); // counts what left the home, not the ring
    expect(s.cloud.tokens).toBe(1030);
    expect(s.log.every((d) => d.sourceId === "cam1")).toBe(true);
  });

  it("confirms with the frames captured when the candidate arrived, not after the device check", async () => {
    const t = setup();
    await t.router.start();
    t.attach();
    t.setReply(reply(true, false));
    t.setNow(t.getNow() + WINDOW_MS);
    let ring = [jpeg("r1"), jpeg("r2"), jpeg("r3"), jpeg("r4")];
    const c = { ...candidate("cam1", t.getNow()), recentFrames: () => ring };
    t.device.mockImplementationOnce(async () => {
      ring = [jpeg("late")]; // the 6 s ring has moved on while Nano was busy
      return { text: reply(true, false), tokens: null };
    });
    t.pipe.emit("frame-candidate", c);
    await t.flush();
    const vin = t.verifier.verifyVisual.mock.calls[0][0] as VisualInput;
    expect(vin.frames).toHaveLength(1);
    expect(vin.frames[0].data).toBe(btoa("r4")); // the newest frame of the ring as captured
  });

  it("person present in the frame → fire-attended event", async () => {
    const t = setup();
    await t.router.start();
    t.attach();
    t.setReply(reply(true, true));
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    expect(t.events.map((e) => e.ruleId)).toEqual(["fire-attended"]);
    expect(t.events[0].unattended).toBe(false);
  });

  it("cloud says no → dismissed", async () => {
    const t = setup({ visual: async (i) => cloudOk(i.rule.id, false) });
    await t.router.start();
    t.attach();
    t.setReply(reply(true, false));
    t.setNow(t.getNow() + WINDOW_MS); // past the start-up floor: nobody seen since the hub started
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    expect(t.verdicts).toEqual([expect.objectContaining({ status: "dismissed" })]);
    expect(t.router.stats.snapshot().cloud.dismissed).toBe(1);
  });

  it("cloud undecided → failOpenEvent with the local text", async () => {
    const t = setup({ visual: async (i) => cloudFail(i.rule.id) });
    await t.router.start();
    t.attach();
    t.setReply(reply(true, false));
    t.setNow(t.getNow() + WINDOW_MS); // past the start-up floor: nobody seen since the hub started
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    expect(t.verdicts).toEqual([]);
    expect(t.failOpen).toEqual([
      { id: "e1", alertText: "Possible fire or smoke in the Kitchen, and no one has been seen there for 2 minutes." },
    ]);
    expect(t.router.stats.snapshot().log.find((d) => d.kind === "confirm")).toMatchObject({
      outcome: "undecided",
      reason: "timeout",
    });
  });

  it("daily call cap reached → fail open without a cloud call", async () => {
    const kv = memKV();
    kv.set("hearthguard.cloudCaps", JSON.stringify({ day: new Date(200_000).toLocaleDateString("sv"), frames: 0, calls: 500 }));
    const t = setup({ kv });
    await t.router.start();
    t.attach();
    t.setReply(reply(true, false));
    t.setNow(t.getNow() + WINDOW_MS); // past the start-up floor: nobody seen since the hub started
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    expect(t.verifier.verifyVisual).not.toHaveBeenCalled();
    expect(t.failOpen).toHaveLength(1);
    expect(t.failOpen[0]).toMatchObject({ stop: "limit" }); // P62
    expect(t.router.stats.snapshot().log.find((d) => d.kind === "confirm")).toMatchObject({ reason: "daily cloud cap" });
  });

  it("a refused capped write is retried without the stop and still alerts once (P68)", async () => {
    const kv = memKV();
    kv.set("hearthguard.cloudCaps", JSON.stringify({ day: new Date(200_000).toLocaleDateString("sv"), frames: 0, calls: 500 }));
    const t = setup({ kv });
    const failOpen = t.repos.failOpenEvent as ReturnType<typeof vi.fn>;
    failOpen.mockRejectedValueOnce(new Error("permission-denied")); // e.g. rules older than P62
    const cb = vi.fn();
    t.router.onConfirmed(cb);
    await t.router.start();
    t.attach();
    t.setReply(reply(true, false));
    t.setNow(t.getNow() + WINDOW_MS);
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    expect(t.verifier.verifyVisual).not.toHaveBeenCalled();
    expect(failOpen).toHaveBeenCalledTimes(2);
    expect(failOpen.mock.calls[0]![2]).toBe("limit");
    expect(failOpen.mock.calls[1]![2]).toBeUndefined();
    expect(failOpen.mock.calls[1]![1]).toBe(failOpen.mock.calls[0]![1]);
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it("cloud paused by the owner → fail open, logged as paused (P58)", async () => {
    setCapLimits({ ...DEFAULT_CAP_LIMITS, enabled: false });
    try {
      const t = setup();
      await t.router.start();
      t.attach();
      t.setReply(reply(true, false));
      t.setNow(t.getNow() + WINDOW_MS);
      t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
      await t.flush();
      expect(t.verifier.verifyVisual).not.toHaveBeenCalled();
      expect(t.failOpen).toHaveLength(1);
      expect(t.failOpen[0]).toMatchObject({ stop: "paused" }); // P62
      expect(t.router.stats.snapshot().log.find((d) => d.kind === "confirm")).toMatchObject({ outcome: "undecided", reason: "cloud paused" });
    } finally {
      setCapLimits(DEFAULT_CAP_LIMITS);
    }
  });

  it("a motion candidate overtakes a queued heartbeat while the worker is busy", async () => {
    const t = setup();
    await t.router.start();
    let release!: () => void;
    const order: string[] = [];
    t.device.mockImplementation(async ({ jpeg }) => {
      order.push(await jpeg.text());
      if (order.length === 1) await new Promise<void>((r) => (release = r));
      return { text: reply(false, false), tokens: null };
    });
    const pipes = ["a", "b", "c"].map((id) => {
      const pipe = fakePipeline();
      t.router.attach({ source: fakeSource(id), pipeline: pipe.p });
      return pipe;
    });
    pipes[0].emit("frame-candidate", candidate("a", t.getNow()));
    await t.flush();
    pipes[1].emit("frame-candidate", candidate("b", t.getNow(), "heartbeat"));
    pipes[2].emit("frame-candidate", candidate("c", t.getNow(), "motion"));
    expect(t.router.stats.snapshot().queueDepth).toBe(2);
    release();
    await t.flush();
    expect(order.map((o) => o.split("@")[0])).toEqual(["a", "c", "b"]);
  });

  it("a failed check is counted and the worker continues", async () => {
    const t = setup();
    await t.router.start();
    t.attach();
    t.setReply("not json");
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    t.setReply(reply(false, false));
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow() + 1));
    await t.flush();
    const s = t.router.stats.snapshot();
    expect(s.device.checks).toBe(2);
    expect(s.device.failures).toBe(1);
  });

  it("passes the camera's question count to the device runner (P101)", async () => {
    const t = setup();
    await t.router.start();
    t.attach();
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    // Default rules: both fire rules share one question, plus person fallen.
    expect(t.device).toHaveBeenCalledWith(expect.objectContaining({ questions: 2 }));
  });

  it("a reply that skips the fire question counts as a failed check, never as no fire", async () => {
    const t = setup();
    await t.router.start();
    t.attach();
    t.setReply(JSON.stringify({ answers: [{ q: 2, match: false, confidence: 0.01, note: "" }], peopleVisible: 0 }));
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    const s = t.router.stats.snapshot();
    expect(s.device.failures).toBe(1);
    expect(s.log[0]).toMatchObject({ outcome: "failed", reason: "unanswered: q1" });
  });

  it("a confirmation that throws fails open instead of leaving the event pending", async () => {
    const t = setup();
    (t.repos.recordCloudVerdict as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("unavailable"));
    await t.router.start();
    t.attach();
    t.setReply(reply(true, false));
    t.setNow(t.getNow() + WINDOW_MS);
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    expect(t.failOpen).toEqual([{ id: "e1", alertText: expect.stringContaining("Kitchen") }]);
  });

  it("a device timeout frees the worker", async () => {
    const t = setup();
    await t.router.start();
    t.attach();
    t.device.mockImplementationOnce(() => new Promise(() => {}));
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    await t.advance(t.getNow() + DEVICE_TIMEOUT_MS);
    expect(t.router.stats.snapshot().log[0]).toMatchObject({ outcome: "failed", reason: expect.stringContaining("timed out") });
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    expect(t.device).toHaveBeenCalledTimes(2);
  });

  it("an event write failure is logged and the router keeps going", async () => {
    const t = setup();
    (t.repos.createEvent as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("permission-denied"));
    await t.router.start();
    t.attach();
    t.setReply(reply(true, false));
    t.setNow(t.getNow() + WINDOW_MS); // past the start-up floor: nobody seen since the hub started
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    expect(t.router.stats.snapshot().log.some((d) => d.outcome === "error" && d.reason === "permission-denied")).toBe(true);
    expect(t.verifier.verifyVisual).not.toHaveBeenCalled();
  });

  it("a match calls pipeline.boost and saves presence", async () => {
    const t = setup();
    await t.router.start();
    t.attach();
    t.setReply(reply(true, true));
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    expect(t.pipe.boost).toHaveBeenCalledTimes(1);
    expect(t.presenceSaves.flat()).toContainEqual({ room: "Kitchen", lastPersonSeenAt: t.getNow(), lastSourceId: "cam1" });
    expect(t.router.lastFrame("cam1")).toMatchObject({ personPresent: true });
  });

  it("a camera with no questions of its own still asks presence when an enabled unattended rule covers its room (stove on cam1 only, frame on cam2)", async () => {
    const t = setup({ rules: BUILTINS.map((b) => ({ ...b, enabled: b.id === "stove-left-on", ...(b.id === "stove-left-on" ? { sources: ["cam1"] } : {}) })) });
    await t.router.start();
    t.attach(); // cam1, Kitchen
    const pipe2 = fakePipeline();
    t.router.attach({ source: fakeSource("cam2", "Kitchen"), pipeline: pipe2.p });
    pipe2.emit("frame-candidate", candidate("cam2", t.getNow()));
    await t.flush();
    expect(t.device).toHaveBeenCalledTimes(1);
  });

  it("with the stove disabled and no other visual rule, a cam2 frame makes no device call", async () => {
    const t = setup({ rules: BUILTINS.map((b) => ({ ...b, enabled: b.modality === "audio" })) });
    await t.router.start();
    t.attach();
    const pipe2 = fakePipeline();
    t.router.attach({ source: fakeSource("cam2", "Kitchen"), pipeline: pipe2.p });
    pipe2.emit("frame-candidate", candidate("cam2", t.getNow()));
    await t.flush();
    expect(t.device).not.toHaveBeenCalled();
  });

  it("does nothing with frames when no visual rule is active", async () => {
    const t = setup({ rules: BUILTINS.map((b) => ({ ...b, enabled: b.modality === "audio" })) });
    await t.router.start();
    t.attach();
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    expect(t.device).not.toHaveBeenCalled();
    expect(t.router.stats.snapshot().log).toEqual([]);
  });
});

describe("createRouter: without Nano", () => {
  it("pauses visual checks without consent", async () => {
    const t = setup({ avail: "unavailable" });
    await t.router.start();
    t.attach();
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    expect(t.device).not.toHaveBeenCalled();
    expect(t.cloudVision).not.toHaveBeenCalled();
    const s = t.router.stats.snapshot();
    expect(s.state).toBe("paused");
    expect(s.device.paused).toBe(1);
  });

  it("after consent runs cloud vision at most once per 10 s per camera", async () => {
    const t = setup({ avail: "unavailable" });
    await t.router.start();
    t.attach();
    t.router.consent.give();
    expect(t.router.stats.snapshot().state).toBe("cloud-vision");
    t.setReply(reply(true, false));
    t.setNow(t.getNow() + WINDOW_MS);
    t.setNow(t.getNow() + WINDOW_MS); // past the start-up floor: nobody seen since the hub started
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow() + 5_000));
    await t.flush();
    expect(t.cloudVision).toHaveBeenCalledTimes(1);
    expect(t.device).not.toHaveBeenCalled();
    expect(t.events[0]).toMatchObject({ ruleId: "unattended-fire", status: "confirmed", device: null });
    expect(t.events[0].cloud).toMatchObject({ match: true, confidence: 0.96 });
    expect(t.verifier.verifyVisual).not.toHaveBeenCalled();
    const s = t.router.stats.snapshot();
    expect(s.device.checks).toBe(0);
    expect(s.cloud.vision).toBe(2);
    expect(s.cloud.capped).toBe(0);
    expect(s.cloud.spaced).toBe(1);
    expect(s.framesUploaded.vision).toBe(1);
    // P58: waiting out the 10 s interval is not a stop, so it carries no stop reason.
    expect(s.log.find((d) => d.outcome === "capped")?.reason).toBeUndefined();
  });

  it("cloud vision at the daily frame limit is logged as the cap (P58)", async () => {
    const kv = memKV();
    kv.set("hearthguard.cloudCaps", JSON.stringify({ day: new Date(200_000).toLocaleDateString("sv"), frames: 300, calls: 10 }));
    const t = setup({ avail: "unavailable", kv });
    await t.router.start();
    t.attach();
    t.router.consent.give();
    t.setNow(t.getNow() + 2 * WINDOW_MS);
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    expect(t.cloudVision).not.toHaveBeenCalled();
    expect(t.router.stats.snapshot().log.find((d) => d.outcome === "capped")).toMatchObject({ reason: "daily cloud cap" });
  });

  it("a demo guest's clip camera past its 10 frames is logged as the cap while their own camera still has frames (P125)", async () => {
    setGuestCaps(true);
    try {
      const kv = memKV();
      kv.set("hearthguard.guestCloudCaps", JSON.stringify({ day: new Date(200_000).toLocaleDateString("sv"), clips: 10, own: 0 }));
      const t = setup({ avail: "unavailable", kv });
      await t.router.start();
      t.attach();
      t.router.consent.give();
      t.setNow(t.getNow() + 2 * WINDOW_MS);
      t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
      await t.flush();
      expect(t.cloudVision).not.toHaveBeenCalled();
      expect(t.router.stats.snapshot().log.find((d) => d.outcome === "capped")).toMatchObject({ reason: "daily cloud cap" });
    } finally {
      setGuestCaps(false);
    }
  });

  it("cloud vision while the cloud is paused is logged as paused (P58)", async () => {
    setCapLimits({ ...DEFAULT_CAP_LIMITS, enabled: false });
    try {
      const t = setup({ avail: "unavailable" });
      await t.router.start();
      t.attach();
      t.router.consent.give();
      t.setNow(t.getNow() + 2 * WINDOW_MS);
      t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
      await t.flush();
      expect(t.cloudVision).not.toHaveBeenCalled();
      expect(t.router.stats.snapshot().log.find((d) => d.outcome === "capped")).toMatchObject({ reason: "cloud paused" });
    } finally {
      setCapLimits(DEFAULT_CAP_LIMITS);
    }
  });

  it("Nano returning ends cloud vision and clears consent", async () => {
    const t = setup({ avail: "unavailable" });
    await t.router.start();
    t.attach();
    t.router.consent.give();
    t.setAvail("available");
    await t.advance(t.getNow() + 60_000);
    expect(t.router.availability()).toBe("available");
    expect(t.router.consent.get()).toBeNull();
    expect(t.router.stats.snapshot().state).toBe("running");
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    expect(t.device).toHaveBeenCalledTimes(1);
    expect(t.cloudVision).not.toHaveBeenCalled();
  });

  it("revoking consent pauses again", async () => {
    const t = setup({ avail: "unavailable" });
    await t.router.start();
    t.router.consent.give();
    t.router.consent.revoke();
    expect(t.router.stats.snapshot().state).toBe("paused");
  });
});

describe("createRouter: cloud vision lane (P79)", () => {
  /** Cloud vision with every call held until released (in call order). */
  async function lane(n: number) {
    const t = setup({ avail: "unavailable" });
    const gates: { release: () => void; fail: () => void }[] = [];
    t.cloudVision.mockImplementation(
      () =>
        new Promise((resolve, reject) => {
          gates.push({ release: () => resolve({ text: reply(false, false), tokens: 500 }), fail: () => reject(new Error("vision broke")) });
        }),
    );
    await t.router.start();
    t.router.consent.give();
    const pipes = Array.from({ length: n }, (_, i) => {
      const pipe = fakePipeline();
      t.router.attach({ source: fakeSource(`c${i}`, `Room ${i}`), pipeline: pipe.p });
      return pipe;
    });
    const emit = (i: number, at = t.getNow()) => pipes[i].emit("frame-candidate", candidate(`c${i}`, at, "heartbeat", `Room ${i}`));
    return { t, gates, emit };
  }

  it("vision checks of different cameras run at the same time", async () => {
    const { t, emit } = await lane(3);
    for (let i = 0; i < 3; i++) emit(i);
    await t.flush();
    expect(t.cloudVision).toHaveBeenCalledTimes(3);
  });

  it("at most VISION_CONCURRENCY vision checks run at once", async () => {
    const { t, gates, emit } = await lane(6);
    for (let i = 0; i < 6; i++) emit(i);
    await t.flush();
    expect(VISION_CONCURRENCY).toBe(4);
    expect(t.cloudVision).toHaveBeenCalledTimes(4);
    gates[0].release();
    await t.flush();
    expect(t.cloudVision).toHaveBeenCalledTimes(5);
  });

  it("one vision check per camera at a time", async () => {
    const { t, gates, emit } = await lane(1);
    emit(0);
    await t.flush();
    t.setNow(t.getNow() + 10_000);
    emit(0);
    await t.flush();
    expect(t.cloudVision).toHaveBeenCalledTimes(1);
    gates[0].release();
    await t.flush();
    expect(t.cloudVision).toHaveBeenCalledTimes(2);
  });

  it("a vision check that throws frees its camera", async () => {
    const { t, gates, emit } = await lane(1);
    emit(0);
    await t.flush();
    gates[0].fail();
    await t.flush();
    t.setNow(t.getNow() + 10_000);
    emit(0);
    await t.flush();
    expect(t.cloudVision).toHaveBeenCalledTimes(2);
  });

  it("a mode change drops in-flight vision results and frees the lane", async () => {
    const { t, gates, emit } = await lane(2);
    emit(0);
    emit(1);
    await t.flush();
    t.router.consent.revoke();
    t.setReply(reply(true, false));
    gates[0].release();
    gates[1].release();
    await t.flush();
    expect(t.events).toHaveLength(0);
    const dropped = t.router.stats.snapshot().log.filter((d) => d.outcome === "dropped" && d.reason === "cleared");
    expect(dropped).toHaveLength(2);
    t.router.consent.give();
    t.setNow(t.getNow() + 10_000);
    emit(0);
    await t.flush();
    expect(t.cloudVision).toHaveBeenCalledTimes(3);
  });
});

describe("createRouter: audio", () => {
  it("sends an audio event to classifyAudio and writes a confirmed event", async () => {
    const t = setup();
    await t.router.start();
    const mic = fakeSource("mic1", "Nursery", ["audio"]);
    const pipe = fakePipeline();
    t.router.attach({ source: mic, pipeline: pipe.p });
    const e: AudioTriggerEvent = {
      sourceId: "mic1",
      sourceName: "mic1 cam",
      room: "Nursery",
      reason: "sustained",
      at: t.getNow(),
      levelDbfs: -20,
      floorDbfs: -50,
      alarmPattern: null,
      frame: null,
      clip: async () => new Blob(["wav"], { type: "audio/wav" }),
    };
    pipe.emit("audio-event", e);
    await t.flush();
    expect(t.verifier.classifyAudio).toHaveBeenCalledTimes(1);
    expect(t.events).toEqual([
      expect.objectContaining({ ruleId: "baby-crying", status: "confirmed", device: null, modality: "audio", room: "Nursery" }),
    ]);
    expect(t.router.stats.snapshot().cloud.audio).toBe(1);
  });

  it("a looping sound on one mic stops reaching the cloud while its rule cools (P57)", async () => {
    const t = setup({ rules: BUILTINS.filter((b) => b.id === "baby-crying") });
    await t.router.start();
    const mic = fakeSource("mic1", "Nursery", ["audio"]);
    const pipe = fakePipeline();
    t.router.attach({ source: mic, pipeline: pipe.p });
    const cry = (): AudioTriggerEvent => ({
      sourceId: "mic1", sourceName: "mic1 cam", room: "Nursery", reason: "sustained", at: t.getNow(),
      levelDbfs: -20, floorDbfs: -50, alarmPattern: null, frame: null, clip: async () => new Blob(["wav"], { type: "audio/wav" }),
    });
    const start = t.getNow();
    pipe.emit("audio-event", cry());
    await t.flush();
    for (const dt of [10_000, 20_000, 30_000]) {
      await t.advance(start + dt);
      pipe.emit("audio-event", cry());
      await t.flush();
    }
    expect(t.verifier.classifyAudio).toHaveBeenCalledTimes(1);
    expect(t.events).toHaveLength(1);
    expect(t.router.stats.snapshot().cloud.audio).toBe(1);
    const baby = BUILTINS.find((b) => b.id === "baby-crying")!;
    await t.advance(start + baby.cooldownSec * 1000);
    pipe.emit("audio-event", cry());
    await t.flush();
    expect(t.verifier.classifyAudio).toHaveBeenCalledTimes(2);
  });
});

describe("createRouter: lifecycle", () => {
  it("restores presence on start", async () => {
    const t = setup();
    (t.repos.loadPresence as ReturnType<typeof vi.fn>).mockResolvedValueOnce([
      { room: "Kitchen", lastPersonSeenAt: t.getNow() + WINDOW_MS - 10_000, lastSourceId: "camX" },
    ]);
    await t.router.start();
    t.attach();
    t.setReply(reply(true, false));
    t.setNow(t.getNow() + WINDOW_MS); // past the start-up floor: nobody seen since the hub started
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    expect(t.events[0].ruleId).toBe("fire-attended");
  });

  it("stop detaches and ignores later frames", async () => {
    const t = setup();
    await t.router.start();
    t.attach();
    t.router.stop();
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    expect(t.device).not.toHaveBeenCalled();
    expect(t.router.stats.snapshot().state).toBe("stopped");
  });
});

describe("createRouter: fair queue (P79)", () => {
  /** Fire cam "fire" (Living room) always sees fire; "hall" (Hallway) sees nothing. Blocks the n-th fire check. */
  function twoCams(blockFireCall: number) {
    const t = setup();
    const order: string[] = [];
    let fireCalls = 0;
    let release!: () => void;
    t.device.mockImplementation(async ({ jpeg }) => {
      const tag = await jpeg.text();
      order.push(tag.split("@")[0]);
      const fire = tag.startsWith("fire");
      if (fire && ++fireCalls === blockFireCall) await new Promise<void>((r) => (release = r));
      return { text: reply(fire, false), tokens: null };
    });
    const fire = fakePipeline();
    const hall = fakePipeline();
    t.router.attach({ source: fakeSource("fire", "Living room"), pipeline: fire.p });
    t.router.attach({ source: fakeSource("hall", "Hallway"), pipeline: hall.p });
    return { t, order, fire, hall, release: () => release() };
  }

  it("a camera whose matches are all held by cooldown gets no recent-match priority", async () => {
    const { t, order, fire, hall, release } = twoCams(3);
    await t.router.start();
    t.setNow(t.getNow() + WINDOW_MS);
    fire.emit("frame-candidate", candidate("fire", t.getNow(), "heartbeat", "Living room"));
    await t.flush();
    expect(t.events.map((e) => e.ruleId)).toEqual(["unattended-fire"]);
    t.setNow(t.getNow() + 10_000);
    fire.emit("frame-candidate", candidate("fire", t.getNow(), "heartbeat", "Living room")); // held by cooldown
    await t.flush();
    t.setNow(t.getNow() + 10_000);
    fire.emit("frame-candidate", candidate("fire", t.getNow(), "heartbeat", "Living room")); // blocks
    await t.flush();
    hall.emit("frame-candidate", candidate("hall", t.getNow(), "heartbeat", "Hallway"));
    fire.emit("frame-candidate", candidate("fire", t.getNow(), "heartbeat", "Living room"));
    order.length = 0;
    release();
    await t.flush();
    expect(order).toEqual(["hall", "fire"]);
  });

  it("a check that writes a new event keeps recent-match priority", async () => {
    const { t, order, fire, hall, release } = twoCams(1);
    await t.router.start();
    t.setNow(t.getNow() + WINDOW_MS);
    fire.emit("frame-candidate", candidate("fire", t.getNow(), "heartbeat", "Living room")); // blocks; will write the event
    await t.flush();
    hall.emit("frame-candidate", candidate("hall", t.getNow(), "heartbeat", "Hallway"));
    fire.emit("frame-candidate", candidate("fire", t.getNow(), "heartbeat", "Living room"));
    order.length = 0;
    release();
    await t.flush();
    expect(t.events.map((e) => e.ruleId)).toEqual(["unattended-fire"]);
    // Hall was never served, but fire's new event outranks the least-recently-served tie-break.
    expect(order).toEqual(["fire", "hall"]);
  });
});

describe("createRouter: timed still check (P79)", () => {
  const fall = (match: boolean) =>
    JSON.stringify({
      peopleVisible: 1,
      answers: [
        { q: 1, match: false, confidence: 0.02, note: "" },
        { q: 2, match, confidence: match ? 0.9 : 0.02, note: match ? "person on the floor" : "" },
        { q: 3, match: false, confidence: 0.01, note: "" },
      ],
    });

  async function started(avail: NanoAvailability = "available") {
    const t = setup({ avail });
    await t.router.start();
    if (avail !== "available") t.router.consent.give();
    t.attach();
    t.setReply(fall(true));
    return t;
  }

  it("an open still run gets a forced check when its 30 s are up, and the fall fires then", async () => {
    const t = await started();
    const T = t.getNow();
    t.pipe.emit("frame-candidate", candidate("cam1", T));
    await t.flush();
    await t.advance(T + 29_999);
    expect(t.pipe.force).not.toHaveBeenCalled();
    await t.advance(T + 30_000);
    expect(t.pipe.force).toHaveBeenCalledTimes(1);
    t.pipe.emit("frame-candidate", candidate("cam1", T + 30_000));
    await t.flush();
    expect(t.events.map((e) => e.ruleId)).toEqual(["person-fallen"]);
    await t.advance(T + 120_000);
    expect(t.pipe.force).toHaveBeenCalledTimes(1); // the run fired: no more forced checks
  });

  it("no forced check after the run resets", async () => {
    const t = await started();
    const T = t.getNow();
    t.pipe.emit("frame-candidate", candidate("cam1", T));
    await t.flush();
    t.setReply(fall(false));
    t.setNow(T + 10_000);
    t.pipe.emit("frame-candidate", candidate("cam1", T + 10_000));
    await t.flush();
    await t.advance(T + 60_000);
    expect(t.pipe.force).not.toHaveBeenCalled();
  });

  it("no forced check after detach", async () => {
    const t = await started();
    const T = t.getNow();
    const off = t.attach();
    t.pipe.emit("frame-candidate", candidate("cam1", T));
    await t.flush();
    off();
    await t.advance(T + 60_000);
    expect(t.pipe.force).not.toHaveBeenCalled();
  });

  it("no forced check after stop", async () => {
    const t = await started();
    const T = t.getNow();
    t.pipe.emit("frame-candidate", candidate("cam1", T));
    await t.flush();
    t.router.stop();
    await t.advance(T + 60_000);
    expect(t.pipe.force).not.toHaveBeenCalled();
  });

  it("in cloud vision the forced check waits for the camera's spacing", async () => {
    const t = await started("unavailable");
    const T = t.getNow();
    t.pipe.emit("frame-candidate", candidate("cam1", T));
    await t.flush();
    t.setNow(T + 25_000);
    t.pipe.emit("frame-candidate", candidate("cam1", T + 25_000));
    await t.flush();
    await t.advance(T + 34_999);
    expect(t.pipe.force).not.toHaveBeenCalled();
    await t.advance(T + 35_000);
    expect(t.pipe.force).toHaveBeenCalledTimes(1);
    t.pipe.emit("frame-candidate", candidate("cam1", T + 35_000));
    await t.flush();
    expect(t.cloudVision).toHaveBeenCalledTimes(3);
    expect(t.events.map((e) => e.ruleId)).toEqual(["person-fallen"]);
  });
});

describe("createRouter: busy fire camera next to a still hallway (P79)", () => {
  const CHECK_MS = 4_000;
  const both = (fire: boolean, fall: boolean) =>
    JSON.stringify({
      peopleVisible: 0,
      answers: [
        { q: 1, match: fire, confidence: fire ? 0.96 : 0.02, note: "" },
        { q: 2, match: fall, confidence: fall ? 0.9 : 0.02, note: "" },
        { q: 3, match: false, confidence: 0.01, note: "" },
      ],
    });

  /**
   * The spec's scenario: the fire camera sends a motion frame every second and keeps matching (its rule in
   * cooldown after the first event); the hallway sends a heartbeat every 20 s. Every check takes CHECK_MS.
   * Returns how long each hallway frame waited before its check started.
   */
  async function run(vision: boolean) {
    const t = setup({ avail: vision ? "unavailable" : "available" });
    const pending: { r: () => void; at: number }[] = [];
    const waits: number[] = [];
    const runner = async ({ jpeg }: { jpeg: Blob }) => {
      const [src, at] = (await jpeg.text()).split("@");
      if (src === "hall") waits.push(t.getNow() - Number(at));
      await new Promise<void>((r) => pending.push({ r, at: t.getNow() }));
      return { text: both(src === "fire", false), tokens: null };
    };
    t.device.mockImplementation(runner);
    t.cloudVision.mockImplementation(runner);
    await t.router.start();
    if (vision) t.router.consent.give();
    const fire = fakePipeline();
    const hall = fakePipeline();
    t.router.attach({ source: fakeSource("fire", "Living room"), pipeline: fire.p });
    t.router.attach({ source: fakeSource("hall", "Hallway"), pipeline: hall.p });
    const start = t.getNow() + WINDOW_MS;
    for (let s = 0; s <= 90; s++) {
      const now = start + s * 1000;
      t.setNow(now);
      for (const p of [...pending]) {
        if (now - p.at >= CHECK_MS) {
          pending.splice(pending.indexOf(p), 1);
          p.r();
        }
      }
      await t.flush();
      fire.emit("frame-candidate", candidate("fire", now, "motion", "Living room"));
      if (s % 20 === 5) hall.emit("frame-candidate", candidate("hall", now, "heartbeat", "Hallway"));
      await t.flush();
    }
    return { t, waits };
  }

  it("on Nano, each hallway frame is checked within one check duration", async () => {
    const { t, waits } = await run(false);
    expect(t.events.filter((e) => e.ruleId === "unattended-fire")).toHaveLength(1);
    expect(waits).toHaveLength(5);
    for (const w of waits) expect(w).toBeLessThanOrEqual(CHECK_MS);
    expect(t.router.stats.snapshot().log.some((d) => d.sourceId === "hall" && d.outcome === "dropped")).toBe(false);
  });

  it("in cloud vision, each hallway frame is checked at once", async () => {
    const { waits } = await run(true);
    expect(waits).toHaveLength(5);
    for (const w of waits) expect(w).toBe(0);
  });

  it("a camera building toward a fall keeps its priority while its fire rule is held by cooldown", async () => {
    const t = setup();
    const order: string[] = [];
    let release: (() => void) | null = null;
    let fireCalls = 0;
    t.device.mockImplementation(async ({ jpeg }) => {
      const src = (await jpeg.text()).split("@")[0];
      order.push(src);
      if (src !== "fire") return { text: both(false, false), tokens: null };
      fireCalls++;
      if (fireCalls === 2) await new Promise<void>((r) => (release = r));
      return { text: both(true, fireCalls >= 2), tokens: null }; // 2nd check: fire held, fall run starts
    });
    await t.router.start();
    const fire = fakePipeline();
    const hall = fakePipeline();
    t.router.attach({ source: fakeSource("fire", "Living room"), pipeline: fire.p });
    t.router.attach({ source: fakeSource("hall", "Hallway"), pipeline: hall.p });
    t.setNow(t.getNow() + WINDOW_MS);
    fire.emit("frame-candidate", candidate("fire", t.getNow(), "heartbeat", "Living room")); // writes the event
    await t.flush();
    t.setNow(t.getNow() + 10_000);
    fire.emit("frame-candidate", candidate("fire", t.getNow(), "heartbeat", "Living room")); // blocks
    await t.flush();
    hall.emit("frame-candidate", candidate("hall", t.getNow(), "heartbeat", "Hallway"));
    fire.emit("frame-candidate", candidate("fire", t.getNow(), "heartbeat", "Living room"));
    order.length = 0;
    release!();
    await t.flush();
    expect(order).toEqual(["fire", "hall"]);
  });
});

describe("createRouter: decided rule on the decision", () => {
  type T = ReturnType<typeof setup>;
  // The check itself, not the cooldown / no-rule records that follow it.
  const checkDecision = (t: T) =>
    t.router.stats
      .snapshot()
      .log.find((d) => (d.kind === "frame-check" || d.kind === "vision") && (d.outcome === "match" || d.outcome === "no-match"))!;
  const fallOnly = JSON.stringify({
    peopleVisible: 1,
    answers: [
      { q: 1, match: false, confidence: 0.02, note: "" },
      { q: 2, match: true, confidence: 0.9, note: "person on the floor" },
    ],
  });

  it("start floor: a fire match decides fire-attended", async () => {
    const t = setup();
    await t.router.start();
    t.attach();
    t.setReply(reply(true, false));
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    expect(checkDecision(t)).toMatchObject({ outcome: "match", decidedRuleIds: ["fire-attended"] });
    expect(t.events[0].ruleId).toBe("fire-attended");
  });

  it("after the window with nobody seen: decides unattended-fire", async () => {
    const t = setup();
    await t.router.start();
    t.attach();
    t.setReply(reply(true, false));
    t.setNow(t.getNow() + WINDOW_MS);
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    expect(checkDecision(t)).toMatchObject({ outcome: "match", decidedRuleIds: ["unattended-fire"] });
  });

  it("cooldown-held fire match still names the resolved rule", async () => {
    const t = setup();
    await t.router.start();
    t.attach();
    t.setReply(reply(true, false));
    t.setNow(t.getNow() + WINDOW_MS);
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    t.setNow(t.getNow() + 10_000);
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    expect(t.events).toHaveLength(1);
    expect(t.router.stats.snapshot().log.some((d) => d.outcome === "cooldown")).toBe(true);
    expect(checkDecision(t)).toMatchObject({ outcome: "match", decidedRuleIds: ["unattended-fire"], heldRuleIds: ["unattended-fire"] });
  });

  it("a fall match that is not still yet decides nothing", async () => {
    const t = setup();
    await t.router.start();
    t.attach();
    t.setReply(fallOnly);
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    expect(checkDecision(t)).toMatchObject({ outcome: "match", decidedRuleIds: [] });
    expect(t.events).toHaveLength(0);
  });

  it("no-match records an empty decided list", async () => {
    const t = setup();
    await t.router.start();
    t.attach();
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    expect(checkDecision(t)).toMatchObject({ outcome: "no-match", decidedRuleIds: [] });
  });

  it("cloud vision checks carry decidedRuleIds", async () => {
    const t = setup({ avail: "unavailable" });
    await t.router.start();
    t.attach();
    t.router.consent.give();
    t.setReply(reply(true, false));
    t.setNow(t.getNow() + WINDOW_MS);
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    expect(checkDecision(t)).toMatchObject({ kind: "vision", outcome: "match", decidedRuleIds: ["unattended-fire"] });
  });
});

describe("createRouter: snapshots (P24)", () => {
  const PUSH_ONLY: Rule["actions"] = [{ type: "push" }];
  const BARK: Rule["actions"] = [{ type: "sound", sound: "bark", on: "detecting" }];
  /** fire-attended (person present) with chosen actions and cloud confirmation. */
  const attendedFire = (actions: Rule["actions"], confirmInCloud: boolean): Rule[] =>
    BUILTINS.map((r) => (r.id === "fire-attended" ? { ...r, actions, confirmInCloud } : r));
  const snapLog = (t: ReturnType<typeof setup>) => t.router.stats.snapshot().log.filter((d) => d.kind === "snapshot");

  async function attendedFireEvent(t: ReturnType<typeof setup>) {
    await t.router.start();
    t.attach();
    t.setReply(reply(true, true));
    const c = candidate("cam1", t.getNow());
    t.pipe.emit("frame-candidate", c);
    await t.flush();
    return c;
  }

  it("device-only push rule uploads the checked frame once, after the event is written", async () => {
    const t = setup({ rules: attendedFire(PUSH_ONLY, false) });
    const c = await attendedFireEvent(t);
    expect(t.events).toEqual([expect.objectContaining({ id: "e1", ruleId: "fire-attended", status: "confirmed" })]);
    expect(t.uploadSnapshot).toHaveBeenCalledTimes(1);
    expect(t.uploadSnapshot).toHaveBeenCalledWith("e1", PUSH_ONLY, c.jpeg);
    const create = (t.repos.createEvent as ReturnType<typeof vi.fn>).mock.invocationCallOrder[0];
    expect(t.uploadSnapshot.mock.invocationCallOrder[0]).toBeGreaterThan(create);
    expect(t.router.stats.snapshot().framesUploaded.snapshot).toBe(1);
    expect(snapLog(t)).toEqual([expect.objectContaining({ where: "cloud", outcome: "confirmed", framesSent: 1, latencyMs: null, sourceId: "cam1", ruleIds: ["fire-attended"] })]);
  });

  it("pending fire event uploads once, then the cloud dismisses it", async () => {
    const t = setup({ visual: async (i) => cloudOk(i.rule.id, false) });
    await t.router.start();
    t.attach();
    t.setReply(reply(true, false));
    t.setNow(t.getNow() + WINDOW_MS);
    const c = candidate("cam1", t.getNow());
    t.pipe.emit("frame-candidate", c);
    await t.flush();
    expect(t.events[0]).toMatchObject({ id: "e1", status: "pending" });
    expect(t.uploadSnapshot).toHaveBeenCalledTimes(1);
    expect(t.uploadSnapshot).toHaveBeenCalledWith("e1", t.events[0].actions, c.jpeg);
    expect(t.verdicts).toEqual([expect.objectContaining({ id: "e1", status: "dismissed" })]);
  });

  it("fail-open keeps a single upload", async () => {
    const t = setup({ visual: async (i) => cloudFail(i.rule.id) });
    await t.router.start();
    t.attach();
    t.setReply(reply(true, false));
    t.setNow(t.getNow() + WINDOW_MS);
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    expect(t.failOpen).toHaveLength(1);
    expect(t.uploadSnapshot).toHaveBeenCalledTimes(1);
  });

  it("cloud-vision push event uploads the judged frame", async () => {
    const t = setup({ avail: "unavailable" });
    await t.router.start();
    t.attach();
    t.router.consent.give();
    t.setReply(reply(true, false));
    t.setNow(t.getNow() + 2 * WINDOW_MS);
    const c = candidate("cam1", t.getNow());
    t.pipe.emit("frame-candidate", c);
    await t.flush();
    expect(t.events[0]).toMatchObject({ ruleId: "unattended-fire", status: "confirmed", device: null });
    expect(t.uploadSnapshot).toHaveBeenCalledWith("e1", t.events[0].actions, c.jpeg);
    const s = t.router.stats.snapshot();
    expect(s.framesUploaded).toEqual({ confirm: 0, vision: 1, snapshot: 1 });
  });

  it("sound-only rule uploads nothing", async () => {
    const t = setup({ rules: attendedFire(BARK, false) });
    await attendedFireEvent(t);
    expect(t.events).toHaveLength(1);
    expect(t.uploadSnapshot).not.toHaveBeenCalled();
    expect(snapLog(t)).toEqual([]);
  });

  const babyCry = (t: ReturnType<typeof setup>, frame: Blob | null): AudioTriggerEvent => ({
    sourceId: "mic1",
    sourceName: "mic1 cam",
    room: "Nursery",
    reason: "sustained",
    at: t.getNow(),
    levelDbfs: -20,
    floorDbfs: -50,
    alarmPattern: null,
    frame,
    clip: async () => new Blob(["wav"], { type: "audio/wav" }),
  });

  async function audioEvent(t: ReturnType<typeof setup>, frame: Blob | null) {
    await t.router.start();
    const mic = fakeSource("mic1", "Nursery", ["video", "audio"]);
    const pipe = fakePipeline();
    t.router.attach({ source: mic, pipeline: pipe.p });
    pipe.emit("audio-event", babyCry(t, frame));
    await t.flush();
  }

  it("audio push rule uploads the event's camera frame", async () => {
    const t = setup();
    const crib = jpeg("crib");
    await audioEvent(t, crib);
    expect(t.events).toEqual([expect.objectContaining({ id: "e1", ruleId: "baby-crying", status: "confirmed" })]);
    expect(t.uploadSnapshot).toHaveBeenCalledTimes(1);
    expect(t.uploadSnapshot).toHaveBeenCalledWith("e1", t.events[0].actions, crib);
    expect(snapLog(t)).toEqual([expect.objectContaining({ outcome: "confirmed", sourceId: "mic1", ruleIds: ["baby-crying"] })]);
  });

  it("audio event without a frame uploads nothing", async () => {
    const t = setup();
    await audioEvent(t, null);
    expect(t.events).toHaveLength(1);
    expect(t.uploadSnapshot).not.toHaveBeenCalled();
    expect(snapLog(t)).toEqual([]);
  });

  it("upload failure is logged and the event still confirms", async () => {
    const t = setup({ rules: attendedFire(PUSH_ONLY, false), uploadSnapshot: async () => Promise.reject(new Error("storage/unauthorized")) });
    await attendedFireEvent(t);
    expect(t.events).toEqual([expect.objectContaining({ status: "confirmed" })]);
    expect(snapLog(t)).toEqual([expect.objectContaining({ outcome: "error", reason: "snapshot: storage/unauthorized", framesSent: 0 })]);
    expect(t.router.stats.snapshot().framesUploaded.snapshot).toBe(0);
  });

  it("a pending event's upload failure does not stop the cloud verdict", async () => {
    const t = setup({ uploadSnapshot: async () => Promise.reject(new Error("storage/unauthorized")) });
    await t.router.start();
    t.attach();
    t.setReply(reply(true, false));
    t.setNow(t.getNow() + WINDOW_MS);
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    expect(t.verdicts).toEqual([expect.objectContaining({ id: "e1", status: "confirmed" })]);
    expect(snapLog(t)).toEqual([expect.objectContaining({ outcome: "error" })]);
  });

  it("a resolved null (the helper refused) records nothing", async () => {
    const t = setup({ rules: attendedFire(PUSH_ONLY, false), uploadSnapshot: async () => null });
    await attendedFireEvent(t);
    expect(t.uploadSnapshot).toHaveBeenCalledTimes(1);
    expect(snapLog(t)).toEqual([]);
  });

  it("createEvent rejecting means no upload", async () => {
    const t = setup({ rules: attendedFire(PUSH_ONLY, false) });
    (t.repos.createEvent as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("permission-denied"));
    await attendedFireEvent(t);
    expect(t.uploadSnapshot).not.toHaveBeenCalled();
  });
});

describe("createRouter: escalation clips (P26)", () => {
  const VIDEO = new Blob(["v"], { type: "video/webm" });
  const fakeClips = (blob: Blob | null = VIDEO) => ({
    start: vi.fn(),
    claim: vi.fn(async () => blob),
    stop: vi.fn(),
  });
  const clipLog = (t: ReturnType<typeof setup>) => t.router.stats.snapshot().log.filter((d) => d.kind === "clip");

  /** Nobody seen for the window, then fire on cam1 → unattended-fire (push, siren, escalate), pending. */
  async function unattendedFire(t: ReturnType<typeof setup>) {
    await t.router.start();
    t.attach();
    t.setReply(reply(true, false));
    t.setNow(t.getNow() + WINDOW_MS);
    const c = candidate("cam1", t.getNow());
    t.pipe.emit("frame-candidate", c);
    await t.flush();
    return c;
  }

  it("records from the on-device match, holds it at event creation, uploads once the cloud confirms", async () => {
    const clips = fakeClips();
    const t = setup({ clips });
    await unattendedFire(t);
    expect(clips.start).toHaveBeenCalledTimes(1);
    expect(clips.start).toHaveBeenCalledWith(t.src, expect.any(Number));
    expect(clips.start.mock.invocationCallOrder[0]).toBeGreaterThan(t.device.mock.invocationCallOrder[0]);
    expect(t.verdicts).toEqual([expect.objectContaining({ id: "e1", status: "confirmed" })]);
    expect(clips.claim).toHaveBeenCalledWith("cam1");
    // Held before the (possibly slow) cloud call, so the recording cannot expire first.
    expect(clips.claim.mock.invocationCallOrder[0]).toBeLessThan(t.verifier.verifyVisual.mock.invocationCallOrder[0]);
    expect(t.uploadClip).toHaveBeenCalledTimes(1);
    expect(t.uploadClip).toHaveBeenCalledWith("e1", t.events[0].actions, VIDEO);
    const verdict = (t.repos.recordCloudVerdict as ReturnType<typeof vi.fn>).mock.invocationCallOrder[0];
    expect(t.uploadClip.mock.invocationCallOrder[0]).toBeGreaterThan(verdict);
    expect(clipLog(t)).toEqual([expect.objectContaining({ outcome: "confirmed", sourceId: "cam1", ruleIds: ["unattended-fire"], framesSent: 0 })]);
    expect(t.router.stats.snapshot().videoClipsUploaded).toBe(1);
  });

  it("uploads no clip when the cloud dismisses the event", async () => {
    const clips = fakeClips();
    const t = setup({ clips, visual: async (i) => cloudOk(i.rule.id, false) });
    await unattendedFire(t);
    expect(t.verdicts).toEqual([expect.objectContaining({ status: "dismissed" })]);
    expect(t.uploadClip).not.toHaveBeenCalled();
    expect(clipLog(t)).toEqual([]);
  });

  it("idle checks with no escalate match never record", async () => {
    const clips = fakeClips();
    const t = setup({ clips });
    await t.router.start();
    t.attach();
    t.setReply(reply(false, false));
    for (let i = 0; i < 3; i++) {
      t.setNow(t.getNow() + 30_000);
      t.pipe.emit("frame-candidate", candidate("cam1", t.getNow(), "heartbeat"));
      await t.flush();
    }
    expect(t.device).toHaveBeenCalledTimes(3);
    expect(clips.start).not.toHaveBeenCalled();
  });

  it("uploads the clip when the cloud fails and the event fails open", async () => {
    const clips = fakeClips();
    const t = setup({ clips, visual: async (i) => cloudFail(i.rule.id) });
    await unattendedFire(t);
    expect(t.failOpen).toHaveLength(1);
    expect(t.uploadClip).toHaveBeenCalledTimes(1);
  });

  it("uploads the clip when the daily cap fails the event open", async () => {
    const kv = memKV();
    kv.set("hearthguard.cloudCaps", JSON.stringify({ day: new Date(200_000).toLocaleDateString("sv"), frames: 0, calls: 500 }));
    const clips = fakeClips();
    const t = setup({ clips, kv });
    await unattendedFire(t);
    expect(t.failOpen).toHaveLength(1);
    expect(t.uploadClip).toHaveBeenCalledTimes(1);
  });

  it("push-only and sound-only rules never record or upload", async () => {
    const clips = fakeClips();
    const rules = BUILTINS.map((r) =>
      r.id === "fire-attended"
        ? { ...r, actions: [{ type: "push" as const }], confirmInCloud: false }
        : r.id === "baby-crying"
          ? { ...r, actions: [{ type: "sound" as const, sound: "bark" as const, on: "detecting" as const }] }
          : { ...r, enabled: false },
    );
    const t = setup({ clips, rules });
    await t.router.start();
    t.attach();
    t.setReply(reply(true, true));
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    const mic = fakeSource("mic1", "Nursery", ["video", "audio"]);
    const pipe = fakePipeline();
    t.router.attach({ source: mic, pipeline: pipe.p });
    pipe.emit("audio-event", { sourceId: "mic1", sourceName: "mic1 cam", room: "Nursery", reason: "sustained", at: t.getNow(), levelDbfs: -20, floorDbfs: -50, alarmPattern: null, frame: null, clip: async () => new Blob(["wav"]) });
    await t.flush();
    expect(t.events.map((e) => e.ruleId)).toEqual(["fire-attended", "baby-crying"]);
    expect(clips.start).not.toHaveBeenCalled();
    expect(t.uploadClip).not.toHaveBeenCalled();
  });

  it("an escalating audio rule records the camera and uploads after the event", async () => {
    const clips = fakeClips();
    const rules = BUILTINS.map((r) => (r.id === "call-for-help" ? { ...r, enabled: true } : r));
    const t = setup({ clips, rules });
    t.verifier.classifyAudio.mockImplementation(async (i: { rules: Rule[] }) => i.rules.map((r) => cloudOk(r.id, r.id === "call-for-help")));
    await t.router.start();
    const cam = fakeSource("mic1", "Hall", ["video", "audio"]);
    const pipe = fakePipeline();
    t.router.attach({ source: cam, pipeline: pipe.p });
    const at = t.getNow();
    pipe.emit("audio-event", { sourceId: "mic1", sourceName: "mic1 cam", room: "Hall", reason: "sustained", at, levelDbfs: -20, floorDbfs: -50, alarmPattern: null, frame: null, clip: async () => new Blob(["wav"]) });
    await t.flush();
    expect(clips.start).toHaveBeenCalledWith(cam, at);
    expect(t.events).toEqual([expect.objectContaining({ ruleId: "call-for-help", status: "confirmed" })]);
    expect(t.uploadClip).toHaveBeenCalledWith("e1", t.events[0].actions, VIDEO);
  });

  it("heartbeat does not start a clip (P77)", async () => {
    const clips = fakeClips();
    const birds: Rule = {
      id: "birdsong", name: "Birdsong", kind: "custom", modality: "audio", detect: "Birds singing", sources: "all", severity: "info",
      actions: [{ type: "escalate" }], cooldownSec: 300, confirmInCloud: true, enabled: true,
    };
    const t = setup({ clips, rules: [...BUILTINS, birds] });
    t.verifier.classifyAudio.mockImplementation(async (i: { rules: Rule[] }) => i.rules.map((r) => cloudOk(r.id, false)));
    await t.router.start();
    const cam = fakeSource("mic1", "Garden", ["video", "audio"]);
    const pipe = fakePipeline();
    t.router.attach({ source: cam, pipeline: pipe.p });
    pipe.emit("audio-event", { sourceId: "mic1", sourceName: "mic1 cam", room: "Garden", reason: "heartbeat", at: t.getNow(), levelDbfs: -40, floorDbfs: -42, alarmPattern: null, frame: null, clip: async () => new Blob(["wav"]) });
    await t.flush();
    expect(t.verifier.classifyAudio).toHaveBeenCalledTimes(1);
    expect(clips.start).not.toHaveBeenCalled();
  });

  it("an audio-only source never records", async () => {
    const clips = fakeClips();
    const rules = BUILTINS.map((r) => (r.id === "call-for-help" ? { ...r, enabled: true } : r));
    const t = setup({ clips, rules });
    await t.router.start();
    const mic = fakeSource("mic1", "Hall", ["audio"]);
    const pipe = fakePipeline();
    t.router.attach({ source: mic, pipeline: pipe.p });
    pipe.emit("audio-event", { sourceId: "mic1", sourceName: "mic1", room: "Hall", reason: "sustained", at: t.getNow(), levelDbfs: -20, floorDbfs: -50, alarmPattern: null, frame: null, clip: async () => new Blob(["wav"]) });
    await t.flush();
    expect(clips.start).not.toHaveBeenCalled();
  });

  it("no recording to claim means no upload, logged as skipped", async () => {
    const clips = fakeClips(null);
    const t = setup({ clips });
    await unattendedFire(t);
    expect(clips.claim).toHaveBeenCalledTimes(1);
    expect(t.uploadClip).not.toHaveBeenCalled();
    expect(clipLog(t)).toEqual([expect.objectContaining({ outcome: "skipped", reason: "clip: no recording" })]);
    expect(t.router.stats.snapshot().videoClipsUploaded).toBe(0);
  });

  it("an upload failure is logged; event and snapshot are unaffected", async () => {
    const clips = fakeClips();
    const t = setup({ clips, uploadClip: async () => Promise.reject(new Error("storage/unauthorized")) });
    await unattendedFire(t);
    expect(t.verdicts).toEqual([expect.objectContaining({ status: "confirmed" })]);
    expect(t.uploadSnapshot).toHaveBeenCalledTimes(1);
    expect(clipLog(t)).toEqual([expect.objectContaining({ outcome: "error", reason: "clip: storage/unauthorized" })]);
    expect(t.router.stats.snapshot().videoClipsUploaded).toBe(0);
  });

  it("a recorder that throws on start does not stop the event or snapshot", async () => {
    const clips = fakeClips();
    clips.start.mockImplementation(() => {
      throw new Error("boom");
    });
    const t = setup({ clips });
    await unattendedFire(t);
    expect(t.verdicts).toEqual([expect.objectContaining({ status: "confirmed" })]);
    expect(t.uploadSnapshot).toHaveBeenCalledTimes(1);
  });

  it("stop() stops the recorder", async () => {
    const clips = fakeClips();
    const t = setup({ clips });
    await t.router.start();
    t.router.stop();
    expect(clips.stop).toHaveBeenCalled();
  });
});

describe("createRouter: onConfirmed and muteAudio (P12)", () => {
  const direct = () => BUILTINS.map((b) => ({ ...b, confirmInCloud: false }));
  async function fire(t: ReturnType<typeof setup>) {
    await t.router.start();
    t.attach();
    t.setReply(reply(true, false));
    t.setNow(t.getNow() + WINDOW_MS);
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
  }
  const cryAt = (at: number): AudioTriggerEvent => ({
    sourceId: "mic1",
    sourceName: "mic1 cam",
    room: "Nursery",
    reason: "sustained",
    at,
    levelDbfs: -20,
    floorDbfs: -50,
    alarmPattern: null,
    frame: null,
    clip: async () => new Blob(["wav"], { type: "audio/wav" }),
  });

  it("fires onConfirmed once for an event created confirmed", async () => {
    const t = setup({ rules: direct() });
    const cb = vi.fn();
    t.router.onConfirmed(cb);
    await fire(t);
    expect(cb).toHaveBeenCalledTimes(1);
    const e = cb.mock.calls[0]![0];
    expect(e.eventId).toBe(t.events[0]!.id);
    expect(e.rule.id).toBe(t.events[0]!.ruleId);
    expect(e.source.id).toBe("cam1");
    expect(e.at).toBe(t.getNow());
    expect(e.alertText).toBe(t.events[0]!.alertText);
  });

  it("fires onConfirmed after recordCloudVerdict confirmed, not at pending create", async () => {
    let release!: () => void;
    const t = setup({
      visual: (i) => new Promise((r) => (release = () => r(cloudOk(i.rule.id, true)))),
    });
    const cb = vi.fn();
    t.router.onConfirmed(cb);
    await fire(t);
    expect(t.events[0]!.status).toBe("pending");
    expect(cb).not.toHaveBeenCalled();
    release();
    await t.flush();
    expect(t.verdicts[0]!.status).toBe("confirmed");
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb.mock.calls[0]![0].eventId).toBe("e1");
    expect(cb.mock.calls[0]![0].alertText).toBe(t.verdicts[0]!.alertText);
  });

  it("fires onConfirmed after fail-open", async () => {
    const t = setup({ visual: async (i) => cloudFail(i.rule.id) });
    const cb = vi.fn();
    t.router.onConfirmed(cb);
    await fire(t);
    expect(t.failOpen).toHaveLength(1);
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb.mock.calls[0]![0].eventId).toBe("e1");
    expect(cb.mock.calls[0]![0].alertText).toBe(t.failOpen[0]!.alertText);
  });

  it("never fires onConfirmed for dismissed", async () => {
    const t = setup({ visual: async (i) => cloudOk(i.rule.id, false) });
    const cb = vi.fn();
    t.router.onConfirmed(cb);
    await fire(t);
    expect(t.verdicts[0]!.status).toBe("dismissed");
    expect(cb).not.toHaveBeenCalled();
  });

  it("fires nothing when createEvent rejects", async () => {
    const t = setup({ rules: direct() });
    (t.repos.createEvent as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("permission-denied"));
    const cb = vi.fn();
    t.router.onConfirmed(cb);
    await fire(t);
    expect(cb).not.toHaveBeenCalled();
  });

  it("fires once when confirm throws and the outer catch fails open again", async () => {
    const t = setup({ visual: async (i) => cloudFail(i.rule.id) });
    (t.repos.failOpenEvent as ReturnType<typeof vi.fn>).mockRejectedValueOnce(new Error("blip"));
    const cb = vi.fn();
    t.router.onConfirmed(cb);
    await fire(t);
    expect(t.repos.failOpenEvent).toHaveBeenCalledTimes(2);
    expect(cb).toHaveBeenCalledTimes(1);
  });

  it("fires onConfirmed for an audio event", async () => {
    const t = setup();
    const cb = vi.fn();
    t.router.onConfirmed(cb);
    await t.router.start();
    const pipe = fakePipeline();
    t.router.attach({ source: fakeSource("mic1", "Nursery", ["audio"]), pipeline: pipe.p });
    pipe.emit("audio-event", cryAt(t.getNow()));
    await t.flush();
    expect(cb).toHaveBeenCalledTimes(1);
    expect(cb.mock.calls[0]![0]).toMatchObject({ eventId: "e1", rule: { id: "baby-crying" }, source: { id: "mic1" } });
  });

  it("a throwing listener does not break the router", async () => {
    const t = setup({ rules: direct() });
    const bad = vi.fn(() => {
      throw new Error("boom");
    });
    const good = vi.fn();
    t.router.onConfirmed(bad);
    t.router.onConfirmed(good);
    await fire(t);
    expect(bad).toHaveBeenCalledTimes(1);
    expect(good).toHaveBeenCalledTimes(1);
    expect(t.router.stats.snapshot().log.some((d) => d.outcome === "error" && d.reason?.includes("boom"))).toBe(true);
  });

  it("muteAudio drops audio events from the muted source until untilMs", async () => {
    const t = setup();
    await t.router.start();
    const pipe = fakePipeline();
    const other = fakePipeline();
    t.router.attach({ source: fakeSource("mic1", "Nursery", ["audio"]), pipeline: pipe.p });
    t.router.attach({ source: fakeSource("mic2", "Hall", ["audio"]), pipeline: other.p });
    const until = t.getNow() + 10_000;
    t.router.muteAudio(["mic1"], until);

    pipe.emit("audio-event", cryAt(t.getNow()));
    await t.flush();
    expect(t.verifier.classifyAudio).not.toHaveBeenCalled();
    expect(t.router.stats.snapshot().log).toContainEqual(
      expect.objectContaining({ kind: "audio", outcome: "skipped", reason: "own sound playing", sourceId: "mic1" }),
    );

    other.emit("audio-event", { ...cryAt(t.getNow() + 1), sourceId: "mic2", room: "Hall" });
    await t.flush();
    expect(t.verifier.classifyAudio).toHaveBeenCalledTimes(1);

    t.setNow(until);
    pipe.emit("audio-event", cryAt(until + 1));
    await t.flush();
    expect(t.verifier.classifyAudio).toHaveBeenCalledTimes(2);
  });
});

describe("createRouter: boxes (P72)", () => {
  const flame = { label: "flame", box: [100, 100, 300, 300] as [number, number, number, number], kind: "rule" as const, ruleId: "unattended-fire" };
  const boxedVerifier = async (i: VisualInput, o?: { boxes?: boolean }) => ({ ...cloudOk(i.rule.id, true), ...(o?.boxes ? { boxes: [flame] } : {}) });
  const visionReply = JSON.stringify({
    peopleVisible: 0,
    people: [],
    answers: [
      { q: 1, match: true, confidence: 0.96, note: "flames", boxes: [{ label: "flame", box_2d: [100, 100, 300, 300] }] },
      { q: 2, match: false, confidence: 0.01, note: "", boxes: [] },
      { q: 3, match: false, confidence: 0.01, note: "", boxes: [] },
    ],
  });

  async function confirmRun(on: boolean) {
    const t = setup({ visual: boxedVerifier as never });
    await t.router.start();
    t.attach();
    if (on) t.router.setBoxes("cam1", true);
    t.setReply(reply(true, false));
    t.setNow(t.getNow() + WINDOW_MS);
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    return t;
  }

  async function visionRun(on: boolean) {
    const t = setup({ avail: "unavailable" });
    await t.router.start();
    t.attach();
    t.router.consent.give();
    if (on) t.router.setBoxes("cam1", true);
    t.setReply(visionReply);
    t.setNow(t.getNow() + 2 * WINDOW_MS);
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    return t;
  }

  it("forgets a source's latest boxes when it detaches (P75)", async () => {
    const t = setup({ visual: boxedVerifier as never });
    await t.router.start();
    const detach = t.attach();
    t.router.setBoxes("cam1", true);
    t.setReply(reply(true, false));
    t.setNow(t.getNow() + WINDOW_MS);
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    expect(t.router.stats.snapshot().latestBoxes.cam1?.boxes).toEqual([flame]);
    detach();
    expect(t.router.stats.snapshot().latestBoxes).toEqual({});
  });

  /** A confirm whose cloud call waits until `release` runs; `stop` is what happens meanwhile. */
  async function heldConfirm(stop: (t: ReturnType<typeof setup>, detach: () => void) => void) {
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const t = setup({ visual: (async (i: VisualInput, o?: { boxes?: boolean }) => (await gate, boxedVerifier(i, o))) as never });
    await t.router.start();
    const detach = t.attach();
    t.router.setBoxes("cam1", true);
    t.setReply(reply(true, false));
    t.setNow(t.getNow() + WINDOW_MS);
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    expect(t.verifier.verifyVisual).toHaveBeenCalledTimes(1);
    stop(t, detach);
    release();
    await t.flush();
    return t;
  }

  it("a confirm still running at detach records no boxes (P76)", async () => {
    const t = await heldConfirm((_t, detach) => detach());
    expect(t.router.stats.snapshot().latestBoxes).toEqual({});
  });

  it("toggle off mid-call records no boxes (P76)", async () => {
    const t = await heldConfirm((t) => t.router.setBoxes("cam1", false));
    expect(t.router.stats.snapshot().latestBoxes).toEqual({});
    // The verdict still lands: only the tile's boxes are dropped.
    expect(t.router.stats.snapshot().log).toContainEqual(expect.objectContaining({ kind: "confirm", outcome: "confirmed" }));
  });

  it("a cloud-vision check still running at detach records no boxes (P76)", async () => {
    const t = setup({ avail: "unavailable" });
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    t.cloudVision.mockImplementationOnce(async () => (await gate, { text: visionReply, tokens: 500 }));
    await t.router.start();
    const detach = t.attach();
    t.router.consent.give();
    t.router.setBoxes("cam1", true);
    t.setNow(t.getNow() + 2 * WINDOW_MS);
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    expect(t.cloudVision).toHaveBeenCalledTimes(1);
    detach();
    release();
    await t.flush();
    expect(t.router.stats.snapshot().latestBoxes).toEqual({});
  });

  it("toggle off makes the same calls as today", async () => {
    const c = await confirmRun(false);
    expect(c.verifier.verifyVisual.mock.calls[0]).toHaveLength(1);
    expect(c.device.mock.calls.every(([a]) => !a.boxes && !a.prompt.includes("box_2d"))).toBe(true);
    const v = await visionRun(false);
    expect(v.cloudVision.mock.calls[0][0].boxes).toBeFalsy();
    expect(v.cloudVision.mock.calls[0][0].prompt).not.toContain("box_2d");
    for (const d of [...c.router.stats.snapshot().log, ...v.router.stats.snapshot().log]) expect(d).not.toHaveProperty("boxes");
  });

  it("toggle on adds no calls and puts boxes on cloud decisions only", async () => {
    const off = await confirmRun(false);
    const on = await confirmRun(true);
    expect(on.verifier.verifyVisual).toHaveBeenCalledTimes(off.verifier.verifyVisual.mock.calls.length);
    expect(on.device).toHaveBeenCalledTimes(off.device.mock.calls.length);
    expect(on.verifier.verifyVisual.mock.calls[0][1]).toEqual({ boxes: true });
    expect(on.device.mock.calls.every(([a]) => !a.boxes && !a.prompt.includes("box_2d"))).toBe(true);
    const log = on.router.stats.snapshot().log;
    const confirm = log.find((d) => d.kind === "confirm")!;
    const vin = on.verifier.verifyVisual.mock.calls[0][0] as VisualInput;
    expect(confirm.boxes).toEqual([flame]);
    expect(confirm.boxesAt).toBe(vin.frames[vin.frames.length - 1].atMs);
    expect(log.find((d) => d.kind === "frame-check")).not.toHaveProperty("boxes");

    const voff = await visionRun(false);
    const von = await visionRun(true);
    expect(von.cloudVision).toHaveBeenCalledTimes(voff.cloudVision.mock.calls.length);
    expect(von.cloudVision.mock.calls[0][0]).toMatchObject({ boxes: true });
    expect(von.cloudVision.mock.calls[0][0].prompt).toContain("box_2d");
    const vision = von.router.stats.snapshot().log.find((d) => d.kind === "vision" && d.boxes)!;
    expect(vision.boxes?.map((b) => b.label)).toEqual(["flame"]);
    expect(vision.boxesAt).toBe(von.getNow());
  });

  it("toggle off writes today's events and verdicts (no boxes key) (P74)", async () => {
    for (const t of [await confirmRun(false), await visionRun(false)]) {
      expect(t.events.length).toBeGreaterThan(0);
      expect(JSON.stringify(t.events)).not.toContain('"boxes"');
      expect(JSON.stringify(t.verdicts)).not.toContain('"boxes"');
    }
  });

  it("toggle on writes the confirm's boxes with the verdict, not at the pending create (P74)", async () => {
    const t = await confirmRun(true);
    expect(t.verdicts).toHaveLength(1);
    expect(t.verdicts[0].cloud.boxes).toBe("r|flame|100,100,300,300");
    expect(JSON.stringify(t.events)).not.toContain('"boxes"');
  });

  it("a box-enabled confirm whose reply has no boxes writes no boxes key (P74)", async () => {
    const t = setup({ visual: (async (i: VisualInput) => ({ ...cloudOk(i.rule.id, true), boxes: [] })) as never });
    await t.router.start();
    t.attach();
    t.router.setBoxes("cam1", true);
    t.setReply(reply(true, false));
    t.setNow(t.getNow() + WINDOW_MS);
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    expect(t.verdicts).toHaveLength(1);
    expect(t.verdicts[0].cloud).not.toHaveProperty("boxes");
  });

  it("a capped box-enabled confirm writes no verdict and no boxes (P74)", async () => {
    const kv = memKV();
    kv.set("hearthguard.cloudCaps", JSON.stringify({ day: new Date(200_000).toLocaleDateString("sv"), frames: 0, calls: 500 }));
    const t = setup({ kv, visual: boxedVerifier as never });
    await t.router.start();
    t.attach();
    t.router.setBoxes("cam1", true);
    t.setReply(reply(true, false));
    t.setNow(t.getNow() + WINDOW_MS);
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    expect(t.verifier.verifyVisual).not.toHaveBeenCalled();
    expect(t.verdicts).toHaveLength(0);
    expect(t.failOpen).toHaveLength(1);
  });

  it("toggle on gives a vision event its own rule's boxes plus every person (P74)", async () => {
    const t = setup({ avail: "unavailable" });
    await t.router.start();
    t.attach();
    t.router.consent.give();
    t.router.setBoxes("cam1", true);
    t.setReply(
      JSON.stringify({
        peopleVisible: 0,
        people: [{ label: "person", box_2d: [50, 600, 900, 800] }],
        answers: [
          { q: 1, match: true, confidence: 0.96, note: "flames", boxes: [{ label: "flame", box_2d: [100, 100, 300, 300] }] },
          { q: 2, match: false, confidence: 0.01, note: "", boxes: [{ label: "other", box_2d: [400, 400, 500, 500] }] },
          { q: 3, match: false, confidence: 0.01, note: "", boxes: [] },
        ],
      }),
    );
    t.setNow(t.getNow() + 2 * WINDOW_MS);
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    const ev = t.events.find((e) => e.cloud)!;
    expect(ev.cloud!.boxes).toBe("r|flame|100,100,300,300;p|person|50,600,900,800");
  });

  it("two rules on one cloud-vision frame each keep their own rule boxes plus every person (P75)", async () => {
    // Two custom rules: both fire on one matching frame (fallen-person needs a still run, fire is grouped).
    const custom = (id: string, detect: string): Rule => ({
      id, name: id, kind: "custom", modality: "visual", detect, sources: "all", severity: "info",
      actions: [{ type: "push" }], cooldownSec: 60, confirmInCloud: false, enabled: true,
    });
    const t = setup({ avail: "unavailable", rules: [custom("cat-counter", "a cat on the counter"), custom("dog-sofa", "a dog on the sofa")] });
    await t.router.start();
    t.attach();
    t.router.consent.give();
    t.router.setBoxes("cam1", true);
    t.setReply(
      JSON.stringify({
        peopleVisible: 0,
        people: [{ label: "person", box_2d: [50, 600, 900, 800] }],
        answers: [
          { q: 1, match: true, confidence: 0.96, note: "cat", boxes: [{ label: "cat", box_2d: [100, 100, 300, 300] }] },
          { q: 2, match: true, confidence: 0.95, note: "dog", boxes: [{ label: "dog", box_2d: [600, 100, 900, 500] }] },
        ],
      }),
    );
    t.setNow(t.getNow() + 2 * WINDOW_MS);
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    const byRule = Object.fromEntries(t.events.filter((e) => e.cloud).map((e) => [e.ruleId, e.cloud!.boxes]));
    expect(byRule).toEqual({
      "cat-counter": "r|cat|100,100,300,300;p|person|50,600,900,800",
      "dog-sofa": "r|dog|600,100,900,500;p|person|50,600,900,800",
    });
  });

  it("a dismissed box-enabled confirm keeps its boxes on the log and the dismissed verdict (P75)", async () => {
    const t = setup({ visual: (async (i: VisualInput) => ({ ...cloudOk(i.rule.id, false), boxes: [flame] })) as never });
    await t.router.start();
    t.attach();
    t.router.setBoxes("cam1", true);
    t.setReply(reply(true, false));
    t.setNow(t.getNow() + WINDOW_MS);
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    const confirm = t.router.stats.snapshot().log.find((d) => d.kind === "confirm")!;
    expect(confirm.outcome).toBe("dismissed");
    expect(confirm.boxes).toEqual([flame]);
    expect(t.verdicts).toHaveLength(1);
    expect(t.verdicts[0].cloud!.match).toBe(false);
    expect(t.verdicts[0].cloud!.boxes).toBe("r|flame|100,100,300,300");
  });

  it("detach forgets the flag", async () => {
    const t = setup({ visual: boxedVerifier as never });
    await t.router.start();
    const detach = t.router.attach({ source: t.src, pipeline: t.pipe.p });
    t.router.setBoxes("cam1", true);
    detach();
    t.attach();
    t.setReply(reply(true, false));
    t.setNow(t.getNow() + WINDOW_MS);
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    expect(t.verifier.verifyVisual.mock.calls[0]).toHaveLength(1);
  });
});

describe("createRouter: describeScene (P85)", () => {
  const VISUAL = BUILTINS.filter((r) => r.modality === "visual");
  const hang = () => {
    let release!: (v: { text: string; tokens: null }) => void;
    const p = new Promise<{ text: string; tokens: null }>((r) => (release = r));
    return { p, release };
  };

  it("describes the newest frame on-device, recording nothing", async () => {
    const t = setup({ rules: [] });
    await t.router.start();
    t.attach();
    const c = candidate("cam1", t.getNow());
    t.pipe.emit("frame-candidate", c);
    await t.flush();
    const before = t.router.stats.snapshot().log.length;
    await expect(t.router.describeScene()).resolves.toEqual({ sourceId: "cam1", sourceName: "cam1 cam", scene: "A mug on the counter" });
    expect(t.scene).toHaveBeenCalledTimes(1);
    expect(t.scene.mock.calls[0][0]).toMatchObject({ prompt: SCENE_PROMPT, jpeg: c.jpeg, timeoutMs: SCENE_TIMEOUT_MS });
    expect(t.device).not.toHaveBeenCalled();
    expect(t.cloudVision).not.toHaveBeenCalled();
    expect(t.router.stats.snapshot().log.length).toBe(before);
  });

  it("on a busy hub, waits for the running check, then goes before queued frames (fair turn)", async () => {
    const t = setup({ rules: VISUAL });
    await t.router.start();
    t.attach();
    const pipe2 = fakePipeline();
    t.router.attach({ source: fakeSource("cam2"), pipeline: pipe2.p });
    const h = hang();
    t.device.mockImplementationOnce(() => h.p);
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    pipe2.emit("frame-candidate", candidate("cam2", t.getNow()));
    await t.flush();
    expect(t.device).toHaveBeenCalledTimes(1);
    const order: string[] = [];
    t.scene.mockImplementationOnce(async () => {
      order.push("scene");
      return { text: JSON.stringify({ scene: "A busy kitchen" }), tokens: null };
    });
    const r = t.router.describeScene();
    await t.flush();
    expect(t.scene).not.toHaveBeenCalled(); // never on top of a running check
    t.device.mockImplementation(async () => {
      order.push("check");
      return { text: reply(false, false), tokens: null };
    });
    h.release({ text: reply(false, false), tokens: null });
    await t.flush();
    await expect(r).resolves.toMatchObject({ scene: "A busy kitchen" });
    expect(order).toEqual(["scene", "check"]);
  });

  it("a waiting scene gives up after SCENE_WAIT_MS, and when the router stops", async () => {
    const t = setup({ rules: VISUAL });
    await t.router.start();
    t.attach();
    const h = hang();
    t.device.mockImplementationOnce(() => h.p);
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    const r = t.router.describeScene();
    await t.flush();
    await t.advance(t.getNow() + SCENE_WAIT_MS + 1);
    await expect(r).resolves.toBeNull();
    const r2 = t.router.describeScene();
    await t.flush();
    t.router.stop();
    await expect(r2).resolves.toBeNull();
    expect(t.scene).not.toHaveBeenCalled();
  });

  it("a safety frame that arrives during the scene call goes next", async () => {
    const t = setup({ rules: [] });
    await t.router.start();
    t.attach();
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    t.router.setRules(VISUAL);
    const h = hang();
    t.scene.mockImplementationOnce(() => h.p);
    const r = t.router.describeScene();
    await t.flush();
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow() + 1000));
    await t.flush();
    expect(t.device).not.toHaveBeenCalled();
    h.release({ text: JSON.stringify({ scene: "A cat" }), tokens: null });
    await t.flush();
    await expect(r).resolves.toMatchObject({ scene: "A cat" });
    expect(t.device).toHaveBeenCalledTimes(1);
  });

  it("is null without Nano, with or without cloud vision consent", async () => {
    const t = setup({ avail: "unavailable", rules: [] });
    await t.router.start();
    t.attach();
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await expect(t.router.describeScene()).resolves.toBeNull();
    t.router.consent.give();
    await expect(t.router.describeScene()).resolves.toBeNull();
    expect(t.scene).not.toHaveBeenCalled();
    expect(t.cloudVision).not.toHaveBeenCalled();
  });

  it("reuses the scene for the same frame and asks again for a new one", async () => {
    const t = setup({ rules: [] });
    await t.router.start();
    t.attach();
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.router.describeScene();
    await expect(t.router.describeScene()).resolves.toMatchObject({ scene: "A mug on the counter" });
    expect(t.scene).toHaveBeenCalledTimes(1);
    t.setSceneReply(JSON.stringify({ scene: "A cat on the sofa" }));
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow() + 500));
    await expect(t.router.describeScene()).resolves.toMatchObject({ scene: "A cat on the sofa" });
    expect(t.scene).toHaveBeenCalledTimes(2);
  });

  it("skips a frame older than SCENE_FRESH_MS and a detached camera", async () => {
    const t = setup({ rules: [] });
    await t.router.start();
    const detach = t.attach();
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    t.setNow(t.getNow() + SCENE_FRESH_MS + 1);
    await expect(t.router.describeScene()).resolves.toBeNull();
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    detach();
    await expect(t.router.describeScene()).resolves.toBeNull();
    expect(t.scene).not.toHaveBeenCalled();
  });

  it("takes the cameras in turn", async () => {
    const t = setup({ rules: [] });
    await t.router.start();
    t.attach();
    const pipe2 = fakePipeline();
    t.router.attach({ source: fakeSource("cam2", "Hall"), pipeline: pipe2.p });
    const ids: (string | undefined)[] = [];
    for (let i = 0; i < 3; i++) {
      t.pipe.emit("frame-candidate", candidate("cam1", t.getNow() + i));
      pipe2.emit("frame-candidate", candidate("cam2", t.getNow() + i));
      ids.push((await t.router.describeScene())?.sourceId);
    }
    expect(ids).toEqual(["cam1", "cam2", "cam1"]);
  });

  it("is null when the runner fails or answers junk, and checks still run after", async () => {
    const t = setup({ rules: [] });
    await t.router.start();
    t.attach();
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    t.scene.mockRejectedValueOnce(new Error("nano crashed"));
    await expect(t.router.describeScene()).resolves.toBeNull();
    t.setSceneReply("junk");
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow() + 1));
    await expect(t.router.describeScene()).resolves.toBeNull();
    t.router.setRules(VISUAL);
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow() + 2));
    await t.flush();
    expect(t.device).toHaveBeenCalledTimes(1);
  });

  it("a timed-out scene call blocks new scene calls until Nano really answers", async () => {
    const t = setup({ rules: [] });
    await t.router.start();
    t.attach();
    const h = hang();
    t.scene.mockImplementationOnce(() => h.p);
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    const first = t.router.describeScene();
    await t.flush();
    await t.advance(t.getNow() + SCENE_TIMEOUT_MS + 1);
    await expect(first).resolves.toBeNull();
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow() + 6_000));
    await t.advance(t.getNow() + 6_000);
    await expect(t.router.describeScene()).resolves.toBeNull();
    expect(t.scene).toHaveBeenCalledTimes(1);
    h.release({ text: JSON.stringify({ scene: "late" }), tokens: null });
    await t.flush();
    await expect(t.router.describeScene()).resolves.toMatchObject({ scene: "A mug on the counter" });
    expect(t.scene).toHaveBeenCalledTimes(2);
  });

  it("with grab: describes a fresh frame every time, even with no recent pipeline frame", async () => {
    let n = 0;
    const grab = vi.fn(async (s: LiveSource) => jpeg(`grab-${s.id}-${++n}`));
    const t = setup({ rules: [], grab });
    await t.router.start();
    t.attach();
    t.setSceneReply(JSON.stringify({ scene: "A man at a desk" }));
    await expect(t.router.describeScene()).resolves.toMatchObject({ sourceId: "cam1", scene: "A man at a desk" });
    await expect(t.router.describeScene()).resolves.toMatchObject({ sourceId: "cam1" });
    expect(grab).toHaveBeenCalledTimes(2);
    expect(t.scene).toHaveBeenCalledTimes(2);
    expect((t.scene.mock.calls[1][0].jpeg as Blob)).not.toBe(t.scene.mock.calls[0][0].jpeg);
  });

  it("with grab: a safety check that starts during the grab runs first, then the scene", async () => {
    let releaseGrab!: (b: Blob) => void;
    const grab = vi.fn(() => new Promise<Blob>((r) => (releaseGrab = r)));
    const t = setup({ rules: [], grab });
    await t.router.start();
    t.attach();
    const r = t.router.describeScene();
    await t.flush();
    t.router.setRules(BUILTINS.filter((x) => x.modality === "visual"));
    const h = { release: (_: unknown) => {} };
    t.device.mockImplementationOnce(() => new Promise((res) => (h.release = res as (v: unknown) => void)));
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await t.flush();
    expect(t.device).toHaveBeenCalledTimes(1);
    releaseGrab(jpeg("g"));
    await t.flush();
    expect(t.scene).not.toHaveBeenCalled();
    h.release({ text: reply(false, false), tokens: null });
    await t.flush();
    await expect(r).resolves.toMatchObject({ scene: "A mug on the counter" });
    expect(t.scene).toHaveBeenCalledTimes(1);
  });

  it("with grab: a failed grab falls back to the newest pipeline frame", async () => {
    const grab = vi.fn(async () => {
      throw new Error("This camera has no picture yet.");
    });
    const t = setup({ rules: [], grab });
    await t.router.start();
    t.attach();
    const c = candidate("cam1", t.getNow());
    t.pipe.emit("frame-candidate", c);
    await expect(t.router.describeScene()).resolves.toMatchObject({ scene: "A mug on the counter" });
    expect(t.scene.mock.calls[0][0].jpeg).toBe(c.jpeg);
  });

  it("with grab: never grabs (reopens) a camera that is not live", async () => {
    const grab = vi.fn(async () => jpeg("g"));
    const t = setup({ rules: [], grab });
    await t.router.start();
    const ended = { ...fakeSource("cam9"), status: () => "ended" as const };
    const pipe9 = fakePipeline();
    t.router.attach({ source: ended, pipeline: pipe9.p });
    await expect(t.router.describeScene()).resolves.toBeNull();
    const c = candidate("cam9", t.getNow());
    pipe9.emit("frame-candidate", c);
    await expect(t.router.describeScene()).resolves.toMatchObject({ sourceId: "cam9" });
    expect(grab).not.toHaveBeenCalled();
    expect(t.scene.mock.calls[0][0].jpeg).toBe(c.jpeg);
  });

  it("with grab: skips sources without video", async () => {
    const grab = vi.fn(async () => jpeg("g"));
    const t = setup({ rules: [], grab });
    await t.router.start();
    t.router.attach({ source: fakeSource("mic1", "Nursery", ["audio"]), pipeline: fakePipeline().p });
    await expect(t.router.describeScene()).resolves.toBeNull();
    expect(grab).not.toHaveBeenCalled();
  });

  it("is null without a scene runner", async () => {
    const t = setup({ rules: [], noScene: true });
    await t.router.start();
    t.attach();
    t.pipe.emit("frame-candidate", candidate("cam1", t.getNow()));
    await expect(t.router.describeScene()).resolves.toBeNull();
  });
});
