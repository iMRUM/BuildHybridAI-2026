// Shared rules / events / presence model (P05). Spec:
// docs/superpowers/specs/2026-11-18-p05-rules-and-events-model-design.md
import type { Timestamp } from "firebase/firestore";

export type Role = "primary" | "secondary";
export type Severity = "info" | "warning" | "critical";
export type Modality = "visual" | "audio";
export type SoundTarget = "detecting" | "hub" | "all";

export const BUILTIN_SOUNDS = ["bark", "clap", "siren", "chime"] as const;
export const SEVERITIES: readonly Severity[] = ["info", "warning", "critical"];
export const MODALITIES: readonly Modality[] = ["visual", "audio"];
export const SOUND_TARGETS: readonly SoundTarget[] = ["detecting", "hub", "all"];

/** `sound` is a built-in sound name or an uploaded file id. */
export type Action =
  | { type: "push" }
  | { type: "sound"; sound: string; on: SoundTarget }
  | { type: "siren" }
  | { type: "escalate" }
  | { type: "speak"; text: string; on: SoundTarget };

/** Longest phrase a `speak` action may say. */
export const MAX_SPEAK = 120;

export const MAX_ACTIONS = 6;
export const MAX_NAME = 60;
export const MAX_DETECT = 300;
/** P91: longest short label a camera card's rule chip shows. */
export const MAX_LABEL = 24;

/** P91: a rule's 2-3 word chip text: its stored label, else its name cut to MAX_LABEL with "…". */
export function ruleLabel(rule: { name: string; label?: string }): string {
  const label = rule.label?.trim();
  if (label) return label;
  const name = rule.name.trim();
  return name.length <= MAX_LABEL ? name : `${name.slice(0, MAX_LABEL - 1).trimEnd()}…`;
}
export const MAX_COOLDOWN_SEC = 86_400;
/** P105: a custom rule's cooldown when the user keeps "Default for this alert type". */
export const DEFAULT_COOLDOWN_SEC: Record<Severity, number> = { critical: 60, warning: 300, info: 1800 };

export type SourceSelector = string[] | "all";

export type RuleBase = {
  id: string;
  name: string;
  /** P91: 2-3 words for the camera card's rule chip (at most MAX_LABEL). Absent: ruleLabel falls back to the name. */
  label?: string;
  modality: Modality;
  /** Plain-English description of what to look or listen for. */
  detect: string;
  sources: SourceSelector;
  severity: Severity;
  actions: Action[];
  cooldownSec: number;
  confirmInCloud: boolean;
  enabled: boolean;
};

export type BuiltinRule = RuleBase & {
  kind: "builtin";
  promptVersion: number;
  /** Rules in one group share a single on-device question per frame. */
  detectGroup?: "fire";
  /** Built-ins gated on room presence: which presence state this rule fires in. */
  condition?: "unattended" | "attended";
  /** Presence window for `condition: "unattended"`. Absent: the household `unattendedWindowSec`. */
  unattendedForSec?: number;
  /** Skip this rule while a fire question matched on the same source within the last 60 s, so a burning pan raises fire, not "stove left on". */
  yieldsTo?: "fire";
  /** person-fallen: matches must run unbroken this long before an event. */
  stillForSec?: number;
};

export type CustomRule = RuleBase & { kind: "custom" };
export type Rule = BuiltinRule | CustomRule;

/** Stored at rules/{builtinId}. Partial: absent fields mean the built-in default. */
export type BuiltinOverride = {
  kind: "builtin";
  enabled?: boolean;
  sources?: SourceSelector;
  actions?: Action[];
  cooldownSec?: number;
};

export type CustomRuleInput = Omit<CustomRule, "id" | "kind">;

export type DeviceVerdict = {
  match: boolean;
  confidence: number;
  personPresent: boolean;
  note: string;
  latencyMs: number;
};
/** P74: a cloud box kept with the event, in 0..1000 box_2d space; the event names its rule. */
export type StoredBox = { label: string; box: [number, number, number, number]; kind: "rule" | "person" };
/**
 * `boxes` (P74): only from a box-enabled hub tile, only when non-empty, in the string form of
 * `rules/boxCodec.ts` (write it with `encodeBoxes`, read it with `decodeBoxes`).
 */
export type CloudVerdict = Omit<DeviceVerdict, "personPresent"> & { boxes?: string };

export type EventStatus = "pending" | "confirmed" | "dismissed";
export type AckKind = "seen" | "false_alarm";
export type Ack = { by: string; at: Timestamp; kind: AckKind };

/** Fields set when an event is created. */
export type EventInput = {
  ruleId: string;
  ruleName: string;
  ruleKind: "builtin" | "custom";
  severity: Severity;
  modality: Modality;
  sourceId: string;
  sourceName: string;
  room: string;
  device: DeviceVerdict | null;
  cloud: CloudVerdict | null;
  status: EventStatus;
  alertText: string | null;
  actions: Action[];
  unattended: boolean | null;
  snapshotPath: string | null;
  clipPath: string | null;
};

/** P34 voice check-in after a confirmed fall. */
export type CheckinOutcome = "ok" | "no-answer" | "needs-help";
export const CHECKIN_OUTCOMES: readonly CheckinOutcome[] = ["ok", "no-answer", "needs-help"];
/** What a check-in produced. `reason` (why it fell back to no-answer) is logged, never stored. */
export type CheckinResult = { outcome: CheckinOutcome; transcript: string; reason?: string };
export type Checkin = { outcome: CheckinOutcome; transcript: string; at: Timestamp | null };
export const MAX_CHECKIN_TRANSCRIPT = 200;

/** P52: what an escalation achieved (functions/src/notify.ts EscalationResult). */
export const ESCALATION_RESULTS = ["sent", "no-devices", "failed"] as const;
export type EscalationResult = (typeof ESCALATION_RESULTS)[number];

/** P62: why the cloud was not asked to confirm (same values as the router's CloudStop). */
export type CloudSkipped = "limit" | "paused";

/** P61: what the primary push achieved (functions/src/notify.ts PrimaryResult). */
export type PrimaryResult = "sent" | "no-devices";

export type EventDoc = EventInput & {
  id: string;
  createdAt: Timestamp | null;
  ack: Ack | null;
  notifiedAt: Timestamp | null;
  escalatedAt: Timestamp | null;
  /** P62: the daily cap or the owner's pause kept the cloud from confirming; absent otherwise. */
  cloudSkipped?: CloudSkipped | null;
  /** Set by the backend with `notifiedAt`; absent on events from before P61. */
  notifyResult?: PrimaryResult | null;
  /** Set by the backend with `escalatedAt` (or on giving up); absent on events from before P52. */
  escalationResult?: EscalationResult | null;
  /** P60: each backup contact's outcome, keyed by uid; absent before P60 and on a give-up. */
  escalationRecipients?: Record<string, EscalationResult> | null;
  /** Absent on events from before P34 and on events that had no check-in. */
  checkin?: Checkin | null;
};

export type SourceKind = "local" | "webrtc" | "rtsp" | "file";
export const SOURCE_KINDS: readonly SourceKind[] = ["local", "webrtc", "rtsp", "file"];
export type Source = {
  id: string;
  name: string;
  room: string;
  kind: SourceKind;
  modalities: ("video" | "audio")[];
};

/** Times are ms since epoch in code; the repo converts to Firestore Timestamps. */
export type PresenceDoc = { room: string; lastPersonSeenAt: number | null; lastSourceId: string | null };

export type HouseholdSettings = { unattendedWindowSec: number; escalateAfterSec: number };
export const DEFAULT_SETTINGS: HouseholdSettings = { unattendedWindowSec: 120, escalateAfterSec: 60 };

/**
 * Presence key (and Firestore doc id) for a free-text room label. Firestore ids may
 * not contain "/", be "." or "..", or match __.*__, so those are escaped.
 */
export function roomKey(room: string): string {
  const k = room.trim().toLowerCase().replace(/\s+/g, "-").replace(/\//g, "-");
  if (k === "") return "room";
  if (k === "." || k === ".." || /^__.*__$/.test(k)) return `room-${k}`;
  return k;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const onlyKeys = (o: Record<string, unknown>, keys: string[]) => Object.keys(o).every((k) => keys.includes(k));

function actionErrors(a: unknown, i: number): string[] {
  const at = `actions[${i}]`;
  if (!isObj(a)) return [`${at} is not an object`];
  switch (a.type) {
    case "push":
    case "siren":
    case "escalate":
      return onlyKeys(a, ["type"]) ? [] : [`${at} has unknown keys`];
    case "sound": {
      const errs: string[] = [];
      if (!onlyKeys(a, ["type", "sound", "on"])) errs.push(`${at} has unknown keys`);
      if (typeof a.sound !== "string" || a.sound.length === 0 || a.sound.length > 200)
        errs.push(`${at}.sound must be a non-empty name`);
      if (!SOUND_TARGETS.includes(a.on as SoundTarget)) errs.push(`${at}.on must be one of ${SOUND_TARGETS.join(", ")}`);
      return errs;
    }
    case "speak": {
      const errs: string[] = [];
      if (!onlyKeys(a, ["type", "text", "on"])) errs.push(`${at} has unknown keys`);
      if (typeof a.text !== "string" || a.text.trim().length === 0 || a.text.length > MAX_SPEAK)
        errs.push(`${at}.text must be 1–${MAX_SPEAK} characters`);
      if (!SOUND_TARGETS.includes(a.on as SoundTarget)) errs.push(`${at}.on must be one of ${SOUND_TARGETS.join(", ")}`);
      return errs;
    }
    default:
      return [`${at}.type is unknown`];
  }
}

export function validateActions(actions: unknown): string[] {
  if (!Array.isArray(actions)) return ["actions must be a list"];
  if (actions.length > MAX_ACTIONS) return [`at most ${MAX_ACTIONS} actions`];
  return actions.flatMap(actionErrors);
}

export const MAX_RULE_SOURCES = 12;
export const MAX_ID = 128;

export function validateSources(sources: unknown): string[] {
  if (sources === "all") return [];
  if (
    Array.isArray(sources) &&
    sources.length <= MAX_RULE_SOURCES &&
    sources.every((s) => typeof s === "string" && s.length > 0 && s.length <= MAX_ID)
  )
    return [];
  return [`sources must be "all" or a list of at most ${MAX_RULE_SOURCES} source ids`];
}

export function validateCooldown(v: unknown): string[] {
  return Number.isInteger(v) && (v as number) >= 0 && (v as number) <= MAX_COOLDOWN_SEC
    ? []
    : [`cooldownSec must be a whole number from 0 to ${MAX_COOLDOWN_SEC}`];
}

const textErrors = (v: unknown, field: string, max: number) =>
  typeof v === "string" && v.trim().length > 0 && v.length <= max ? [] : [`${field} must be 1–${max} characters`];

export function validateCustomRule(input: unknown): string[] {
  if (!isObj(input)) return ["rule must be an object"];
  const errs = [
    ...textErrors(input.name, "name", MAX_NAME),
    ...textErrors(input.detect, "detect", MAX_DETECT),
    ...(input.label === undefined ? [] : textErrors(input.label, "label", MAX_LABEL)),
    ...validateSources(input.sources),
    ...validateActions(input.actions),
    ...validateCooldown(input.cooldownSec),
  ];
  if (!MODALITIES.includes(input.modality as Modality)) errs.push("modality must be visual or audio");
  if (!SEVERITIES.includes(input.severity as Severity)) errs.push("severity must be info, warning or critical");
  if (typeof input.confirmInCloud !== "boolean") errs.push("confirmInCloud must be true or false");
  if (typeof input.enabled !== "boolean") errs.push("enabled must be true or false");
  return errs;
}
