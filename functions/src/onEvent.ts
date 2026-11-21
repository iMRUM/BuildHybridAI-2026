import type { Firestore } from "firebase-admin/firestore";
import {
  escalateNow,
  notifyEvent,
  shouldNotify,
  throwIfUnsettled,
  type EscalationLike,
  type SendFn,
} from "./notify.js";

/**
 * One event write: the primary push for a newly confirmed event, and (P34) the backup push at
 * once when the voice check-in got no answer or a call for help. The two are independent; the
 * escalation claim keeps the trigger and the minute sweep from both sending.
 */
export async function handleEventWritten(
  db: Firestore,
  send: SendFn,
  hid: string,
  eventId: string,
  after: EscalationLike | undefined,
): Promise<void> {
  // Both run, so a primary push still held by another invocation never delays the early backup push.
  const results = await Promise.allSettled([
    shouldNotify(after) ? notifyEvent(db, send, hid, eventId).then(throwIfUnsettled) : null,
    escalateNow(after)
      ? notifyEvent(db, send, hid, eventId, Date.now(), { kind: "escalation", afterSec: 0 }).then(throwIfUnsettled)
      : null,
  ]);
  const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
  if (failed) throw failed.reason; // the trigger retries; settled claims make the retry a no-op
}
