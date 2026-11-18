import { TRIGGER_DEFAULTS, type TriggerConfig } from "./defaults";

const SILENCE_DB = -120;

export function rmsDbfs(window: Float32Array): number {
  if (window.length === 0) return SILENCE_DB;
  let sum = 0;
  for (let i = 0; i < window.length; i++) sum += window[i] * window[i];
  const rms = Math.sqrt(sum / window.length);
  return rms > 0 ? Math.max(SILENCE_DB, 20 * Math.log10(rms)) : SILENCE_DB;
}

export type LevelResult = { levelDbfs: number; floorDbfs: number; fired: "spike" | "sustained" | null };

/**
 * Loudness trigger (spec §5.5): an adaptive noise floor, spikes well above it,
 * and sound held above it for `sustainSec`. At most one fire per `audioMinGapMs`;
 * a sound that keeps going re-reports after the gap until the floor catches up.
 */
export class LevelDetector {
  private readonly cfg: TriggerConfig;
  private floor: number | null = null;
  private lastAt: number | null = null;
  private lastFireAt = -Infinity;
  private runStartAt: number | null = null;
  private lastLoudAt = -Infinity;

  constructor(
    private readonly startAt: number,
    cfg: Partial<TriggerConfig> = {},
  ) {
    this.cfg = { ...TRIGGER_DEFAULTS, ...cfg };
  }

  /** `at` is the time (ms) at the end of the window. */
  push(window: Float32Array, at: number): LevelResult {
    const c = this.cfg;
    const level = rmsDbfs(window);
    const dtMs = this.lastAt === null ? c.analysisWindowMs : Math.max(1, at - this.lastAt);
    this.lastAt = at;

    if (this.floor === null) this.floor = level;
    const floor = this.floor; // compare against the floor before this window moves it

    // Sustained run: above floor + sustainDb, short dips tolerated.
    if (level >= floor + c.sustainDb) {
      if (this.runStartAt === null || at - this.lastLoudAt > c.sustainGapToleranceMs) this.runStartAt = at - dtMs;
      this.lastLoudAt = at;
    } else if (at - this.lastLoudAt > c.sustainGapToleranceMs) {
      this.runStartAt = null;
    }

    const tau = (level < floor ? c.floorDownTauSec : c.floorUpTauSec) * 1000;
    this.floor = floor + (level - floor) * (1 - Math.exp(-dtMs / tau));

    let fired: LevelResult["fired"] = null;
    const warm = at - this.startAt >= c.warmupSec * 1000;
    if (warm && at - this.lastFireAt >= c.audioMinGapMs) {
      const sustained = this.runStartAt !== null && at - this.runStartAt >= c.sustainSec * 1000;
      if (sustained) fired = "sustained";
      else if (level >= floor + c.spikeDb && level >= c.minLevelDbfs) fired = "spike";
      if (fired) this.lastFireAt = at;
    }
    return { levelDbfs: level, floorDbfs: floor, fired };
  }
}
