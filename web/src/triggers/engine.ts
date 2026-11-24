import { LevelDetector, rmsDbfs, type LevelResult } from "./audioLevel";
import { BeepTracker, matchAlarmPattern } from "./beeps";
import { TRIGGER_DEFAULTS, type TriggerConfig } from "./defaults";
import { HeartbeatScheduler } from "./heartbeat";
import { MotionDetector } from "./motion";
import { encodeWav, PcmRing } from "./pcmRing";

export type AlarmPattern = "t3" | "t4" | null;

export type AudioEngineEvent = {
  /** "heartbeat" (P77): no audio event for `audioHeartbeatSec`; its clip is `activeClip(at)`. */
  reason: "spike" | "sustained" | "alarm-pattern" | "heartbeat";
  at: number;
  levelDbfs: number;
  floorDbfs: number;
  alarmPattern: AlarmPattern;
};

/** How long after a level event a completed beep pattern is still attached to it. */
const PATTERN_FOLLOWUP_MS = 6000;
/** Beep segments considered when matching a pattern. */
const PATTERN_LOOKBACK_MS = 6000;

type PendingClip = { at: number; resolve: (b: Blob) => void; reject: (e: Error) => void };

/**
 * All trigger logic for one source, fed with numbers only (no DOM, no timers).
 * Samplers in the browser feed it; tests feed it synthetic or decoded signals.
 */
export class TriggerEngine {
  private readonly cfg: TriggerConfig;
  private readonly motion: MotionDetector;
  private readonly heartbeat: HeartbeatScheduler;
  private readonly level: LevelDetector;
  private readonly beeps: BeepTracker;
  private readonly ring: PcmRing;
  private readonly windowLen: number;
  private carry = new Float32Array(0);
  private last: LevelResult | null = null;
  private lastLevelEvent: AudioEngineEvent | null = null;
  private lastPatternAt = -Infinity;
  private pending: PendingClip[] = [];
  private lastAudioEventAt: number | null = null;

  constructor(startAt: number, cfg: Partial<TriggerConfig> = {}) {
    this.cfg = { ...TRIGGER_DEFAULTS, ...cfg };
    this.motion = new MotionDetector(this.cfg);
    this.heartbeat = new HeartbeatScheduler(startAt, this.cfg);
    this.level = new LevelDetector(startAt, this.cfg);
    this.beeps = new BeepTracker(this.cfg);
    this.ring = new PcmRing(this.cfg.pcmRate, this.cfg.pcmRingSec);
    this.windowLen = Math.round((this.cfg.analysisWindowMs * this.cfg.pcmRate) / 1000);
  }

  // ---- video ----

  pushGrey(luma: Uint8Array, at: number): { fraction: number; candidate: "motion" | "heartbeat" | null } {
    const { fraction, fired } = this.motion.push(luma, at);
    if (fired) {
      this.heartbeat.noteActivity(at);
      this.heartbeat.noteEmitted(at);
      return { fraction, candidate: "motion" };
    }
    if (this.heartbeat.due(at)) {
      this.heartbeat.noteEmitted(at);
      return { fraction, candidate: "heartbeat" };
    }
    return { fraction, candidate: null };
  }

  forceHeartbeat(at: number): "heartbeat" {
    this.heartbeat.noteEmitted(at);
    return "heartbeat";
  }

  /** A rule matched on this source (P08): check more often for a while. */
  boost(at: number): void {
    this.heartbeat.noteActivity(at);
  }

  heartbeatInSec(at: number): number {
    return Math.max(0, Math.ceil((this.heartbeat.nextDueAt(at) - at) / 1000));
  }

  // ---- audio ----

  /** 16 kHz mono samples; `endAt` is the time (ms) of the last one. */
  pushPcm(samples: Float32Array, endAt: number): AudioEngineEvent[] {
    const rate = this.cfg.pcmRate;
    this.ring.push(samples, endAt);
    const buf = new Float32Array(this.carry.length + samples.length);
    buf.set(this.carry);
    buf.set(samples, this.carry.length);
    const events: AudioEngineEvent[] = [];
    let i = 0;
    for (; i + this.windowLen <= buf.length; i += this.windowLen) {
      const w = buf.subarray(i, i + this.windowLen);
      const at = endAt - ((buf.length - i - this.windowLen) * 1000) / rate;
      const ev = this.analyse(w, at) ?? this.heartbeatDue(at);
      if (ev) {
        this.lastAudioEventAt = at;
        events.push(ev);
      }
    }
    this.carry = buf.slice(i);
    this.settleClips();
    return events;
  }

  lastLevel(): LevelResult | null {
    return this.last;
  }

  /** WAV of [at − clipBeforeMs, at + clipAfterMs] (2 s + 3 s); resolves once the tail is in, rejects if it has left the ring. */
  clip(at: number): Promise<Blob> {
    return new Promise((resolve, reject) => {
      this.pending.push({ at, resolve, reject });
      this.settleClips();
    });
  }

  /** P77: WAV of the loudest 5 s (clip length) of the ring up to `at`, shorter early on; null with no audio. */
  activeClip(at: number): Blob | null {
    const w = this.activeWindow(at);
    return w ? encodeWav(w, this.cfg.pcmRate) : null;
  }

  private activeWindow(at: number): Float32Array | null {
    const { clipBeforeMs, clipAfterMs, pcmRate, pcmRingSec, analysisWindowMs } = this.cfg;
    // A little inside the ring, so rounding never reads a sample already overwritten.
    const held = this.ring.window(at - pcmRingSec * 1000 + 100, at);
    if (!held) return null;
    const len = Math.round(((clipBeforeMs + clipAfterMs) * pcmRate) / 1000);
    if (held.length <= len) return held;
    const sq = new Float64Array(held.length + 1);
    for (let i = 0; i < held.length; i++) sq[i + 1] = sq[i] + held[i] * held[i];
    const step = Math.max(1, Math.round((analysisWindowMs * pcmRate) / 1000));
    let best = 0;
    for (let s = 0; s + len <= held.length; s += step) if (sq[s + len] - sq[s] > sq[best + len] - sq[best]) best = s;
    return held.slice(best, best + len);
  }

  /** A heartbeat event when none fired for `audioHeartbeatSec`; the timer restarts even when the mic is silent. */
  private heartbeatDue(at: number): AudioEngineEvent | null {
    const c = this.cfg;
    this.lastAudioEventAt ??= at;
    if (at - this.lastAudioEventAt < c.audioHeartbeatSec * 1000) return null;
    this.lastAudioEventAt = at;
    const w = this.activeWindow(at);
    if (!w || rmsDbfs(w) < c.heartbeatSilenceDbfs) return null;
    const r = this.last;
    return { reason: "heartbeat", at, levelDbfs: r?.levelDbfs ?? rmsDbfs(w), floorDbfs: r?.floorDbfs ?? rmsDbfs(w), alarmPattern: null };
  }

  /** The source stopped: settle waiting clips with whatever audio is held. */
  dispose(): void {
    const { clipBeforeMs, clipAfterMs, pcmRate } = this.cfg;
    for (const p of this.pending) {
      const samples = this.ring.window(p.at - clipBeforeMs, Math.min(p.at + clipAfterMs, this.ring.latestAt ?? p.at));
      if (samples) p.resolve(encodeWav(samples, pcmRate));
      else p.reject(new Error("source stopped"));
    }
    this.pending = [];
  }

  private analyse(w: Float32Array, at: number): AudioEngineEvent | null {
    const c = this.cfg;
    const r = this.level.push(w, at);
    this.last = r;
    this.beeps.push(w, at, c.analysisWindowMs, c.pcmRate);
    const pattern = matchAlarmPattern(this.beeps.segments(at - PATTERN_LOOKBACK_MS), at);
    const base = { levelDbfs: r.levelDbfs, floorDbfs: r.floorDbfs };

    if (r.fired) {
      const ev: AudioEngineEvent = { reason: r.fired, at, ...base, alarmPattern: pattern };
      this.lastLevelEvent = ev;
      if (pattern) this.lastPatternAt = at;
      return ev;
    }
    if (pattern && at - this.lastPatternAt >= c.audioMinGapMs) {
      this.lastPatternAt = at;
      const prev = this.lastLevelEvent;
      // A pattern that completes shortly after a level event belongs to that event.
      const followup = prev && !prev.alarmPattern && at - prev.at <= PATTERN_FOLLOWUP_MS;
      return { reason: "alarm-pattern", at: followup ? prev.at : at, ...base, alarmPattern: pattern };
    }
    return null;
  }

  private settleClips(): void {
    const latest = this.ring.latestAt;
    if (latest === null) return;
    const { clipBeforeMs, clipAfterMs, pcmRate } = this.cfg;
    this.pending = this.pending.filter((p) => {
      if (latest < p.at + clipAfterMs) return true;
      const samples = this.ring.window(p.at - clipBeforeMs, p.at + clipAfterMs);
      if (samples) p.resolve(encodeWav(samples, pcmRate));
      else p.reject(new RangeError("clip expired"));
      return false;
    });
  }
}
