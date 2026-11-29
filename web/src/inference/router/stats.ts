// Attribution (spec §5.3): every decision is recorded with where it ran, its latency and
// its outcome, and counted so the dashboard can show the hybrid split.
import type { Box } from "../cloud/boxes";
import { STOP_REASON } from "./cap";

export type Where = "device" | "cloud";
/** "snapshot": an alert frame uploaded to Storage after its event was written (P24). */
export type DecisionKind = "frame-check" | "confirm" | "audio" | "vision" | "snapshot" | "clip";
export type Outcome =
  | "match"
  | "no-match"
  | "confirmed"
  | "dismissed"
  | "undecided"
  | "failed"
  | "dropped"
  | "paused"
  | "capped"
  | "cooldown"
  | "no-rule"
  | "attended"
  | "yielded"
  | "rejected"
  | "error"
  | "skipped";

export type Decision = {
  at: number;
  where: Where;
  kind: DecisionKind;
  /** The camera or mic this decision is about; unset for hub-wide errors. */
  sourceId?: string;
  sourceName: string;
  room: string;
  ruleIds: string[];
  /**
   * Frame and vision checks with a parsed reply: the rules the router decided (an event
   * written, or held back by the cooldown), after fire resolution and the still timer.
   * Empty when the check matched nothing that decides a rule yet.
   */
  decidedRuleIds?: string[];
  /**
   * The subset of `decidedRuleIds` the cooldown held back (no new event was written).
   * Audio (P57): the mic's rules left out of the cloud call because they were cooling down.
   */
  heldRuleIds?: string[];
  outcome: Outcome;
  latencyMs: number | null;
  reason?: string;
  /** P77: an audio check the mic's heartbeat asked (custom rules only), not a sound event. */
  trigger?: "heartbeat";
  framesSent: number;
  /** P72: boxes a cloud confirm or vision check returned for a box-enabled source (hub only, never stored). */
  boxes?: Box[];
  /** P72: the time of the frame the boxes belong to. */
  boxesAt?: number;
};

export type Latency = { last: number | null; median: number | null; p95: number | null };
export type RouterState = "starting" | "running" | "paused" | "cloud-vision" | "locked" | "stopped";

export type StatsSnapshot = {
  state: RouterState;
  since: number;
  queueDepth: number;
  device: { checks: number; matches: number; failures: number; dropped: number; paused: number; latency: Latency };
  cloud: {
    confirmations: number;
    confirmed: number;
    dismissed: number;
    undecided: number;
    audio: number;
    vision: number;
    /** Vision frames refused by the daily cap or the owner's pause. */
    capped: number;
    /** P80: vision frames held back by the 10 s per-camera spacing (not a limit). */
    spaced: number;
    tokens: number;
    latency: Latency;
  };
  framesUploaded: { confirm: number; vision: number; snapshot: number };
  framesUploadedWithoutCause: 0;
  /** Escalation clips that left the home (P26), one per clip. */
  videoClipsUploaded: number;
  log: Decision[];
  /** P75: the newest boxes per source, kept apart from the log so they outlive its 200 entries. */
  latestBoxes: Record<string, { boxes: Box[]; at: number }>;
};

export const LOG_SIZE = 200;
export const LATENCY_WINDOW = 100;
export const STATS_NOTIFY_MS = 250;

function latencyOf(xs: number[]): Latency {
  if (xs.length === 0) return { last: null, median: null, p95: null };
  const s = [...xs].sort((a, b) => a - b);
  const mid = s.length / 2;
  const median = s.length % 2 ? s[Math.floor(mid)] : (s[mid - 1] + s[mid]) / 2;
  const p95 = s[Math.ceil(0.95 * s.length) - 1];
  return { last: xs[xs.length - 1], median, p95 };
}

const push = (xs: number[], v: number) => {
  xs.push(v);
  if (xs.length > LATENCY_WINDOW) xs.shift();
};

export class RouterStats {
  private state: RouterState = "starting";
  private queueDepth = 0;
  private readonly since: number;
  private device = { checks: 0, matches: 0, failures: 0, dropped: 0, paused: 0 };
  private cloud = { confirmations: 0, confirmed: 0, dismissed: 0, undecided: 0, audio: 0, vision: 0, capped: 0, spaced: 0, tokens: 0 };
  private frames = { confirm: 0, vision: 0, snapshot: 0 };
  private videoClips = 0;
  private deviceLat: number[] = [];
  private cloudLat: number[] = [];
  private log: Decision[] = [];
  private boxes: Record<string, { boxes: Box[]; at: number }> = {};
  private cached: StatsSnapshot | null = null;
  private subs = new Set<() => void>();
  private pending = false;

  constructor(
    now: () => number,
    private readonly schedule: (fn: () => void, ms: number) => unknown = (fn, ms) => setTimeout(fn, ms),
  ) {
    this.since = now();
  }

  record(d: Decision): void {
    if (d.kind === "clip") {
      // Only the left-the-home count; the frames counters stay per-frame.
      if (d.outcome === "confirmed") this.videoClips++;
    } else if (d.kind === "snapshot") {
      // Only the frames-that-left-the-home counter: no cloud check or latency happened.
      this.frames.snapshot += d.framesSent;
    } else if (d.where === "device" && d.kind === "frame-check") {
      if (d.outcome === "match" || d.outcome === "no-match" || d.outcome === "failed") this.device.checks++;
      if (d.outcome === "match") this.device.matches++;
      if (d.outcome === "failed") this.device.failures++;
      if (d.outcome === "dropped") this.device.dropped++;
      if (d.outcome === "paused") this.device.paused++;
      if (d.latencyMs !== null) push(this.deviceLat, d.latencyMs);
    } else if (d.where === "cloud") {
      if (d.kind === "confirm") {
        this.cloud.confirmations++;
        if (d.outcome === "confirmed") this.cloud.confirmed++;
        if (d.outcome === "dismissed") this.cloud.dismissed++;
        if (d.outcome === "undecided") this.cloud.undecided++;
      }
      if (d.kind === "audio" && !["cooldown", "rejected", "error", "skipped"].includes(d.outcome)) this.cloud.audio++;
      if (d.kind === "vision") {
        this.cloud.vision++;
        if (d.outcome === "capped") {
          if (d.reason === STOP_REASON.limit || d.reason === STOP_REASON.paused) this.cloud.capped++;
          else this.cloud.spaced++;
        }
      }
      if (d.latencyMs !== null) push(this.cloudLat, d.latencyMs);
    }
    if (d.kind === "confirm") this.frames.confirm += d.framesSent;
    if (d.kind === "vision") this.frames.vision += d.framesSent;
    if (d.boxes !== undefined && d.sourceId !== undefined) this.boxes = { ...this.boxes, [d.sourceId]: { boxes: d.boxes, at: d.boxesAt ?? d.at } };
    this.log.unshift(d);
    if (this.log.length > LOG_SIZE) this.log.length = LOG_SIZE;
    this.changed();
  }

  /** P75: a detached source's boxes are never drawn over whatever is attached under its id next. */
  forgetBoxes(sourceId: string): void {
    if (!(sourceId in this.boxes)) return;
    const { [sourceId]: _gone, ...rest } = this.boxes;
    this.boxes = rest;
    this.changed();
  }

  addTokens(n: number): void {
    if (!Number.isFinite(n) || n <= 0) return;
    this.cloud.tokens += n;
    this.changed();
  }

  setState(s: RouterState): void {
    if (s === this.state) return;
    this.state = s;
    this.changed();
  }

  setQueueDepth(n: number): void {
    if (n === this.queueDepth) return;
    this.queueDepth = n;
    this.changed();
  }

  snapshot(): StatsSnapshot {
    if (!this.cached)
      this.cached = {
        state: this.state,
        since: this.since,
        queueDepth: this.queueDepth,
        device: { ...this.device, latency: latencyOf(this.deviceLat) },
        cloud: { ...this.cloud, latency: latencyOf(this.cloudLat) },
        framesUploaded: { ...this.frames },
        framesUploadedWithoutCause: 0,
        videoClipsUploaded: this.videoClips,
        log: [...this.log],
        latestBoxes: this.boxes,
      };
    return this.cached;
  }

  subscribe(cb: () => void): () => void {
    this.subs.add(cb);
    return () => this.subs.delete(cb);
  }

  private changed(): void {
    this.cached = null;
    if (this.pending) return;
    this.pending = true;
    this.schedule(() => {
      this.pending = false;
      for (const cb of [...this.subs]) cb();
    }, STATS_NOTIFY_MS);
  }
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

export function counterText(s: StatsSnapshot): string {
  const frames = s.framesUploaded.confirm + s.framesUploaded.vision + s.framesUploaded.snapshot;
  return [
    plural(s.device.checks, "on-device check", "on-device checks"),
    plural(s.cloud.confirmations, "cloud confirmation", "cloud confirmations"),
    `${plural(frames, "frame", "frames")} uploaded, all with cause`,
  ].join(" · ");
}
