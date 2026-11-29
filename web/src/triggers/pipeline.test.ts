import { describe, expect, it, vi } from "vitest";
import type { LiveSource, LiveSourceStatus } from "../sources/types";
import type { AudioSampler, VideoSampler } from "./pipeline";
import { startPipeline, type AudioTriggerEvent, type FrameCandidate } from "./pipeline";
import { concat, mix, noise, RATE, silence, tone } from "./testSignals";

function fakeSource() {
  let statusCb: ((s: LiveSourceStatus) => void) | null = null;
  const src = {
    id: "s1",
    name: "Kitchen cam",
    room: "Kitchen",
    kind: "local",
    modalities: ["video", "audio"],
    status: () => "live",
    start: vi.fn(async () => ({}) as MediaStream),
    stop: vi.fn(),
    onStatus: (cb: (s: LiveSourceStatus) => void) => {
      statusCb = cb;
      return () => (statusCb = null);
    },
  } as unknown as LiveSource;
  return { src, setStatus: (s: LiveSourceStatus) => statusCb?.(s), listening: () => statusCb !== null };
}

function fakeSamplers() {
  let grey: ((l: Uint8Array, at: number) => void) | null = null;
  let pcm: ((s: Float32Array, at: number) => void) | null = null;
  let jpegs = 0;
  const video: VideoSampler = {
    onGrey: (cb) => (grey = cb),
    encodeJpeg: async () => new Blob([`jpeg${++jpegs}`], { type: "image/jpeg" }),
    stop: vi.fn(),
  };
  const audio: AudioSampler = { onPcm: (cb) => (pcm = cb), stop: vi.fn() };
  return {
    video,
    audio,
    emitGrey: (l: Uint8Array, at: number) => grey?.(l, at),
    emitPcm(sig: Float32Array, startAt: number) {
      const n = RATE / 50;
      for (let i = 0; i < sig.length; i += n) {
        const c = sig.subarray(i, Math.min(sig.length, i + n));
        pcm?.(c, startAt + ((i + c.length) * 1000) / RATE);
      }
    },
  };
}

const flat = () => new Uint8Array(160 * 90).fill(100);
const block = () => {
  const f = flat();
  f.fill(220, 0, 2000);
  return f;
};
const flush = () => new Promise((r) => setTimeout(r, 0));

describe("a source that promised audio but delivered none (P86: AAC camera over WebRTC)", () => {
  it("starts with video only instead of failing on the audio sampler", async () => {
    const { src } = fakeSource();
    (src.start as ReturnType<typeof vi.fn>).mockResolvedValue({ getAudioTracks: () => [], getVideoTracks: () => [{}] } as unknown as MediaStream);
    const fx = fakeSamplers();
    const audio = vi.fn(async () => {
      throw new Error("Failed to execute 'createMediaStreamSource' on 'AudioContext': MediaStream has no audio track");
    });
    const p = await startPipeline(src, { samplers: { video: () => fx.video, audio }, now: () => 0 });
    expect(audio).not.toHaveBeenCalled();
    expect(src.stop).not.toHaveBeenCalled();
    p.stop();
  });

  it("an audio-only source with no audio track fails plainly instead of running with no checks", async () => {
    const { src } = fakeSource();
    (src as { modalities: string[] }).modalities = ["audio"];
    (src.start as ReturnType<typeof vi.fn>).mockResolvedValue({ getAudioTracks: () => [], getVideoTracks: () => [] } as unknown as MediaStream);
    const audio = vi.fn();
    await expect(startPipeline(src, { samplers: { audio }, now: () => 0 })).rejects.toThrow(
      "No sound came through from this stream, so it can't be checked.",
    );
    expect(audio).not.toHaveBeenCalled();
    expect(src.stop).toHaveBeenCalled();
  });
});

async function setup() {
  const { src, setStatus } = fakeSource();
  const fx = fakeSamplers();
  const p = await startPipeline(src, {
    samplers: { video: () => fx.video, audio: async () => fx.audio },
    now: () => 0,
  });
  const frames: FrameCandidate[] = [];
  const audio: AudioTriggerEvent[] = [];
  const statuses: string[] = [];
  p.on("frame-candidate", (e) => frames.push(e));
  p.on("audio-event", (e) => audio.push(e));
  p.on("status", (e) => statuses.push(e.status));
  return { p, fx, frames, audio, statuses, setStatus };
}

describe("startPipeline", () => {
  it("emits a motion candidate with a fresh JPEG and recent frames", async () => {
    const { fx, frames } = await setup();
    fx.emitGrey(flat(), 0);
    fx.emitGrey(block(), 333);
    await flush();
    expect(frames).toHaveLength(1);
    expect(frames[0]).toMatchObject({ sourceId: "s1", sourceName: "Kitchen cam", room: "Kitchen", reason: "motion", at: 333 });
    expect(frames[0].jpeg.type).toBe("image/jpeg");
    expect(frames[0].recentFrames().length).toBeGreaterThanOrEqual(1);
  });

  it("emits a T3-hinted audio event whose clip arrives after the tail", async () => {
    const { fx, audio } = await setup();
    const beep = () => tone(3100, 0.5, 0.3);
    const t3 = concat(beep(), silence(0.5), beep(), silence(0.5), beep(), silence(2));
    fx.emitPcm(concat(noise(4, 0.002, 1), mix(t3, noise(t3.length / RATE, 0.002, 2))), 0);
    const hinted = audio.find((e) => e.alarmPattern === "t3");
    expect(hinted).toBeDefined();
    const clip = await audio[0].clip();
    expect(clip.type).toBe("audio/wav");
  });

  it("a heartbeat audio event's clip is the held audio, without waiting for a tail (P77)", async () => {
    const { src } = fakeSource();
    const fx = fakeSamplers();
    const p = await startPipeline(src, { samplers: { video: () => fx.video, audio: async () => fx.audio }, now: () => 0, config: { audioHeartbeatSec: 5 } });
    const audio: AudioTriggerEvent[] = [];
    p.on("audio-event", (e) => audio.push(e));
    fx.emitPcm(noise(5.5, 0.05, 1), 0);
    const hb = audio.find((e) => e.reason === "heartbeat");
    expect(hb).toBeDefined();
    const clip = await Promise.race([hb!.clip(), new Promise<null>((r) => setTimeout(() => r(null), 50))]);
    expect(clip?.type).toBe("audio/wav");
  });

  it("an audio event carries the ring frame nearest the sound", async () => {
    const { fx, audio } = await setup();
    fx.emitGrey(flat(), 0);
    fx.emitGrey(block(), 333);
    await flush();
    fx.emitPcm(concat(noise(4, 0.002, 1), tone(1000, 1, 0.3)), 0);
    expect(audio.length).toBeGreaterThan(0);
    expect(audio[0].frame).toBeInstanceOf(Blob);
    expect(audio[0].frame!.type).toBe("image/jpeg");
  });

  it("an audio-only source's audio event has no frame", async () => {
    const { src } = fakeSource();
    (src as { modalities: string[] }).modalities = ["audio"];
    const fx = fakeSamplers();
    const p = await startPipeline(src, { samplers: { audio: async () => fx.audio }, now: () => 0 });
    const audio: AudioTriggerEvent[] = [];
    p.on("audio-event", (e) => audio.push(e));
    fx.emitPcm(concat(noise(4, 0.002, 1), tone(1000, 1, 0.3)), 0);
    expect(audio.length).toBeGreaterThan(0);
    expect(audio[0].frame).toBeNull();
  });

  it("forceHeartbeat emits a heartbeat candidate", async () => {
    const { p, frames } = await setup();
    await p.forceHeartbeat();
    expect(frames.map((f) => f.reason)).toEqual(["heartbeat"]);
  });

  it("stops the samplers and reports when the source ends", async () => {
    const { fx, statuses, setStatus } = await setup();
    expect(() => setStatus("ended")).not.toThrow();
    expect(fx.video.stop).toHaveBeenCalled();
    expect(fx.audio.stop).toHaveBeenCalled();
    expect(statuses).toContain("ended");
  });

  it("emits nothing after stop()", async () => {
    const { p, fx, frames } = await setup();
    p.stop();
    fx.emitGrey(flat(), 0);
    fx.emitGrey(block(), 333);
    await flush();
    expect(frames).toEqual([]);
  });
});

describe("startPipeline failure paths (review fixes)", () => {
  it("cleans up the video sampler and the source when the audio sampler fails", async () => {
    const { src } = fakeSource();
    const fx = fakeSamplers();
    await expect(
      startPipeline(src, {
        samplers: { video: () => fx.video, audio: async () => Promise.reject(new Error("worklet failed")) },
        now: () => 0,
      }),
    ).rejects.toThrow("worklet failed");
    expect(fx.video.stop).toHaveBeenCalled();
    expect(src.stop).toHaveBeenCalled();
  });

  it("unsubscribes from the source and settles waiting clips when it ends", async () => {
    const { src, setStatus, listening } = fakeSource();
    const fx = fakeSamplers();
    const p = await startPipeline(src, { samplers: { video: () => fx.video, audio: async () => fx.audio }, now: () => 0 });
    const audio: AudioTriggerEvent[] = [];
    p.on("audio-event", (e) => audio.push(e));
    fx.emitPcm(concat(noise(4, 0.002, 1), tone(800, 0.1, 0.5)), 0);
    const clip = audio[0].clip();
    setStatus("ended");
    expect(listening()).toBe(false);
    await expect(clip).resolves.toBeInstanceOf(Blob);
  });
});
