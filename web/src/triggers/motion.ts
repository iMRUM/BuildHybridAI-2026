import { TRIGGER_DEFAULTS, type TriggerConfig } from "./defaults";

/** RGBA pixels → luma (Rec. 601), one byte per pixel. */
export function toLuma(rgba: Uint8ClampedArray): Uint8Array {
  const out = new Uint8Array(rgba.length >> 2);
  for (let i = 0, p = 0; p < out.length; i += 4, p++) {
    out[p] = Math.round(0.299 * rgba[i] + 0.587 * rgba[i + 1] + 0.114 * rgba[i + 2]);
  }
  return out;
}

/** Share of pixels whose luma changed by more than `pixelDelta`. */
export function changedFraction(prev: Uint8Array, cur: Uint8Array, pixelDelta: number): number {
  if (prev.length !== cur.length) throw new RangeError("frame sizes differ");
  if (cur.length === 0) return 0;
  let changed = 0;
  for (let i = 0; i < cur.length; i++) if (Math.abs(cur[i] - prev[i]) > pixelDelta) changed++;
  return changed / cur.length;
}

type MotionConfig = Pick<TriggerConfig, "motionPixelDelta" | "motionFraction" | "motionMinGapMs">;

/** Frame differencing with a minimum gap between fires. */
export class MotionDetector {
  private prev: Uint8Array | null = null;
  private lastFireAt = -Infinity;
  private readonly cfg: MotionConfig;

  constructor(cfg: Partial<MotionConfig> = {}) {
    this.cfg = { ...TRIGGER_DEFAULTS, ...cfg };
  }

  push(luma: Uint8Array, at: number): { fraction: number; fired: boolean } {
    const prev = this.prev;
    this.prev = luma;
    if (!prev || prev.length !== luma.length) return { fraction: 0, fired: false };
    const fraction = changedFraction(prev, luma, this.cfg.motionPixelDelta);
    const fired = fraction >= this.cfg.motionFraction && at - this.lastFireAt >= this.cfg.motionMinGapMs;
    if (fired) this.lastFireAt = at;
    return { fraction, fired };
  }

  reset(): void {
    this.prev = null;
    this.lastFireAt = -Infinity;
  }
}
