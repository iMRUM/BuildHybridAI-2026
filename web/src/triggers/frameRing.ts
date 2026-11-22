import { TRIGGER_DEFAULTS } from "./defaults";

/** The last few JPEG frames of one camera, for cloud confirmation (3–5 frames, P06). */
export class FrameRing {
  private frames: { jpeg: Blob; at: number }[] = [];

  constructor(
    private readonly max: number = TRIGGER_DEFAULTS.frameRingMax,
    private readonly maxAgeMs: number = TRIGGER_DEFAULTS.frameRingSec * 1000,
  ) {}

  push(jpeg: Blob, at: number): void {
    this.frames.push({ jpeg, at });
    this.frames = this.frames.filter((f) => f.at >= at - this.maxAgeMs).slice(-this.max);
  }

  /** Up to `n` most recent frames at or before `upToAt`, oldest first. */
  recent(n: number, upToAt = Infinity): Blob[] {
    return this.frames
      .filter((f) => f.at <= upToAt)
      .slice(-n)
      .map((f) => f.jpeg);
  }

  /**
   * The frame closest to `at` (ties go to the earlier one), or null when the ring is empty
   * or the closest frame is more than the ring's max age away (a stalled camera).
   */
  nearest(at: number): Blob | null {
    let best: { jpeg: Blob; at: number } | null = null;
    for (const f of this.frames) if (!best || Math.abs(f.at - at) < Math.abs(best.at - at)) best = f;
    return best && Math.abs(best.at - at) <= this.maxAgeMs ? best.jpeg : null;
  }
}
