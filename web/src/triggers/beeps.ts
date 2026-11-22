import { rmsDbfs } from "./audioLevel";
import { TRIGGER_DEFAULTS, type TriggerConfig } from "./defaults";

export const ALARM_BAND_HZ = { lo: 2700, hi: 3600 } as const;
const MIN_BEEP_DBFS = -60;
const MAX_BEEP_MS = 1500; // longer than this is a continuous tone (kettle), never a beep
const KEEP_MS = 10_000;
/** A beep must be within this many dB of the loudest in-band window of the last PEAK_MS (echo tails are not beeps). */
const BEEP_BELOW_PEAK_DB = 15;
const PEAK_MS = 1500;

/** Goertzel power of DFT bin k over the window. */
function goertzel(x: Float32Array, k: number): number {
  const w = (2 * Math.PI * k) / x.length;
  const coeff = 2 * Math.cos(w);
  let s1 = 0;
  let s2 = 0;
  for (let i = 0; i < x.length; i++) {
    const s0 = x[i] + coeff * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  return s1 * s1 + s2 * s2 - coeff * s1 * s2;
}

/**
 * Share of the window's energy in the smoke/CO alarm band. Every DFT bin in the
 * band is summed (bin spacing = rate / N), so a tone anywhere in it counts.
 */
export function bandRatio(window: Float32Array, rate: number, band = ALARM_BAND_HZ): number {
  const n = window.length;
  if (n === 0) return 0;
  let total = 0;
  for (let i = 0; i < n; i++) total += window[i] * window[i];
  if (total === 0) return 0;
  const df = rate / n;
  let inBand = 0;
  for (let k = Math.ceil(band.lo / df); k <= Math.floor(band.hi / df) && k < n / 2; k++) inBand += goertzel(window, k);
  // Parseval: sum over all bins of |X_k|² = N·Σx², and a real tone splits between k and N−k.
  return Math.min(1, Math.max(0, (2 * inBand) / (n * total)));
}

export type BeepSegment = { start: number; end: number };

/** Turns per-window band ratios into beep segments (ms times). Keeps the last 10 s. */
export class BeepTracker {
  private readonly ratio: number;
  private closed: BeepSegment[] = [];
  private open: BeepSegment | null = null;
  private peaks: { at: number; db: number }[] = [];

  constructor(cfg: Partial<Pick<TriggerConfig, "beepBandRatio">> = {}) {
    this.ratio = cfg.beepBandRatio ?? TRIGGER_DEFAULTS.beepBandRatio;
  }

  /** `at` is the time (ms) at the end of the window. */
  push(window: Float32Array, at: number, windowMs: number, rate: number): void {
    const db = rmsDbfs(window);
    const inBand = db > MIN_BEEP_DBFS && bandRatio(window, rate) >= this.ratio;
    this.peaks = this.peaks.filter((p) => p.at > at - PEAK_MS);
    if (inBand) this.peaks.push({ at, db });
    const peak = Math.max(...this.peaks.map((p) => p.db));
    const on = inBand && db >= peak - BEEP_BELOW_PEAK_DB;
    if (on) {
      if (this.open) this.open.end = at;
      else this.open = { start: at - windowMs, end: at };
    } else if (this.open) {
      if (this.open.end - this.open.start <= MAX_BEEP_MS) this.closed.push(this.open);
      this.open = null;
    }
    this.closed = this.closed.filter((s) => s.end >= at - KEEP_MS);
  }

  /** Finished beeps that end at or after `sinceAt`. */
  segments(sinceAt: number): BeepSegment[] {
    return this.closed.filter((s) => s.end >= sinceAt);
  }
}

type Pattern = { beeps: number; on: [number, number]; gap: [number, number]; pauseMs: number };

/**
 * NFPA 72 temporal patterns: T3 smoke (0.5 s on/off ×3, 1.5 s off), T4 CO (0.1 s ×4, 5 s off).
 * T3 is tuned to the real recordings (tools/harness/clips/audio): echo shortens
 * the measured gaps to ~0.2 s, and a looped clip has no trailing pause, so T3
 * accepts gaps of 150–750 ms and does not require the pause. Beeps of up to 1000 ms
 * count (P47: in noise a beep runs into its echo tail); MAX_BEEP_MS still drops tones.
 */
export const ALARM_PATTERNS: Record<"t3" | "t4", Pattern> = {
  t3: { beeps: 3, on: [350, 1000], gap: [150, 750], pauseMs: 0 },
  t4: { beeps: 4, on: [50, 250], gap: [50, 250], pauseMs: 2000 },
};

const within = (v: number, [lo, hi]: [number, number]) => v >= lo && v <= hi;

function matches(segs: BeepSegment[], nowAt: number, p: Pattern): boolean {
  for (let i = 0; i + p.beeps <= segs.length; i++) {
    let ok = true;
    for (let j = i; j < i + p.beeps && ok; j++) {
      ok = within(segs[j].end - segs[j].start, p.on) && (j === i || within(segs[j].start - segs[j - 1].end, p.gap));
    }
    if (!ok) continue;
    const last = segs[i + p.beeps - 1];
    const next = segs[i + p.beeps];
    const quiet = next ? next.start - last.end : nowAt - last.end;
    if (quiet >= p.pauseMs) return true;
  }
  return false;
}

export function matchAlarmPattern(segs: BeepSegment[], nowAt: number): "t3" | "t4" | null {
  if (matches(segs, nowAt, ALARM_PATTERNS.t3)) return "t3";
  if (matches(segs, nowAt, ALARM_PATTERNS.t4)) return "t4";
  return null;
}

/** Beep segments considered when matching (same as the engine's lookback). */
const DETECT_LOOKBACK_MS = 6000;

/**
 * The first alarm pattern anywhere in a whole buffer (a harness clip, a test signal).
 * Same detector as the live engine; a beep still sounding at the end is closed by
 * one silent window, so a pattern ending on the last sample counts.
 */
export function detectAlarmPattern(pcm: Float32Array, rate: number, windowMs = 50): "t3" | "t4" | null {
  const n = Math.round((windowMs * rate) / 1000);
  if (n === 0 || pcm.length < n) return null;
  const t = new BeepTracker();
  const check = (at: number) => matchAlarmPattern(t.segments(at - DETECT_LOOKBACK_MS), at);
  let at = 0;
  for (let i = 0; i + n <= pcm.length; i += n) {
    at = ((i + n) * 1000) / rate;
    t.push(pcm.subarray(i, i + n), at, windowMs, rate);
    const found = check(at);
    if (found) return found;
  }
  at += windowMs;
  t.push(new Float32Array(n), at, windowMs, rate);
  return check(at);
}
