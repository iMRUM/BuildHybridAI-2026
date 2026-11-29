// Hard caps on cloud use (spec §5.3) and the cloud-vision consent, kept per hub browser.

export type KV = { get(k: string): string | null; set(k: string, v: string): void; remove(k: string): void };

/** localStorage, never throwing: a blocked store behaves as empty and ignores writes. */
export function browserKV(): KV {
  return {
    get(k) {
      try {
        return localStorage.getItem(k);
      } catch {
        return null;
      }
    },
    set(k, v) {
      try {
        localStorage.setItem(k, v);
      } catch {
        /* ignored */
      }
    },
    remove(k) {
      try {
        localStorage.removeItem(k);
      } catch {
        /* ignored */
      }
    },
  };
}

export const VISION_INTERVAL_MS = 10_000;
export const DAILY_CLOUD_FRAMES = 300;
export const DAILY_CLOUD_CALLS = 500;

/** Daily limits per browser and the cloud kill switch (P50); Remote Config sets them via loadCloudConfig. */
export type CapLimits = { dailyCalls: number; dailyFrames: number; enabled: boolean };
export const DEFAULT_CAP_LIMITS: CapLimits = { dailyCalls: DAILY_CLOUD_CALLS, dailyFrames: DAILY_CLOUD_FRAMES, enabled: true };
let limits: CapLimits = DEFAULT_CAP_LIMITS;
export function setCapLimits(l: CapLimits): void {
  limits = { ...l };
}
export function capLimits(): CapLimits {
  return { ...limits };
}

/** Why cloud calls are not being made (P58): the daily limit, or the owner's kill switch. */
export type CloudStop = "limit" | "paused";

/** The decision-log reason for each stop; the hub tiles read these. */
export const STOP_REASON: Record<CloudStop, string> = { limit: "daily cloud cap", paused: "cloud paused" };

const STOP_MESSAGE: Record<CloudStop, string> = {
  limit: "Daily cloud limit reached on this laptop. It resets at midnight.",
  paused: "Cloud AI is paused by the owner.",
};

/** Why the cloud is stopped now, or null when calls are allowed. A pause wins over the limit. */
export function cloudStop(caps: { canCall(atMs: number): boolean }, atMs: number): CloudStop | null {
  if (!limits.enabled) return "paused";
  return caps.canCall(atMs) ? null : "limit";
}

export class CapReachedError extends Error {
  constructor(readonly kind: CloudStop = "limit") {
    super(STOP_MESSAGE[kind]);
    this.name = "CapReachedError";
  }
}

/** Runs one cloud call if the daily cap allows it (counting it); otherwise rejects with CapReachedError. */
export async function guardCall<T>(
  caps: { tryCall(atMs: number): boolean; canCall(atMs: number): boolean },
  now: () => number,
  fn: () => Promise<T>,
): Promise<T> {
  const at = now();
  if (!caps.tryCall(at)) throw new CapReachedError(cloudStop(caps, at) ?? "limit");
  return fn();
}
const CAPS_KEY = "hearthguard.cloudCaps";
const CONSENT_KEY = "hearthguard.cloudVision";

export function localDay(atMs: number): string {
  const d = new Date(atMs);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

type Counts = { day: string; frames: number; calls: number };

export class CloudCaps {
  private lastVision = new Map<string, number>();

  constructor(private readonly kv: KV) {}

  private load(atMs: number): Counts {
    const day = localDay(atMs);
    try {
      const raw = JSON.parse(this.kv.get(CAPS_KEY) ?? "null") as Partial<Counts> | null;
      if (raw && raw.day === day && Number.isInteger(raw.frames) && Number.isInteger(raw.calls))
        return { day, frames: raw.frames as number, calls: raw.calls as number };
    } catch {
      /* corrupt: start fresh */
    }
    return { day, frames: 0, calls: 0 };
  }

  private save(c: Counts): void {
    this.kv.set(CAPS_KEY, JSON.stringify(c));
  }

  tryVisionFrame(sourceId: string, atMs: number): boolean {
    const last = this.lastVision.get(sourceId);
    if (last !== undefined && atMs - last < VISION_INTERVAL_MS) return false;
    const c = this.load(atMs);
    if (!limits.enabled || c.frames >= limits.dailyFrames || c.calls >= limits.dailyCalls) return false;
    this.lastVision.set(sourceId, atMs);
    this.save({ ...c, frames: c.frames + 1, calls: c.calls + 1 });
    return true;
  }

  /** P79: when this camera last sent a cloud-vision frame (this session); undefined if never. */
  lastVisionAt(sourceId: string): number | undefined {
    return this.lastVision.get(sourceId);
  }

  /**
   * Why cloud vision is refused today (P58): paused, or a daily frame/call limit reached.
   * Null when only the per-camera interval held a frame back, which is not a stop.
   */
  visionStop(atMs: number): CloudStop | null {
    if (!limits.enabled) return "paused";
    const c = this.load(atMs);
    return c.frames >= limits.dailyFrames || c.calls >= limits.dailyCalls ? "limit" : null;
  }

  tryCall(atMs: number): boolean {
    if (!this.canCall(atMs)) return false;
    this.countCall(atMs);
    return true;
  }

  /** Whether a cloud call is allowed now; counts nothing. */
  canCall(atMs: number): boolean {
    return limits.enabled && this.load(atMs).calls < limits.dailyCalls;
  }

  /** Counts a call that already happened (a text answer that turned out to come from the cloud). */
  countCall(atMs: number): void {
    const c = this.load(atMs);
    this.save({ ...c, calls: c.calls + 1 });
  }

  counts(atMs: number): { frames: number; calls: number } {
    const { frames, calls } = this.load(atMs);
    return { frames, calls };
  }
}

export type Consent = { givenAt: number } | null;

export class VisionConsent {
  constructor(private readonly kv: KV) {}

  get(): Consent {
    try {
      const raw = JSON.parse(this.kv.get(CONSENT_KEY) ?? "null") as { givenAt?: unknown } | null;
      return raw && typeof raw.givenAt === "number" ? { givenAt: raw.givenAt } : null;
    } catch {
      return null;
    }
  }

  give(atMs: number): void {
    this.kv.set(CONSENT_KEY, JSON.stringify({ givenAt: atMs }));
  }

  clear(): void {
    this.kv.remove(CONSENT_KEY);
  }
}
