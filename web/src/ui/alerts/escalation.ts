import type { EventDoc } from "../../rules/model";

/** What the alert detail says about escalation to the household's backup contacts. */
export type EscalationInput = {
  severity: EventDoc["severity"];
  ack: EventDoc["ack"];
  createdAtMs: number | null;
  escalatedAtMs: number | null;
  escalateAfterSec: number;
  /** Secondary members' display names ("" when a profile has none). */
  backupNames: string[];
  viewerRole: "primary" | "secondary";
};

export type EscalationLine =
  | { kind: "none" }
  | { kind: "countdown"; who: string; remaining: string }
  | { kind: "sending"; who: string }
  | { kind: "sent"; who: string; at: string }
  | { kind: "came-to-you" }
  | { kind: "no-backup" };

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
  if (i.severity !== "critical" || i.ack !== null) return { kind: "none" };
  if (i.escalatedAtMs !== null) {
    if (i.viewerRole === "secondary") return { kind: "came-to-you" };
    const at = clockTime(i.escalatedAtMs);
    return { kind: "sent", who: i.backupNames.length ? whoOf(i.backupNames) : "your backup contact", at };
  }
  if (i.backupNames.length === 0) return { kind: "no-backup" };
  const who = whoOf(i.backupNames);
  const deadline = (i.createdAtMs ?? now) + i.escalateAfterSec * 1000;
  if (now >= deadline) return { kind: "sending", who };
  return { kind: "countdown", who, remaining: formatRemaining(deadline - now) };
}
