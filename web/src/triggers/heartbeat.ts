import { TRIGGER_DEFAULTS, type TriggerConfig } from "./defaults";

type HeartbeatConfig = Pick<TriggerConfig, "heartbeatQuietSec" | "heartbeatActiveSec" | "activeWindowSec">;

/**
 * A check every N seconds even without motion (spec §5.1): `heartbeatActiveSec`
 * while there was recent activity (motion or a P08 boost), else `heartbeatQuietSec`.
 * Any emitted candidate resets the timer.
 */
export class HeartbeatScheduler {
  private lastEmitAt: number;
  private lastActivityAt = -Infinity;
  private readonly cfg: HeartbeatConfig;

  constructor(startAt: number, cfg: Partial<HeartbeatConfig> = {}) {
    this.lastEmitAt = startAt;
    this.cfg = { ...TRIGGER_DEFAULTS, ...cfg };
  }

  noteActivity(at: number): void {
    this.lastActivityAt = Math.max(this.lastActivityAt, at);
  }

  noteEmitted(at: number): void {
    this.lastEmitAt = at;
  }

  nextDueAt(at: number): number {
    const active = at - this.lastActivityAt <= this.cfg.activeWindowSec * 1000;
    const sec = active ? this.cfg.heartbeatActiveSec : this.cfg.heartbeatQuietSec;
    return this.lastEmitAt + sec * 1000;
  }

  due(at: number): boolean {
    return at >= this.nextDueAt(at);
  }
}
