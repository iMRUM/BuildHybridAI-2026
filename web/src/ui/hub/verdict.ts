import { STOP_REASON, type CloudStop } from "../../inference/router/cap";
import type { EventDoc, Rule, Severity } from "../../rules/model";
import { decisionPath, type PathKind } from "./decisionPath";
import { VERDICT_OUTCOMES, type HubDecision, type HubOutcome } from "./routerPort";

export type TileBadge = "on-device" | "cloud ✓" | "cloud ✗" | "cloud ?" | "cloud vision" | "audio · cloud";

export type TileVerdict = {
  text: string;
  tone: "ok" | "warning" | "critical" | "muted";
  badge: TileBadge | null;
  at: number | null;
  lastCheckFailed: boolean;
};

type SourceRef = { id: string; name: string; room: string };

/** An event that still wants someone's attention. */
export function isOpenAlert(e: EventDoc): boolean {
  return e.ack === null && e.status !== "dismissed" && (e.severity === "warning" || e.severity === "critical");
}

/** P110: an open warning leads the card, and colours its tile, only this long; a critical alarm never drops until answered. */
export const ALERT_WINDOW_MS = 10 * 60_000;

/**
 * P110 (final review): a cloud check normally answers in seconds. A pending event older than this was
 * orphaned (the hub tab closed mid-check, so the router never confirmed or failed open), and the hub
 * fails open the same way: it becomes an alarm someone can answer, never a "Checking" stuck for good.
 */
export const CHECK_STALE_MS = 2 * 60_000;

/** With `now`, a pending event past CHECK_STALE_MS; an event with no server time yet is never stale. */
const staleCheck = (e: EventDoc, now?: number): boolean => now !== undefined && e.createdAt != null && now - e.createdAt.toMillis() > CHECK_STALE_MS;

/**
 * P110: an alarm someone can answer: critical, open, and past the cloud's check (or, with `now`, a
 * check stuck past CHECK_STALE_MS). A pending one has alerted nobody yet (no push, siren or escalation
 * until it is confirmed), so it is only "Checking".
 */
export const isAlarm = (e: EventDoc, now?: number): boolean =>
  e.severity === "critical" && isOpenAlert(e) && (e.status !== "pending" || staleCheck(e, now));

const NONE: TileVerdict = { text: "No checks yet", tone: "muted", badge: null, at: null, lastCheckFailed: false };

const severityTone = (s: Severity | undefined): TileVerdict["tone"] => (s === "critical" ? "critical" : s === "info" ? "ok" : "warning");

function forSource(d: HubDecision, s: SourceRef): boolean {
  return d.sourceId !== undefined ? d.sourceId === s.id : d.sourceName === s.name && d.room === s.room;
}

function decisionBadge(d: HubDecision): TileBadge {
  if (d.kind === "audio") return "audio · cloud";
  if (d.kind === "vision") return "cloud vision";
  if (d.kind === "confirm") {
    if (d.outcome === "dismissed") return "cloud ✗";
    // P63: the cap or pause skipped the cloud, so the laptop's check decided (never "didn't answer").
    if (d.outcome === "undecided") return stopOf(d) ? "on-device" : "cloud ?";
    return "cloud ✓";
  }
  return "on-device";
}

/** P58: why the cloud was not asked, from the router's decision reason. */
function stopOf(d: HubDecision): CloudStop | null {
  if (d.reason === STOP_REASON.limit) return "limit";
  if (d.reason === STOP_REASON.paused) return "paused";
  return null;
}

const STOP_LEAD: Record<CloudStop, string> = { limit: "Cloud limit reached", paused: "Cloud AI paused" };

export type RowWhere = "device" | "cloud" | "none";

const WHAT: Record<HubDecision["kind"], string> = {
  "frame-check": "Checked a frame",
  confirm: "Double-checked an alert",
  audio: "Listened to a sound",
  vision: "Checked a frame in the cloud",
  snapshot: "Sent a snapshot to phones",
  clip: "Sent a clip",
};

const SPACED = "Held back (one frame per 10 s)";

const RESULT: Record<Exclude<HubOutcome, "match" | "confirmed">, string> = {
  "no-match": "Nothing seen",
  dismissed: "Cloud said no — false alarm avoided",
  undecided: "Cloud couldn't decide",
  failed: "Check failed",
  error: "Check failed",
  dropped: "Skipped (busy)",
  paused: "Paused",
  capped: SPACED,
  skipped: "Skipped",
  cooldown: "Cooling down",
  "no-rule": "No rule for this camera",
  attended: "Someone was there",
  yielded: "Left to another check",
  rejected: "Not a real alarm",
};

const WHERE_LABEL: Record<RowWhere, "This laptop" | "Cloud" | "Not sent"> = { device: "This laptop", cloud: "Cloud", none: "Not sent" };

/**
 * One row of the hub's decisions table in plain words (P66, P78 decision 7b). A check the cap or the
 * owner's pause kept from the cloud names the stop: a fire confirm was decided by the laptop's check,
 * a vision frame or sound check was not sent anywhere. Every other row keeps the router's where.
 */
export function decisionWords(
  d: HubDecision,
  rules?: Map<string, Rule>,
): { where: RowWhere; whereLabel: "This laptop" | "Cloud" | "Not sent"; what: string; result: string } {
  // P80: a vision frame that never left (spacing, cap or pause) was not checked in the cloud.
  const what = d.kind === "vision" && d.outcome === "capped" ? "Frame for a cloud check" : (WHAT[d.kind] ?? "Checked");
  const stop = stopOf(d);
  const row = (where: RowWhere, result: string) => ({ where, whereLabel: WHERE_LABEL[where], what, result });
  if (stop && d.kind === "confirm" && d.outcome === "undecided") return row("device", STOP_LEAD[stop]);
  if (stop && (d.outcome === "capped" || d.outcome === "skipped")) return row("none", STOP_LEAD[stop]);
  // P80: a vision frame with no stop was held back by the 10 s per-camera spacing, not a limit.
  if (d.kind === "vision" && d.outcome === "capped") return row("none", SPACED);
  if (d.outcome === "match" || d.outcome === "confirmed") {
    const id = (d.decidedRuleIds ?? d.ruleIds)[0] ?? "";
    return row(d.where, rules?.get(id)?.name ?? "Rule matched");
  }
  return row(d.where, RESULT[d.outcome] ?? "Checked");
}

/**
 * A capped vision frame or skipped audio check that the cap or the owner's pause refused.
 * One that left a cooling rule out keeps P57's rule (never the verdict); the hub banner names the stop.
 */
function stoppedCheck(d: HubDecision): boolean {
  return (d.outcome === "capped" || d.outcome === "skipped") && stopOf(d) !== null && (d.heldRuleIds?.length ?? 0) === 0;
}

function fromDecision(d: HubDecision, rules: Map<string, Rule>, failed: boolean): TileVerdict {
  // A check's `ruleIds` are every rule it asked about; the router's decided rule is the
  // one the timeline will show. Older routers don't send it.
  const decided = d.outcome === "match" ? d.decidedRuleIds : undefined;
  const rule = rules.get((decided ?? d.ruleIds)[0] ?? "");
  const base = { badge: decisionBadge(d), at: d.at, lastCheckFailed: failed };
  switch (d.outcome) {
    case "match":
      if (decided && decided.length === 0) return { ...base, text: "Watching…", tone: "muted" };
      return { ...base, text: `⚠ ${rule?.name ?? "Rule matched"}`, tone: severityTone(rule?.severity) };
    case "confirmed":
      return { ...base, text: `⚠ ${rule?.name ?? "Rule matched"}`, tone: severityTone(rule?.severity) };
    case "dismissed":
      return { ...base, text: "Cloud said no — false alarm avoided", tone: "muted" };
    case "undecided": {
      const stop = stopOf(d);
      return { ...base, text: stop ? `${STOP_LEAD[stop]}, alert sent on-device` : "Cloud didn't answer", tone: "warning" };
    }
    case "capped":
    case "skipped": {
      const stop = stopOf(d) ?? "limit";
      // No badge: nothing was checked, so a "checked in the cloud" label would contradict the text.
      return { ...base, badge: null, text: `${STOP_LEAD[stop]}, ${d.kind === "audio" ? "sound" : "camera"} not checked`, tone: "warning" };
    }
    case "rejected":
      return { ...base, text: "Not confirmed", tone: "muted" };
    case "failed":
      return { ...base, text: "Last check failed", tone: "muted", lastCheckFailed: true };
    default:
      return { ...base, text: "✓ Nothing to report", tone: "ok" };
  }
}

function onlyHeld(d: HubDecision): boolean {
  const decided = d.decidedRuleIds ?? [];
  const held = new Set(d.heldRuleIds ?? []);
  return d.outcome === "match" && decided.length > 0 && decided.every((id) => held.has(id));
}

/**
 * An audio check that left rules out and matched none of the rest: cooling rules (P57), or the
 * built-ins a heartbeat never asks (P77).
 */
function leftOutCooling(d: HubDecision): boolean {
  const leftOut = (d.heldRuleIds?.length ?? 0) > 0 || d.trigger === "heartbeat";
  return d.kind === "audio" && d.outcome !== "match" && VERDICT_OUTCOMES.has(d.outcome) && leftOut;
}

export const PATH_BADGE: Record<PathKind, TileBadge> = {
  device: "on-device",
  pending: "on-device",
  "fail-open": "cloud ?", // frames went to the cloud; no verdict came back
  skipped: "on-device", // P62: the cap or pause kept the cloud out; the laptop's check decided
  "device-cloud-confirmed": "cloud ✓",
  dismissed: "cloud ✗",
  "cloud-audio": "audio · cloud",
  "cloud-vision": "cloud vision",
};

function fromEvent(e: EventDoc, rules: Map<string, Rule>, now?: number): TileVerdict {
  const path = decisionPath(e, rules.get(e.ruleId));
  const at = e.createdAt ? e.createdAt.toMillis() : null;
  const base = { badge: PATH_BADGE[path.kind], at, lastCheckFailed: false };
  if (path.kind === "dismissed") return { ...base, text: "Cloud said no — false alarm avoided", tone: "muted" };
  // P103: any pending event is still being checked, a cloud-vision or audio one too (the badge says "Checking").
  // P110: a pending critical is amber like the band and tile: nobody has been alerted yet.
  if (e.status === "pending" && !isAlarm(e, now)) return { ...base, text: "Checking in the cloud…", tone: e.severity === "critical" ? "warning" : severityTone(e.severity) };
  return { ...base, text: `⚠ ${e.ruleName}`, tone: severityTone(e.severity) };
}

/**
 * The decision a tile's verdict comes from (newest first): the newest one whose outcome is a verdict;
 * housekeeping, snapshots and failures never win; a cooling or held decision only when nothing newer
 * decided. `failed`: a failed check came after it. Shared with the P91 badge row so both agree.
 */
export function verdictDecision(source: SourceRef, decisions: HubDecision[]): { decision: HubDecision | null; failed: boolean } {
  let failed = false;
  let held: HubDecision | null = null;
  for (const d of decisions) {
    // An alert snapshot upload says nothing about what the camera saw (P24).
    if (!forSource(d, source) || d.kind === "snapshot") continue;
    if (d.outcome === "failed" || d.outcome === "error") {
      failed = true;
      continue;
    }
    if (leftOutCooling(d)) {
      // P57: the cloud was not asked about a cooling rule, so "no match" says nothing about it.
      held ??= d;
      continue;
    }
    if (onlyHeld(d)) {
      // The cooldown wrote no new event: keep the earlier verdict (e.g. the cloud's "no").
      held ??= d;
      continue;
    }
    if (VERDICT_OUTCOMES.has(d.outcome) || stoppedCheck(d)) return { decision: d, failed };
  }
  return { decision: held, failed };
}

/**
 * P99: the source's newest event (events newest first) whose rule is still cooling down, not answered
 * and not dismissed. A frame check during the cooldown writes no event, so a "no" then (often a miss
 * with the thing still there) does not clear the match; answering it or the cooldown ending does.
 * Shared by the verdict line and the P91 badge so both agree.
 */
export function coolingEvent(sourceId: string, events: EventDoc[], rules: Map<string, Rule>, now: number): EventDoc | undefined {
  return events.find((e) => e.sourceId === sourceId && isCooling(e, rules, now));
}

/**
 * P106: whole seconds until `ruleId` can fire again on this source, or null when it never fired here
 * or its cooldown has ended. Counts from the newest event (events newest first), answered and dismissed
 * ones too: the router's gate keeps the rule quiet after an answer. Agrees with `coolingEvent` while it holds.
 * Rounded up to the hub's 5 s tick and capped at the cooldown: a server timestamp a little ahead of this
 * laptop's clock must not start the count above the cooldown or make it rise (P106 critique).
 */
export function cooldownLeft(sourceId: string, ruleId: string, events: EventDoc[], rules: Map<string, Rule>, now: number): number | null {
  const e = events.find((x) => x.sourceId === sourceId && x.ruleId === ruleId);
  const rule = rules.get(ruleId);
  const at = e?.createdAt?.toMillis();
  // No cooldown, no countdown: a `now` one tick old would otherwise show "0:00" after each fire.
  if (rule === undefined || at === undefined || rule.cooldownSec <= 0) return null;
  const left = at + rule.cooldownSec * 1000 - now;
  if (left <= 0) return null;
  return Math.min(Math.ceil(left / (TICK_SEC * 1000)) * TICK_SEC, rule.cooldownSec);
}

/** The hub re-renders every 5 s (`useNow` in HubScreen); the countdown steps with it. */
const TICK_SEC = 5;

function isCooling(e: EventDoc, rules: Map<string, Rule>, now: number): boolean {
  if (e.status === "dismissed" || e.ack !== null) return false;
  const rule = rules.get(e.ruleId);
  const at = e.createdAt?.toMillis();
  return rule !== undefined && at !== undefined && now < at + rule.cooldownSec * 1000;
}

/** A check still waiting for the cloud's answer that nobody has answered. */
export const isPendingCheck = (e: EventDoc): boolean => e.status === "pending" && e.ack === null;

/** P110: a critical event still waiting for the cloud: amber "Checking" on the band, tile and card. */
export const isCheckingAlarm = (e: EventDoc, now?: number): boolean => e.severity === "critical" && isPendingCheck(e) && !staleCheck(e, now);

/**
 * P103: the event that leads a camera card (events newest first), shared by the verdict line and the
 * P91 badge so both agree. The newest alarm comes first (P43: a newer warning or pending check never
 * hides the fire); it is the one the tile's answer buttons answer (`alarmFor`). Then a critical still
 * pending the cloud (P110: "Checking", amber). Otherwise the newest event that is pending, an open alert
 * (with `now`, a warning only within ALERT_WINDOW_MS, P110), or a match still cooling (P99, only with `now`).
 */
export function leadEvent(sourceId: string, events: EventDoc[], rules: Map<string, Rule>, now?: number): EventDoc | undefined {
  const mine = events.filter((e) => e.sourceId === sourceId);
  const alarm = mine.find((e) => isAlarm(e, now)) ?? mine.find((e) => isCheckingAlarm(e, now));
  if (alarm) return alarm;
  const fresh = (e: EventDoc) => now === undefined || e.severity === "critical" || now - (e.createdAt?.toMillis() ?? now) <= ALERT_WINDOW_MS;
  return mine.find((e) => isPendingCheck(e) || (isOpenAlert(e) && fresh(e)) || (now !== undefined && isCooling(e, rules, now)));
}

/**
 * The last verdict for a tile. With router decisions (newest first), the newest one
 * whose outcome is a verdict wins; housekeeping outcomes never overwrite it. Without
 * a router (`decisions` null), the newest event for the source. `leadEvent` comes before both; with
 * `now`, a match whose rule is still cooling down holds the tile (P99); without it there is no hold.
 */
export function tileVerdict(
  source: SourceRef,
  decisions: HubDecision[] | null,
  events: EventDoc[],
  rules: Map<string, Rule>,
  now?: number,
): TileVerdict {
  // An open alert, a pending check or a cooling match leads, even past a later "no" (brief §7, P43, P99, P103).
  const lead = leadEvent(source.id, events, rules, now);
  if (lead) return fromEvent(lead, rules, now);
  if (decisions) {
    const { decision, failed } = verdictDecision(source, decisions);
    if (decision) return fromDecision(decision, rules, failed);
    return failed ? { ...NONE, text: "Last check failed", lastCheckFailed: true } : NONE;
  }
  const e = events.find((x) => x.sourceId === source.id);
  return e ? fromEvent(e, rules, now) : NONE;
}
