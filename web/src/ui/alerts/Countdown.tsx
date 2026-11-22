import { useEffect, useState } from "react";
import { Link } from "react-router";
import type { EventDoc } from "../../rules/model";
import type { Household } from "../../household/household";
import { escalationLine, willEscalate } from "./escalation";

type Props = {
  event: EventDoc;
  household: Pick<Household, "settings" | "myRole">;
  /** Secondary members' display names. */
  names: string[];
  clock?: () => number;
};

/** The escalation box on a critical alert: countdown, sending, sent, couldn't reach, or no backup contact. */
export function Countdown({ event: ev, household, names, clock = Date.now }: Props) {
  const [now, setNow] = useState(clock);
  const line = escalationLine(
    {
      severity: ev.severity,
      ack: ev.ack,
      createdAtMs: ev.createdAt ? ev.createdAt.toMillis() : null,
      escalatedAtMs: ev.escalatedAt ? ev.escalatedAt.toMillis() : null,
      escalateAfterSec: household.settings.escalateAfterSec,
      backupNames: names,
      viewerRole: household.myRole,
      escalates: willEscalate(ev),
      result: ev.escalationResult ?? null,
    },
    now,
  );
  const ticking = line.kind === "countdown" || line.kind === "sending" || line.kind === "to-you" || line.kind === "to-you-sending";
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
      body =
        line.why === "no-devices"
          ? `Couldn't reach ${line.who}. Alerts aren't turned on on their ${names.length > 1 ? "phones" : "phone"}.`
          : `Couldn't reach ${line.who}.`;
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
