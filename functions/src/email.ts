/**
 * P111: alert emails, sent alongside push (never instead of it) to members who opted in.
 *
 * Same recipients as push (primaries for a confirmed event, secondaries for an escalation),
 * narrowed to members whose profile has `emailAlerts: true` and whose Auth account has a
 * verified address. The address is read from Auth at send time and never stored. Guest
 * households get none. Each kind has its own claim doc, so email and push never block,
 * delay or repeat each other.
 */
import { Timestamp, type Firestore } from "firebase-admin/firestore";
import { logger } from "firebase-functions";
import {
  buildEscalationMessage,
  buildMessage,
  primaryUids,
  releaseLease,
  secondaryUids,
  type EscalationLike,
  type EventLike,
  type NotifyKind,
} from "./notify.js";

export type MailMessage = { to: string; subject: string; text: string; html: string };
export type MailFn = (m: MailMessage) => Promise<void>;
export type GetUserFn = (uid: string) => Promise<{ email?: string; emailVerified: boolean } | null>;

export type EmailResult =
  | "disabled"
  | "skipped"
  | "already-sent"
  | "claimed-elsewhere"
  | "sent"
  | "no-recipients";

const LEASE_MS = 60_000;
/** Older events never get a first email: trigger retries can run for hours after a mail outage. */
const MAX_AGE_MS = 3_600_000;
type Claim = { state?: string; leaseUntil?: Timestamp };

const hasAction = (ev: EventLike, type: string) =>
  Array.isArray(ev.actions) && ev.actions.some((a) => a?.type === type);

/**
 * Like `shouldNotify` / `shouldEscalate`, but ignoring the push stamps (`notifiedAt`,
 * `escalatedAt`): the push may land before the email's claim reads the event. Callers
 * attempt email only where they attempt the push, so a later write never sends a first email.
 */
export function emailEligible(kind: NotifyKind, ev: EscalationLike | undefined): boolean {
  if (!ev || ev.status !== "confirmed") return false;
  // An acknowledged alert is handled: a trigger retry that lands later must not email it.
  if (kind === "primary") return hasAction(ev, "push") && ev.ack == null;
  if (!hasAction(ev, "escalate")) return false;
  if (ev.checkin?.outcome === "ok") return false;
  return ev.ack == null;
}

export const escapeHtml = (s: string) =>
  s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** The push's own title and body, so an email always says what the push says, plus the alert link. */
export function buildEmail(
  kind: NotifyKind,
  ev: EventLike,
  hid: string,
  eventId: string,
  to: string,
  afterSec: number,
): MailMessage {
  const push =
    kind === "primary"
      ? buildMessage(ev, hid, eventId, [])
      : buildEscalationMessage(ev, hid, eventId, [], afterSec);
  const n = push.webpush!.notification!;
  const link = push.webpush!.fcmOptions!.link!;
  const subject = n.title!;
  const body = n.body!;
  return {
    to,
    subject,
    text: `${body}\n\nOpen the alert: ${link}\n\nYou get this because you turned on email alerts in Hearthguard (People).`,
    html:
      `<p style="font-size:16px">${escapeHtml(body)}</p>` +
      `<p><a href="${escapeHtml(link)}">Open the alert</a></p>` +
      `<p style="color:#666;font-size:12px">You get this because you turned on email alerts in Hearthguard (People).</p>`,
  };
}

/** Who gets this kind's email: the push recipients who opted in and have a verified address. */
export async function emailRecipients(
  db: Firestore,
  getUser: GetUserFn,
  hid: string,
  kind: NotifyKind,
): Promise<{ uid: string; email: string }[]> {
  const household = db.doc(`households/${hid}`);
  const hh = await household.get();
  if (hh.get("anonymous") === true) return [];
  const members = hh.get("members") as Record<string, string> | undefined;
  const uids = kind === "primary" ? primaryUids(members) : secondaryUids(members);
  const found = await Promise.all(
    uids.map(async (uid) => {
      const profile = await household.collection("members").doc(uid).get();
      if (profile.get("emailAlerts") !== true) return null;
      const user = await getUser(uid);
      if (!user?.emailVerified || !user.email) return null;
      return { uid, email: user.email };
    }),
  );
  return found.filter((r): r is { uid: string; email: string } => r !== null);
}

const claimId = (kind: NotifyKind, eventId: string) =>
  kind === "primary" ? `${eventId}__email` : `${eventId}__escalation__email`;

/**
 * Sends this kind's email for one event at most once, under its own 60 s lease claim.
 * `mail === null` (SMTP secrets not set) returns `disabled` and touches nothing. If every
 * send fails, the lease is released and the error thrown so the caller can retry.
 */
export async function emailEvent(
  db: Firestore,
  mail: MailFn | null,
  getUser: GetUserFn,
  hid: string,
  eventId: string,
  now = Date.now(),
  opts: { kind?: NotifyKind; afterSec?: number } = {},
): Promise<EmailResult> {
  if (!mail) return "disabled";
  const kind = opts.kind ?? "primary";
  const household = db.doc(`households/${hid}`);
  const eventRef = household.collection("events").doc(eventId);
  const claimRef = household.collection("pushClaims").doc(claimId(kind, eventId));
  const myLease = Timestamp.fromMillis(now + LEASE_MS);

  const claimed = await db.runTransaction(async (tx) => {
    const [evSnap, claimSnap] = await Promise.all([tx.get(eventRef), tx.get(claimRef)]);
    const claim = claimSnap.data() as Claim | undefined;
    if (claim?.state === "sent" || claim?.state === "abandoned") return { outcome: "already-sent" as const };
    if (claim?.state === "sending" && claim.leaseUntil && claim.leaseUntil.toMillis() > now) {
      return { outcome: "claimed-elsewhere" as const };
    }
    const ev = evSnap.data() as EscalationLike | undefined;
    if (!emailEligible(kind, ev)) return { outcome: "skipped" as const };
    const createdAt = evSnap.get("createdAt");
    if (createdAt instanceof Timestamp && createdAt.toMillis() < now - MAX_AGE_MS) {
      return { outcome: "skipped" as const };
    }
    tx.set(claimRef, { state: "sending", leaseUntil: myLease });
    return { outcome: "claimed" as const, ev: ev! };
  });
  if (claimed.outcome !== "claimed") return claimed.outcome;

  let recipients: { uid: string; email: string }[];
  try {
    recipients = await emailRecipients(db, getUser, hid, kind);
  } catch (err) {
    await releaseLease(db, claimRef, myLease);
    throw err;
  }

  const settled = await Promise.allSettled(
    recipients.map((r) => mail(buildEmail(kind, claimed.ev, hid, eventId, r.email, opts.afterSec ?? 60))),
  );
  const results: Record<string, "sent" | "failed"> = {};
  recipients.forEach((r, i) => {
    const s = settled[i];
    results[r.uid] = s.status === "fulfilled" ? "sent" : "failed";
    if (s.status === "rejected") {
      // The SMTP code is enough to diagnose (EAUTH = bad app password); the message can hold the address.
      const e = s.reason as { code?: unknown; responseCode?: unknown } | null;
      logger.warn("email-failed", { hid, eventId, kind, uid: r.uid, code: e?.code ?? null, responseCode: e?.responseCode ?? null });
    }
  });
  const sent = Object.values(results).filter((v) => v === "sent").length;
  logger.info("email", { hid, eventId, kind, recipients: recipients.length, sent, failed: recipients.length - sent });

  if (recipients.length > 0 && sent === 0) {
    await releaseLease(db, claimRef, myLease);
    throw new Error("all emails failed");
  }
  await claimRef.set({ state: "sent", results });
  return recipients.length === 0 ? "no-recipients" : "sent";
}
