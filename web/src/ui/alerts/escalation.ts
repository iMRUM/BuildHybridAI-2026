import type { EscalationResult, EventDoc } from "../../rules/model";

/** What the alert detail says about escalation to the household's backup contacts. */
export type EscalationInput = {
  severity: EventDoc["severity"];
  ack: EventDoc["ack"];
  createdAtMs: number | null;
  escalatedAtMs: number | null;
  escalateAfterSec: number;
  /** Display names of the household's secondary members other than the viewer ("" when a profile has none). */
  backupNames: string[];
  viewerRole: "primary" | "secondary";
  /** The backend will escalate this event: it is confirmed and its rule has an escalate action. */
  escalates: boolean;
  /** What the backend's escalation achieved (P52); null on events from before it, or not yet escalated. */
  result: EscalationResult | null;
  /** Each backup contact's outcome, keyed by uid (P60); null on events from before it and on a give-up. */
  recipients: Record<string, EscalationResult> | null;
  /** Display names by uid of the household's secondary members other than the viewer ("" when a profile has none). */
  nameOf: Record<string, string>;
  viewerUid: string;
};

/** Why an escalation reached nobody: no backup device had alerts on, or every send failed. */
export type UnreachedWhy = "no-devices" | "failed";

/** Backups the escalation missed, for one reason (P60). */
export type MissedGroup = { who: string; why: UnreachedWhy; count: number };

export type EscalationLine =
  | { kind: "none" }
  | { kind: "countdown"; who: string; remaining: string }
  | { kind: "sending"; who: string }
  | { kind: "sent"; who: string; at: string }
  | { kind: "partial"; sentTo: string; at: string; missed: MissedGroup[] }
  | { kind: "to-you"; remaining: string }
  | { kind: "to-you-sending" }
  | { kind: "came-to-you" }
  | { kind: "unreached"; who: string; why: UnreachedWhy; count: number }
  | { kind: "missed-you"; why: UnreachedWhy }
  | { kind: "no-backup" };

/** The escalation function ignores events older than this (functions/src/escalate.ts MAX_AGE_MS). */
const MAX_AGE_MS = 3_600_000;

/** Whether the backend's escalation function will act on this event (functions/src/notify.ts shouldEscalate). */
export function willEscalate(ev: Pick<EventDoc, "status" | "actions">): boolean {
  return ev.status === "confirmed" && ev.actions.some((a) => a.type === "escalate");
}

/** Clock time in the viewer's locale, without a leading zero on the hour ("5:03 PM", "17:03"). */
export function clockTime(ms: number): string {
  return new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

/** Milliseconds left as "m:ss", rounded up to whole seconds, never negative. */
export function formatRemaining(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function whoOf(names: string[]): string {
  if (names.length === 1) return names[0].trim() || "your backup contact";
  return "your backup contacts";
}

const UNNAMED = "a backup contact";

/** "Dana", "Dana and Sam", "Dana, Sam and Lee"; unnamed ones read "a backup contact", or "2 backup contacts" when none has a name. */
export function joinNames(names: string[]): string {
  const named = names.map((n) => n.trim()).filter(Boolean);
  const unnamed = names.length - named.length;
  if (named.length === 0) return unnamed === 1 ? UNNAMED : `${unnamed} backup contacts`;
  const parts = [...named, ...(unnamed === 0 ? [] : [unnamed === 1 ? UNNAMED : `${unnamed} other backup contacts`])];
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}`;
}

/** Named backups alphabetically (ignoring case, uid breaks ties), then unnamed ones (P64). */
function byName(nameOf: (uid: string) => string) {
  return (a: string, b: string): number => {
    const na = nameOf(a).trim();
    const nb = nameOf(b).trim();
    if (!na !== !nb) return na ? -1 : 1;
    return na.localeCompare(nb, undefined, { sensitivity: "base" }) || (a < b ? -1 : a > b ? 1 : 0);
  };
}

/** The settled line for a primary viewer from the per-recipient map (P60); names are listed alphabetically. */
function fromRecipients(i: EscalationInput, recipients: Record<string, EscalationResult>): EscalationLine {
  const nameOf = (uid: string) => i.nameOf[uid] ?? "";
  const uids = Object.keys(recipients).sort(byName(nameOf));
  const sent = uids.filter((u) => recipients[u] === "sent");
  const groups: MissedGroup[] = (["no-devices", "failed"] as const)
    .map((why) => {
      const us = uids.filter((u) => recipients[u] === why);
      return { who: joinNames(us.map(nameOf)), why, count: us.length };
    })
    .filter((g) => g.count > 0);
  const at = i.escalatedAtMs !== null ? clockTime(i.escalatedAtMs) : "";
  if (groups.length === 0) return { kind: "sent", who: joinNames(sent.map(nameOf)), at };
  if (sent.length === 0) {
    const missed = uids.filter((u) => recipients[u] !== "sent");
    const why: UnreachedWhy = groups.length === 1 ? groups[0].why : "failed";
    return { kind: "unreached", who: joinNames(missed.map(nameOf)), why, count: missed.length };
  }
  return { kind: "partial", sentTo: joinNames(sent.map(nameOf)), at, missed: groups };
}

export function escalationLine(i: EscalationInput, now: number): EscalationLine {
  if (i.severity !== "critical" || i.ack !== null || !i.escalates) return { kind: "none" };
  const secondary = i.viewerRole === "secondary";
  const why: UnreachedWhy | null = i.result === "no-devices" || i.result === "failed" ? i.result : null;
  // "failed" comes without escalatedAt: the backend gave up, so it is settled too.
  if (i.escalatedAtMs !== null || why === "failed") {
    const map = i.recipients && Object.keys(i.recipients).length > 0 ? i.recipients : null;
    if (secondary) {
      // P60: the viewer's own outcome when the backend recorded one.
      const mine = map?.[i.viewerUid];
      if (mine) return mine === "sent" ? { kind: "came-to-you" } : { kind: "missed-you", why: mine };
      // Not tried (became a backup after it was sent): never claim it came to them.
      if (map) return { kind: "none" };
      return why ? { kind: "missed-you", why } : { kind: "came-to-you" };
    }
    if (map && i.escalatedAtMs !== null) return fromRecipients(i, map);
    if (i.backupNames.length === 0) return { kind: "no-backup" };
    // Never claim a send that reached no device.
    if (why) return { kind: "unreached", who: whoOf(i.backupNames), why, count: i.backupNames.length };
    return { kind: "sent", who: whoOf(i.backupNames), at: clockTime(i.escalatedAtMs!) };
  }
  const created = i.createdAtMs ?? now;
  if (now - created > MAX_AGE_MS) return { kind: "none" }; // too old: the backend will not send it
  const deadline = created + i.escalateAfterSec * 1000;
  if (secondary) return now >= deadline ? { kind: "to-you-sending" } : { kind: "to-you", remaining: formatRemaining(deadline - now) };
  if (i.backupNames.length === 0) return { kind: "no-backup" };
  const who = whoOf(i.backupNames);
  if (now >= deadline) return { kind: "sending", who };
  return { kind: "countdown", who, remaining: formatRemaining(deadline - now) };
}
