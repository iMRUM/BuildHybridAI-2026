import { useState } from "react";
import type { EventDoc } from "../../rules/model";
import { clockTime } from "../alerts/escalation";
import { reachedNoPhone } from "../alerts/noPhone";
import { isOpenAlert } from "./EventTimeline";

/** Newest first; an event still waiting for its server time counts as the newest. */
const createdMs = (e: EventDoc) => e.createdAt?.toMillis() ?? Number.POSITIVE_INFINITY;

/** P61: the newest open alert whose push reached no phone, or null. */
export function noPhoneTarget(events: EventDoc[]): EventDoc | null {
  let best: EventDoc | null = null;
  for (const e of events) {
    if (!isOpenAlert(e) || !reachedNoPhone(e)) continue;
    if (!best || createdMs(e) > createdMs(best)) best = e;
  }
  return best;
}

/** P61: tells the hub that its last alert reached no phone, until it is acknowledged or dismissed in this tab. */
export function NoPhoneBanner({ events }: { events: EventDoc[] }) {
  // Dismiss hides this alert and every older one; only a newer alert brings the banner back.
  // An alert still waiting for its server time is stamped with the click time.
  const [dismissed, setDismissed] = useState<{ id: string; ms: number } | null>(null);
  const e = noPhoneTarget(events);
  if (!e) return null;
  if (dismissed && (e.id === dismissed.id || createdMs(e) <= dismissed.ms)) return null;
  const dismiss = () => setDismissed({ id: e.id, ms: e.createdAt?.toMillis() ?? Date.now() });
  const at = e.createdAt ? clockTime(e.createdAt.toMillis()) : "just now";
  return (
    // During a fire this is urgent, so it is announced at once.
    <p className="banner warn" role={e.severity === "critical" ? "alert" : "status"}>
      No phone got the last alert: {e.ruleName} — {e.room}, {at}. Turn on alerts on a phone so the next one reaches you.{" "}
      <button className="link" onClick={dismiss}>Dismiss</button>
    </p>
  );
}
