import type { LiveSource, LiveSourceStatus } from "../sources/types";
import { startAudioSampler, type AudioSampler } from "./audioSampler";
import { TRIGGER_DEFAULTS, type TriggerConfig } from "./defaults";
import { TriggerEngine, type AlarmPattern } from "./engine";
import { FrameRing } from "./frameRing";
import { startVideoSampler, type VideoSampler } from "./videoSampler";

export type { AudioSampler, VideoSampler };

export type FrameCandidate = {
  sourceId: string;
  sourceName: string;
  room: string;
  reason: "motion" | "heartbeat";
  at: number; // ms epoch
  jpeg: Blob; // freshly encoded at emit time
  changedFraction: number | null;
  /** Up to 5 most recent ring frames, oldest first, including this one. */
  recentFrames(): Blob[];
};

export type AudioTriggerEvent = {
  sourceId: string;
  sourceName: string;
  room: string;
  /** "heartbeat" (P77): no audio event for `audioHeartbeatSec`; the router asks only custom audio rules. */
  reason: "spike" | "sustained" | "alarm-pattern" | "heartbeat";
  at: number;
  levelDbfs: number;
  floorDbfs: number;
  alarmPattern: AlarmPattern;
  /**
   * WAV of [at − 2 s, at + 3 s]; resolves once the tail is captured, rejects ("clip expired") if asked for more than ~10 s after the trigger.
   * A heartbeat's clip is the loudest 5 s the ring held at `at`, resolved at once.
   */
  clip(): Promise<Blob>;
  /** The camera frame nearest the sound, captured at emit time; null for a source without video (P24). */
  frame: Blob | null;
};

export type PipelineEvents = {
  "frame-candidate": FrameCandidate;
  "audio-event": AudioTriggerEvent;
  "motion-score": { fraction: number; at: number; heartbeatInSec: number };
  level: { levelDbfs: number; floorDbfs: number; at: number };
  status: { status: LiveSourceStatus; error?: string };
};

export type Pipeline = {
  on<K extends keyof PipelineEvents>(type: K, cb: (e: PipelineEvents[K]) => void): () => void;
  /** A rule matched on this source (P08): heartbeat runs at the active rate for a while. */
  boost(): void;
  forceHeartbeat(): Promise<void>;
  stats(): { candidates: number; audioEvents: number; throttled: boolean };
  stop(): void;
};

export type PipelineOptions = {
  config?: Partial<TriggerConfig>;
  samplers?: {
    video?: (s: MediaStream) => VideoSampler;
    audio?: (s: MediaStream) => Promise<AudioSampler>;
  };
  now?: () => number;
};

/** Wires one live source to samplers and its trigger engine. The only place they meet. */
export async function startPipeline(source: LiveSource, opts: PipelineOptions = {}): Promise<Pipeline> {
  const cfg = { ...TRIGGER_DEFAULTS, ...opts.config };
  const now = opts.now ?? Date.now;
  const listeners = new Map<keyof PipelineEvents, Set<(e: never) => void>>();
  const emit = <K extends keyof PipelineEvents>(type: K, e: PipelineEvents[K]) => {
    if (stopped && type !== "status") return;
    listeners.get(type)?.forEach((cb) => (cb as (e: PipelineEvents[K]) => void)(e));
  };

  let stopped = false;
  let candidates = 0;
  let audioEvents = 0;
  const engine = new TriggerEngine(now(), cfg);
  const ring = new FrameRing(cfg.frameRingMax, cfg.frameRingSec * 1000);
  const base = { sourceId: source.id, sourceName: source.name, room: source.room };

  const stream = await source.start();
  let video: VideoSampler | null = null;
  let audio: AudioSampler | null = null;
  try {
    if (source.modalities.includes("video")) video = (opts.samplers?.video ?? ((s) => startVideoSampler(s, cfg)))(stream);
    // A source can promise audio and deliver none (an AAC camera relayed over WebRTC): run video alone.
    const noAudioTrack = typeof stream.getAudioTracks === "function" && stream.getAudioTracks().length === 0;
    // With nothing else to check, running on would look live while checking nothing.
    if (noAudioTrack && !video && source.modalities.includes("audio")) throw new Error("No sound came through from this stream, so it can't be checked.");
    if (source.modalities.includes("audio") && !noAudioTrack) audio = await (opts.samplers?.audio ?? startAudioSampler)(stream);
  } catch (e) {
    video?.stop();
    source.stop();
    throw e;
  }

  const emitCandidate = async (reason: "motion" | "heartbeat", at: number, fraction: number | null) => {
    if (!video) return;
    const jpeg = await video.encodeJpeg();
    if (stopped) return;
    ring.push(jpeg, at);
    candidates++;
    emit("frame-candidate", {
      ...base,
      reason,
      at,
      jpeg,
      changedFraction: fraction,
      recentFrames: () => ring.recent(cfg.recentFramesMax, at),
    });
  };

  let greyCount = 0;
  video?.onGrey((luma, at) => {
    if (stopped) return;
    const r = engine.pushGrey(luma, at);
    emit("motion-score", { fraction: r.fraction, at, heartbeatInSec: engine.heartbeatInSec(at) });
    if (r.candidate) {
      void emitCandidate(r.candidate, at, r.candidate === "motion" ? r.fraction : null).catch(() => {});
    } else if (++greyCount % Math.max(1, Math.round(cfg.greyFps)) === 0) {
      // One ring frame per second, for cloud confirmation.
      void video.encodeJpeg().then((j) => !stopped && ring.push(j, at), () => {});
    }
  });

  audio?.onPcm((samples, endAt) => {
    if (stopped) return;
    const events = engine.pushPcm(samples, endAt);
    const lvl = engine.lastLevel();
    if (lvl) emit("level", { levelDbfs: lvl.levelDbfs, floorDbfs: lvl.floorDbfs, at: endAt });
    for (const ev of events) {
      audioEvents++;
      // A heartbeat's clip is taken now (the ring moves on); a level event's waits for its tail.
      const held = ev.reason === "heartbeat" ? engine.activeClip(ev.at) : null;
      const clip = ev.reason === "heartbeat" ? () => (held ? Promise.resolve(held) : Promise.reject(new Error("no audio"))) : () => engine.clip(ev.at);
      emit("audio-event", { ...base, ...ev, clip, frame: video ? ring.nearest(ev.at) : null });
    }
  });

  const shutdown = () => {
    video?.stop();
    audio?.stop();
    engine.dispose(); // settle clips still waiting for their tail
  };

  const unsubscribe = source.onStatus((status, error) => {
    emit("status", { status, error });
    if ((status === "ended" || status === "error") && !stopped) {
      stopped = true;
      unsubscribe();
      shutdown();
    }
  });

  return {
    on(type, cb) {
      if (!listeners.has(type)) listeners.set(type, new Set());
      listeners.get(type)!.add(cb as (e: never) => void);
      return () => listeners.get(type)!.delete(cb as (e: never) => void);
    },
    boost: () => engine.boost(now()),
    async forceHeartbeat() {
      const at = now();
      await emitCandidate(engine.forceHeartbeat(at), at, null);
    },
    stats: () => ({ candidates, audioEvents, throttled: typeof document !== "undefined" && document.hidden }),
    stop() {
      if (stopped) return;
      stopped = true;
      unsubscribe();
      shutdown();
    },
  };
}
