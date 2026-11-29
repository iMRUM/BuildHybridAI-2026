import type { ComponentType } from "react";
import type { Box } from "../../inference/cloud/boxes";
import type { ConfirmedEvent } from "../../inference/router/router";
import type { HouseholdSettings } from "../../rules/model";
import type { LiveSource } from "../../sources/types";
import type { Pipeline } from "../../triggers/pipeline";

/**
 * The hub's contract with the inference router (P08). Shaped after P08's
 * `StatsSnapshot` / `Decision` so its adapter is a mapping, not a translation.
 */
export type HubOutcome =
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

/** Outcomes that say something about what a camera saw; the rest are housekeeping. */
export const VERDICT_OUTCOMES: ReadonlySet<HubOutcome> = new Set<HubOutcome>([
  "match",
  "no-match",
  "confirmed",
  "dismissed",
  "undecided",
  "failed",
  "rejected",
]);

export type HubDecision = {
  at: number;
  where: "device" | "cloud";
  kind: "frame-check" | "confirm" | "audio" | "vision" | "snapshot" | "clip";
  /** Unset for hub-wide errors (and in old fakes); tiles then fall back to sourceName + room. */
  sourceId?: string;
  sourceName: string;
  room: string;
  ruleIds: string[];
  /** The rules the router decided for a frame/vision check (P23); empty = matched, nothing decided yet. */
  decidedRuleIds?: string[];
  /** The decided rules the cooldown held back: no new event, so the tile keeps its last verdict. */
  heldRuleIds?: string[];
  outcome: HubOutcome;
  latencyMs: number | null;
  reason?: string;
  /** P77: asked by the mic's heartbeat (custom audio rules only); its "no" says nothing about built-ins. */
  trigger?: "heartbeat";
  framesSent: number;
  /** P72: boxes from a cloud confirm or vision check of a box-enabled tile ([] = checked, nothing to box). */
  boxes?: Box[];
  /** P72: the time of the frame the boxes belong to. */
  boxesAt?: number;
};

export type HubModelStatus =
  | { state: "available" }
  | { state: "downloading"; progress: number | null }
  | { state: "downloadable" }
  | { state: "unavailable" };

export type HubRouterState = "starting" | "running" | "paused" | "cloud-vision" | "locked" | "stopped" | "off";

export type Lat = { last: number | null; median: number | null; p95: number | null };

export type HubRouterSnapshot = {
  connected: boolean;
  state: HubRouterState;
  model: HubModelStatus;
  device: { checks: number; matches: number; failures: number; dropped: number; latency: Lat };
  cloud: {
    confirmations: number;
    confirmed: number;
    dismissed: number;
    undecided: number;
    audioChecks: number;
    visionChecks: number;
    /** Vision frames refused by the daily cloud cap or the owner's pause. */
    capped: number;
    /** P80: vision frames held back by the 10 s per-camera spacing; not a limit. */
    spaced: number;
    latency: Lat;
  };
  /** Video frames that left the home: cloud confirmation, cloud vision, alert snapshots. */
  framesUploaded: { confirm: number; vision: number; snapshot: number };
  /** Sound clips sent to the cloud; shown separately, never folded into "frames". */
  audioClipsUploaded: number;
  /** Escalation video clips sent to the backup contacts (P26), one per clip. */
  videoClipsUploaded: number;
  framesUploadedWithoutCause: number;
  queueDepth: number;
  /** Newest first, at most 200. */
  recent: HubDecision[];
  /** P75: the newest cloud boxes per source id, outliving `recent`. */
  latestBoxes: Record<string, { boxes: Box[]; at: number }>;
  /** Why the router could not start (state "off"). */
  error?: string;
};

export type { ConfirmedEvent };

export interface HubRouter {
  snapshot(): HubRouterSnapshot;
  /** For useSyncExternalStore. */
  subscribe(cb: () => void): () => void;
  attach(sourceId: string, pipeline: Pipeline, source: LiveSource): void;
  detach(sourceId: string): void;
  stop(): void;
  /** Household settings (unattended window etc.); routers that don't need them omit it. */
  setSettings?(s: HouseholdSettings): void;
  /** Cloud-confirmed rule events (P12); registrations made before the router is ready still fire once it is. */
  onConfirmed?(cb: (e: ConfirmedEvent) => void): () => void;
  /** Ignore audio from these sources until `untilMs` (own-sound playback); no-op until ready. */
  muteAudio?(sourceIds: string[], untilMs: number): void;
  /** P72: ask this source's cloud checks for boxes too; remembered until turned off, applied on (re)attach. */
  setBoxes?(sourceId: string, on: boolean): void;
  /** P85: an on-device description of what a camera sees now, for the rule box; null when it can't run. */
  describeScene?(): Promise<{ sourceName: string; scene: string } | null>;
  /** Optional UI slot from P08 (pause banner + cloud-vision consent). */
  Banner?: ComponentType;
  /** P38: the cloud-vision consent control alone, for the demo checklist. */
  Consent?: ComponentType;
}

const NO_LAT: Lat = { last: null, median: null, p95: null };

export function emptySnapshot(model: HubModelStatus): HubRouterSnapshot {
  return {
    connected: false,
    state: "off",
    model,
    device: { checks: 0, matches: 0, failures: 0, dropped: 0, latency: NO_LAT },
    cloud: { confirmations: 0, confirmed: 0, dismissed: 0, undecided: 0, audioChecks: 0, visionChecks: 0, capped: 0, spaced: 0, latency: NO_LAT },
    framesUploaded: { confirm: 0, vision: 0, snapshot: 0 },
    audioClipsUploaded: 0,
    videoClipsUploaded: 0,
    framesUploadedWithoutCause: 0,
    queueDepth: 0,
    recent: [],
    latestBoxes: {},
  };
}
