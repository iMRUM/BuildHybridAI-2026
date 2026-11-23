import { useEffect, useState } from "react";
import { Link } from "react-router";
import type { EventDoc } from "../../rules/model";
import type { Household } from "../../household/household";
import { escalationLine, willEscalate, type UnreachedWhy } from "./escalation";

type Props = {
  event: EventDoc;
  household: Pick<Household, "settings" | "myRole">;
  /** Secondary members other than the viewer, with display names ("" when a profile has none). */
  backups: { uid: string; name: string }[];
  viewerUid: string;
  clock?: () => number;
  /** The detail screen's clock (ms), used when this box is not ticking. */
  now?: number;
};

/** "Couldn't reach Sam." plus why, when no phone had alerts on. */
function unreachedText(g: { who: string; why: UnreachedWhy; count: number }): string {
  return g.why === "no-devices"
    ? `Couldn't reach ${g.who}. Alerts aren't turned on on their ${g.count > 1 ? "phones" : "phone"}.`
    : `Couldn't reach ${g.who}.`;
}

/** The escalation box on a critical alert: countdown, sending, sent, couldn't reach, or no backup contact. */
export function Countdown({ event: ev, household, backups, viewerUid, clock = Date.now, now: screenNow = 0 }: Props) {
  const [own, setNow] = useState(clock);
  // The 1 s ticker runs only while counting down; otherwise the detail screen's 5 s clock moves time on,
  // so a send the backend never confirms still ends after the escalation window (P43 final review).
  const now = Math.max(own, screenNow);
  const line = escalationLine(
    {
      severity: ev.severity,
      ack: ev.ack,
      createdAtMs: ev.createdAt ? ev.createdAt.toMillis() : null,
      escalatedAtMs: ev.escalatedAt ? ev.escalatedAt.toMillis() : null,
      escalateAfterSec: household.settings.escalateAfterSec,
      backupNames: backups.map((b) => b.name),
      viewerRole: household.myRole,
      escalates: willEscalate(ev),
      result: ev.escalationResult ?? null,
      recipients: ev.escalationRecipients ?? null,
      nameOf: Object.fromEntries(backups.map((b) => [b.uid, b.name])),
      viewerUid,
    },
    now,
  );
  // Only a running countdown needs the 1 s clock; "Sending…" changes when the event does (P43).
  const ticking = line.kind === "countdown" || line.kind === "to-you";
  useEffect(() => {
    if (!ticking) return;
    setNow(clock());
    const t = setInterval(() => setNow(clock()), 1000);
    return () => clearInterval(t);
  }, [ticking, clock]);

  if (line.kind === "none") return null;
  let body;
  switch (line.kind) {
    case "countdown":
      body = (
        <>
          If nobody answers, {line.who} gets this alert in <span className="tabular">{line.remaining}</span>.
        </>
      );
      break;
    case "sending":
      body = `Sending to ${line.who}…`;
      break;
    case "to-you":
      body = (
        <>
          If nobody answers, this comes to you in <span className="tabular">{line.remaining}</span>.
        </>
      );
      break;
    case "to-you-sending":
      body = "Nobody has answered yet, so this is coming to you.";
      break;
    case "sent":
      body = `Sent to ${line.who} at ${line.at}.`;
      break;
    case "unreached":
      body = unreachedText(line);
      break;
    case "partial":
      body = [`Sent to ${line.sentTo} at ${line.at}.`, ...line.missed.map(unreachedText)].join(" ");
      break;
    case "missed-you":
      body =
        line.why === "no-devices"
          ? "Nobody answered in time, but this didn't reach your phone. Alerts are off on it."
          : "Nobody answered in time, but this didn't reach your phone.";
      break;
    case "came-to-you":
      body = "Nobody answered in time, so this came to you.";
      break;
    case "no-backup":
      body = (
        <>
          No backup contact yet.
          {household.myRole === "primary" && (
            <>
              {" "}
              <Link to="/household">Add one</Link>
            </>
          )}
        </>
      );
  }
  // Not a live region: it ticks every second, and a screen reader would read every tick.
  return <p className="escalation">{body}</p>;
}
