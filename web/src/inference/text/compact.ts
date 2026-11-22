// Event log → short text for the on-device model (P36). Code does the counting, so the
// model never has to: exact tallies cover the whole window, and the line list is trimmed
// (oldest non-critical first) to stay under the on-device token budget.
import type { EventDoc, Severity } from "../../rules/model";

export const LOG_TOKEN_BUDGET = 6000;
/** Tally lists (rooms, rules) longer than this end with "and N more". */
export const MAX_TALLY_ITEMS = 12;
const MAX_ALERT_CHARS = 120;

/** One shown line of the log (P56): the model picks lines by `n`, the app writes from these fields. */
export type LogLine = {
  n: number;
  ruleName: string;
  room: string;
  severity: Severity;
  statusWords: string;
  count: number;
  firstAt: number;
  lastAt: number;
  falseAlarm: boolean;
  dismissed: boolean;
};
export type LogHeader = {
  total: number;
  real: number;
  falseAlarms: number;
  unacked: number;
  escalated: number;
  /** Real events whose escalation reached nobody (P59: `no-devices` or `failed`). */
  unreached: number;
  /** Real events whose escalation reached some backup contacts but not all (P65). */
  partial: number;
  /** Real events per type, most first (the header's exact tally). */
  byType: [string, number][];
  /** Each false alarm, e.g. "Unattended fire in the Kitchen at 13:00". */
  falseAlarmList: string[];
};
export type CompactLog = {
  text: string;
  total: number;
  shown: number;
  omitted: number;
  tokens: number;
  /** Shown lines only, in shown order, numbered from 1. */
  lines: LogLine[];
  header: LogHeader;
};

export function estimateTokens(s: string): number {
  return Math.ceil(s.length / 4);
}

const atOf = (e: EventDoc, now: number) => (e.createdAt ? e.createdAt.toMillis() : now);

/**
 * P65: how many backup contacts the escalation reached, from P60's per-recipient map; null when the
 * event has no map (before P60, or a give-up) or an empty one.
 */
export function reachCounts(e: EventDoc): { reached: number; total: number } | null {
  const results = Object.values(e.escalationRecipients ?? {});
  if (results.length === 0) return null;
  return { reached: results.filter((r) => r === "sent").length, total: results.length };
}

/**
 * P59: what an escalation achieved. P65: with a per-recipient map, the map decides: everyone reached is
 * "escalated", nobody is "unreached", anything between is "partial". `no-devices` and `failed` reached nobody (a `failed` give-up can
 * have no `escalatedAt`); events from before P52 have no `escalationResult` and count as escalated.
 */
export type EscalationReach = {
  outcome: "escalated" | "partial" | "unreached";
  /** From the per-recipient map; null when the outcome came from P52/P59 fields. */
  counts: { reached: number; total: number } | null;
};

/** P67: the outcome and the counts together, so callers compute reach once per event. */
export function escalationReach(e: EventDoc): EscalationReach | null {
  const counts = reachCounts(e);
  if (counts) return { outcome: counts.reached === counts.total ? "escalated" : counts.reached === 0 ? "unreached" : "partial", counts };
  if (e.escalationResult === "no-devices" || e.escalationResult === "failed") return { outcome: "unreached", counts: null };
  if (e.escalationResult === "sent" || e.escalatedAt) return { outcome: "escalated", counts: null };
  return null;
}

export function escalationOutcome(e: EventDoc): EscalationReach["outcome"] | null {
  return escalationReach(e)?.outcome ?? null;
}

export function eventStatusWords(e: EventDoc): string {
  if (e.status === "dismissed") return "dismissed by cloud check (false alarm avoided)";
  const parts: string[] = [];
  if (e.ack?.kind === "false_alarm") parts.push("marked false alarm");
  else if (e.status === "pending") parts.push("pending");
  else parts.push(e.cloud?.match ? "confirmed in cloud" : "confirmed on device");
  const reach = escalationReach(e);
  if (reach?.outcome === "escalated") parts.push("escalated to backup contacts");
  else if (reach?.outcome === "unreached") parts.push("couldn't reach backup contacts");
  else if (reach?.outcome === "partial" && reach.counts) parts.push(`reached ${reach.counts.reached} of ${reach.counts.total} backup contacts`);
  if (e.ack?.kind === "seen") parts.push("acknowledged");
  else if (!e.ack) parts.push("not acknowledged");
  return parts.join(", ");
}

export function clockFormat(timeZone?: string) {
  const time = new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hourCycle: "h23", timeZone });
  const day = new Intl.DateTimeFormat("en-GB", { weekday: "short", timeZone });
  const ymd = new Intl.DateTimeFormat("en-CA", { year: "numeric", month: "2-digit", day: "2-digit", timeZone });
  return (at: number, now: number) => (ymd.format(at) === ymd.format(now) ? time.format(at) : `${day.format(at)} ${time.format(at)}`);
}

type Line = { text: string; count: number; critical: boolean; newest: number; data: Omit<LogLine, "n"> };

const byCount = (counts: Map<string, number>) => [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

function tally(label: string, counts: Map<string, number>, unit: string): string {
  const sorted = byCount(counts);
  const head = sorted.slice(0, MAX_TALLY_ITEMS).map(([k, n]) => `${k} ${n}`);
  const rest = sorted.length - head.length;
  return `${label}: ${head.join(", ")}${rest > 0 ? `, and ${rest} more ${unit}` : ""}.`;
}

const isFalseAlarm = (e: EventDoc) => e.status === "dismissed" || e.ack?.kind === "false_alarm";

function bump(m: Map<string, number>, k: string) {
  m.set(k, (m.get(k) ?? 0) + 1);
}

export function compactLog(events: EventDoc[], opts: { now: number; timeZone?: string; budget?: number }): CompactLog {
  const { now } = opts;
  const budget = opts.budget ?? LOG_TOKEN_BUDGET;
  const clock = clockFormat(opts.timeZone);
  const sorted = [...events].sort((a, b) => atOf(b, now) - atOf(a, now));

  // False alarms (dismissed by the cloud check, or marked by the owner) are counted apart from
  // real events and named, so a small model cannot attach "false alarm" to the wrong event.
  const rooms = new Map<string, number>();
  const rules = new Map<string, number>();
  const falseAlarms: string[] = [];
  let unacked = 0;
  let escalated = 0;
  let unreached = 0;
  let partial = 0;
  for (const e of sorted) {
    if (isFalseAlarm(e)) {
      const by = e.status === "dismissed" ? "" : " (marked by the owner)";
      falseAlarms.push(`${e.ruleName} in the ${e.room} at ${clock(atOf(e, now), now)}${by}`);
      continue;
    }
    bump(rooms, e.room);
    bump(rules, e.ruleName);
    if (!e.ack) unacked++;
    const outcome = escalationOutcome(e);
    if (outcome === "escalated") escalated++;
    else if (outcome === "unreached") unreached++;
    else if (outcome === "partial") partial++;
  }
  const real = sorted.length - falseAlarms.length;
  const header = [
    sorted.length === 0
      ? "Window: 0 events."
      : `Window: ${sorted.length} events: ${real} real, ${falseAlarms.length} false alarm${falseAlarms.length === 1 ? "" : "s"} avoided.`,
  ];
  if (real > 0) {
    header.push(
      tally("Real events by room", rooms, "rooms"),
      tally("Real events by type", rules, "types"),
      `Escalated to backup contacts: ${escalated}.${partial > 0 ? ` Partly reached backup contacts: ${partial}.` : ""}${unreached > 0 ? ` Couldn't reach backup contacts: ${unreached}.` : ""} Not acknowledged: ${unacked}.`,
    );
  }
  if (falseAlarms.length > 0) {
    const head = falseAlarms.slice(0, MAX_TALLY_ITEMS);
    const rest = falseAlarms.length - head.length;
    header.push(`False alarms avoided (the cloud check found nothing; not real): ${head.join("; ")}${rest > 0 ? `; and ${rest} more` : ""}.`);
  }

  // Group same rule + room + status; groups keep the position of their newest event.
  const groups = new Map<string, EventDoc[]>();
  for (const e of sorted) {
    const key = `${e.ruleId}\u0000${e.room}\u0000${eventStatusWords(e)}`;
    const g = groups.get(key);
    if (g) g.push(e);
    else groups.set(key, [e]);
  }
  const lines0: Line[] = [...groups.values()].map((g) => {
    const newest = g[0];
    const sev = `${newest.ruleName}${newest.severity === "info" ? "" : ` (${newest.severity})`}`;
    const status = eventStatusWords(newest);
    let text: string;
    if (g.length === 1) {
      const alert = newest.alertText ? ` · "${newest.alertText.slice(0, MAX_ALERT_CHARS)}"` : "";
      text = `${clock(atOf(newest, now), now)} · ${newest.room} · ${sev} · ${status}${alert}`;
    } else {
      const range = `${clock(atOf(g[g.length - 1], now), now)}–${clock(atOf(newest, now), now)}`;
      text = `${newest.ruleName} ×${g.length} · ${newest.room} · ${range} · ${status}`;
    }
    const data: Omit<LogLine, "n"> = {
      ruleName: newest.ruleName,
      room: newest.room,
      severity: newest.severity,
      statusWords: status,
      count: g.length,
      firstAt: atOf(g[g.length - 1], now),
      lastAt: atOf(newest, now),
      falseAlarm: isFalseAlarm(newest),
      dismissed: newest.status === "dismissed",
    };
    return { text, count: g.length, critical: newest.severity === "critical", newest: atOf(newest, now), data };
  });

  const render = (kept: Line[], omitted: number) =>
    [...header, "", ...kept.map((l, i) => `[${i + 1}] ${l.text}`), ...(omitted > 0 ? [`${omitted} earlier events not shown.`] : [])].join("\n");

  // Drop oldest non-critical lines first, then oldest critical ones, until it fits.
  const dropOrder = [...lines0].sort((a, b) => Number(a.critical) - Number(b.critical) || a.newest - b.newest);
  const dropped = new Set<Line>();
  let omitted = 0;
  let text = render(lines0, 0);
  for (const l of dropOrder) {
    if (estimateTokens(text) <= budget) break;
    dropped.add(l);
    omitted += l.count;
    text = render(
      lines0.filter((x) => !dropped.has(x)),
      omitted,
    );
  }
  const lines = lines0.filter((x) => !dropped.has(x)).map((l, i): LogLine => ({ n: i + 1, ...l.data }));
  const head: LogHeader = { total: sorted.length, real, falseAlarms: falseAlarms.length, unacked, escalated, unreached, partial, byType: byCount(rules), falseAlarmList: falseAlarms };
  return { text, total: sorted.length, shown: sorted.length - omitted, omitted, tokens: estimateTokens(text), lines, header: head };
}
