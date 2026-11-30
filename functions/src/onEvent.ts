import type { Firestore } from "firebase-admin/firestore";
import { emailEvent, type GetUserFn, type MailFn } from "./email.js";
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
 *
 * P111: with `email`, each push also gets its email twin under the same condition, with its
 * own claim, so a failed email never fails or repeats the push (the retry finds it settled).
 */
export async function handleEventWritten(
  db: Firestore,
  send: SendFn,
  hid: string,
  eventId: string,
  after: EscalationLike | undefined,
  email?: { mail: MailFn | null; getUser: GetUserFn },
): Promise<void> {
  // Both run, so a primary push still held by another invocation never delays the early backup push.
  const results = await Promise.allSettled([
    shouldNotify(after) ? notifyEvent(db, send, hid, eventId).then(throwIfUnsettled) : null,
    escalateNow(after)
      ? notifyEvent(db, send, hid, eventId, Date.now(), { kind: "escalation", afterSec: 0 }).then(throwIfUnsettled)
      : null,
    email && shouldNotify(after) ? emailEvent(db, email.mail, email.getUser, hid, eventId).then(throwIfUnsettled) : null,
    email && escalateNow(after)
      ? emailEvent(db, email.mail, email.getUser, hid, eventId, Date.now(), { kind: "escalation", afterSec: 0 }).then(
          throwIfUnsettled,
        )
      : null,
  ]);
  const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
  if (failed) throw failed.reason; // the trigger retries; settled claims make the retry a no-op
}
