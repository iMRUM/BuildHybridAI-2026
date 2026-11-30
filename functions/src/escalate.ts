import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { logger } from "firebase-functions";
import { emailEvent, type GetUserFn, type MailFn } from "./email.js";
import {
  abandonEscalation,
  notifyEvent,
  shouldEscalate,
  type EscalationLike,
  type SendFn,
} from "./notify.js";

export type Due = { hid: string; eventId: string; dueAt: number; afterSec: number };

const MAX_AGE_MS = 3_600_000; // events older than 1 h are ignored
const RETRY_WINDOW_MS = 600_000; // retries stop 10 min after dueAt
const LOOKAHEAD_MS = 60_000; // one sweep covers the next minute
const DEFAULT_AFTER_SEC = 60;

/** Splits candidates into: send now, wait then send, abandon. Anything due later is left for the next run. */
export function planSweep(
  candidates: Due[],
  runStart: number,
): { now: Due[]; wait: Due[]; abandon: Due[] } {
  const plan = { now: [] as Due[], wait: [] as Due[], abandon: [] as Due[] };
  for (const c of candidates) {
    if (runStart > c.dueAt + RETRY_WINDOW_MS) plan.abandon.push(c);
    else if (c.dueAt <= runStart) plan.now.push(c);
    else if (c.dueAt < runStart + LOOKAHEAD_MS) plan.wait.push(c);
  }
  return plan;
}

/** `unreached`: escalated, but no backup device held a push token (P52). */
export type SweepCounts = {
  sent: number;
  unreached: number;
  skipped: number;
  abandoned: number;
  failed: number;
  /** P111: escalation emails that failed. Not retried: the next sweep lists only events with `escalatedAt == null`. */
  emailFailed: number;
};

/**
 * One pass of the escalation sweep. Never throws on a single bad event; `notifyEvent`
 * re-reads the event in its claim transaction, so an ack that lands while waiting wins.
 */
export async function runSweep(
  db: Firestore,
  send: SendFn,
  opts: {
    now?: () => number;
    sleep?: (ms: number) => Promise<void>;
    email?: { mail: MailFn | null; getUser: GetUserFn };
  } = {},
): Promise<SweepCounts> {
  const clock = opts.now ?? Date.now;
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const runStart = clock();
  const counts: SweepCounts = { sent: 0, unreached: 0, skipped: 0, abandoned: 0, failed: 0, emailFailed: 0 };

  const snap = await db
    .collectionGroup("events")
    .where("status", "==", "confirmed")
    .where("escalatedAt", "==", null)
    .where("createdAt", ">=", Timestamp.fromMillis(runStart - MAX_AGE_MS))
    .get();

  const delays = new Map<string, number>(); // hid -> escalateAfterSec, read once per run
  const candidates: Due[] = [];
  for (const doc of snap.docs) {
    try {
      if (!shouldEscalate(doc.data() as EscalationLike)) continue;
      const hid = doc.ref.parent.parent?.id;
      const createdAt = doc.get("createdAt");
      if (!hid || !(createdAt instanceof Timestamp)) continue;
      let afterSec = delays.get(hid);
      if (afterSec === undefined) {
        const raw = (await db.doc(`households/${hid}`).get()).get("settings.escalateAfterSec");
        afterSec = typeof raw === "number" && Number.isFinite(raw) && raw >= 0 ? raw : DEFAULT_AFTER_SEC;
        delays.set(hid, afterSec);
      }
      candidates.push({
        hid,
        eventId: doc.id,
        dueAt: createdAt.toMillis() + afterSec * 1000,
        afterSec,
      });
    } catch (err) {
      counts.failed++;
      logger.error("escalation-candidate-failed", { path: doc.ref.path, err: String(err) });
    }
  }

  const plan = planSweep(candidates, runStart);

  const push = async (c: Due) => {
    try {
      const r = await notifyEvent(db, send, c.hid, c.eventId, clock(), {
        kind: "escalation",
        afterSec: c.afterSec,
      });
      if (r === "sent") counts.sent++;
      else if (r === "no-devices") counts.unreached++;
      else counts.skipped++;
    } catch (err) {
      counts.failed++;
      logger.error("escalation-failed", { hid: c.hid, eventId: c.eventId, err: String(err) });
    }
  };

  // P111: the email twin runs beside the push, so neither waits on or fails the other.
  const email = async (c: Due) => {
    if (!opts.email) return;
    try {
      await emailEvent(db, opts.email.mail, opts.email.getUser, c.hid, c.eventId, clock(), {
        kind: "escalation",
        afterSec: c.afterSec,
      });
    } catch (err) {
      counts.emailFailed++;
      logger.error("escalation-email-failed", { hid: c.hid, eventId: c.eventId, err: String(err) });
    }
  };

  // Emails are started beside each push but awaited only at the end of the run, so a slow
  // SMTP send never delays the next waiting event's push (final review I1).
  const emails: Promise<void>[] = [];
  const attempt = async (c: Due) => {
    emails.push(email(c));
    await push(c);
  };

  // Runs alongside the sends so stale events never delay fresh escalations. Only a real
  // change counts: an already-abandoned (or sent) claim is left alone.
  const abandon = async (c: Due) => {
    try {
      if (await abandonEscalation(db, c.hid, c.eventId)) counts.abandoned++;
    } catch (err) {
      counts.failed++;
      logger.error("escalation-abandon-failed", { hid: c.hid, eventId: c.eventId, err: String(err) });
    }
  };

  const waiting = [...plan.wait].sort((a, b) => a.dueAt - b.dueAt);
  const waitLoop = (async () => {
    for (const c of waiting) {
      try {
        const ms = c.dueAt - clock();
        if (ms > 0) await sleep(ms);
      } catch (err) {
        logger.error("escalation-sleep-failed", { err: String(err) });
      }
      await attempt(c);
    }
  })();

  await Promise.all([...plan.now.map(attempt), ...plan.abandon.map(abandon), waitLoop]);
  await Promise.all(emails); // each email catches its own failure
  return counts;
}
