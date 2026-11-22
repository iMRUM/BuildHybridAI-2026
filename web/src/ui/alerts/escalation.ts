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
};

/** Why an escalation reached nobody: no backup device had alerts on, or every send failed. */
export type UnreachedWhy = "no-devices" | "failed";

export type EscalationLine =
  | { kind: "none" }
  | { kind: "countdown"; who: string; remaining: string }
  | { kind: "sending"; who: string }
  | { kind: "sent"; who: string; at: string }
  | { kind: "to-you"; remaining: string }
  | { kind: "to-you-sending" }
  | { kind: "came-to-you" }
  | { kind: "unreached"; who: string; why: UnreachedWhy }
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

export function escalationLine(i: EscalationInput, now: number): EscalationLine {
  if (i.severity !== "critical" || i.ack !== null || !i.escalates) return { kind: "none" };
  const secondary = i.viewerRole === "secondary";
  const why: UnreachedWhy | null = i.result === "no-devices" || i.result === "failed" ? i.result : null;
  // "failed" comes without escalatedAt: the backend gave up, so it is settled too.
  if (i.escalatedAtMs !== null || why === "failed") {
    if (secondary) return why ? { kind: "missed-you", why } : { kind: "came-to-you" };
    if (i.backupNames.length === 0) return { kind: "no-backup" };
    // Never claim a send that reached no device.
    if (why) return { kind: "unreached", who: whoOf(i.backupNames), why };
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
