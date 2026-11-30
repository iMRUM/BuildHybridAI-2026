import {
  FieldValue,
  Timestamp,
  type DocumentReference,
  type Firestore,
} from "firebase-admin/firestore";
import type { BatchResponse, MulticastMessage } from "firebase-admin/messaging";
import { logger } from "firebase-functions";

export type EventLike = {
  status: string;
  actions: { type: string }[];
  notifiedAt: unknown | null;
  ruleName: string;
  room: string;
  alertText: string | null;
};

/** P34: the voice check-in after a fall, when one ran. */
export type CheckinLike = { outcome?: unknown } | null | undefined;

export type EscalationLike = EventLike & {
  ack: unknown | null;
  escalatedAt: unknown | null;
  checkin?: CheckinLike;
};

const checkinOutcome = (ev: { checkin?: CheckinLike } | undefined): unknown => ev?.checkin?.outcome;

/**
 * Codes that mean the token will never work again: its device doc is pruned.
 * invalid-argument is deliberately absent: FCM also returns it for a bad payload.
 */
export const DEAD_TOKEN_CODES = [
  "messaging/registration-token-not-registered",
  "messaging/invalid-registration-token",
];

/** Push only for a confirmed event with a push action that has not been notified yet. */
export function shouldNotify(after: EventLike | undefined): boolean {
  if (!after) return false;
  if (after.status !== "confirmed") return false;
  if (!Array.isArray(after.actions) || !after.actions.some((a) => a?.type === "push")) return false;
  return after.notifiedAt == null;
}

/** Escalate only a confirmed, unacknowledged event with an escalate action not yet escalated. */
export function shouldEscalate(ev: EscalationLike | undefined): boolean {
  if (!ev) return false;
  if (ev.status !== "confirmed") return false;
  if (!Array.isArray(ev.actions) || !ev.actions.some((a) => a?.type === "escalate")) return false;
  if (checkinOutcome(ev) === "ok") return false; // the person said they are fine (P34)
  return ev.ack == null && ev.escalatedAt == null;
}

/** P34: escalate now, not after the delay: the check-in got no answer or a call for help. */
export function escalateNow(ev: EscalationLike | undefined): boolean {
  const o = checkinOutcome(ev);
  return (o === "needs-help" || o === "no-answer") && shouldEscalate(ev);
}

/** A text-only web push (no image), tagged by event and linking to its alert page. */
export function buildMessage(
  ev: EventLike,
  hid: string,
  eventId: string,
  tokens: string[],
  origin = "https://hearthguard-2026.web.app",
): MulticastMessage {
  return {
    tokens,
    data: { hid, eventId },
    webpush: {
      notification: {
        title: `${ev.ruleName} — ${ev.room}`,
        body: ev.alertText ?? ev.ruleName,
        tag: eventId,
        // The link and icon origin is the hosted web.app origin on purpose: it is the installed PWA's origin.
        icon: `${origin}/icons/icon-192.png`,
      },
      fcmOptions: { link: `${origin}/alerts/${hid}/${eventId}` },
    },
  };
}

/** The backup push: same shape, link and tag as `buildMessage`, with the escalation title and body. */
export function buildEscalationMessage(
  ev: EventLike,
  hid: string,
  eventId: string,
  tokens: string[],
  afterSec: number,
  origin?: string,
): MulticastMessage {
  const m = buildMessage(ev, hid, eventId, tokens, origin);
  const n = m.webpush!.notification!;
  n.title = `Backup alert: ${ev.ruleName} — ${ev.room}`;
  const text = ev.alertText ?? ev.ruleName;
  const o = checkinOutcome(ev as EscalationLike);
  n.body =
    o === "needs-help"
      ? `Asked for help at the voice check-in. ${text}`
      : o === "no-answer"
        ? `No answer to the voice check-in. ${text}`
        : `No one has responded for ${afterSec} s. ${text}`;
  return m;
}

/** Members who get pushes: primaries, plus the legacy `owner` role, which reads as primary. */
export function primaryUids(members: Record<string, string> | undefined): string[] {
  if (!members) return [];
  return Object.entries(members)
    .filter(([, role]) => role === "primary" || role === "owner")
    .map(([uid]) => uid);
}

/** Members who get the backup push: secondaries only. */
export function secondaryUids(members: Record<string, string> | undefined): string[] {
  if (!members) return [];
  return Object.entries(members)
    .filter(([, role]) => role === "secondary")
    .map(([uid]) => uid);
}

export type SendFn = (m: MulticastMessage) => Promise<BatchResponse>;

const LEASE_MS = 60_000;

type Claim = { state?: string; leaseUntil?: Timestamp };

export type NotifyKind = "primary" | "escalation";

/** P52: what an escalation achieved, stored next to `escalatedAt` so the phone never claims a send that did not happen. */
export type EscalationResult = "sent" | "no-devices" | "failed";

/** P61: what the primary push achieved, stored next to `notifiedAt` so the hub and phones can say when no phone got it. */
export type PrimaryResult = "sent" | "no-devices";

/** P60: each backup contact's escalation outcome, keyed by uid, written with `escalationResult`. */
export type RecipientResults = Record<string, EscalationResult>;

/**
 * P60: one result per recipient uid. `devices[i]` was sent `responses[i]`. A uid is `sent`
 * when any of its phones got the push, `failed` when all its sends failed, and
 * `no-devices` when it had no phone with alerts on.
 */
export function recipientResults(
  uids: string[],
  devices: { uid: string }[],
  responses: { success: boolean }[],
): RecipientResults {
  const out: RecipientResults = {};
  for (const uid of uids) out[uid] = "no-devices";
  devices.forEach((d, i) => {
    if (responses[i]?.success) out[d.uid] = "sent";
    else if (out[d.uid] !== "sent") out[d.uid] = "failed";
  });
  return out;
}

export type NotifyResult =
  | "skipped"
  | "already-sent"
  | "claimed-elsewhere"
  | "sent"
  | "no-devices"
  | "abandoned";

/** The per-kind pieces; the claim transaction and send path are shared. */
const KINDS = {
  primary: {
    claimId: (eventId: string) => eventId,
    stampField: "notifiedAt",
    resultField: "notifyResult",
    recipientsField: null,
    recipients: primaryUids,
    eligible: (ev: unknown) => shouldNotify(ev as EventLike | undefined),
    message: (ev: EventLike, hid: string, eventId: string, tokens: string[], _afterSec: number) =>
      buildMessage(ev, hid, eventId, tokens),
  },
  escalation: {
    claimId: (eventId: string) => `${eventId}__escalation`,
    stampField: "escalatedAt",
    resultField: "escalationResult",
    recipientsField: "escalationRecipients",
    recipients: secondaryUids,
    eligible: (ev: unknown) => shouldEscalate(ev as EscalationLike | undefined),
    message: (ev: EventLike, hid: string, eventId: string, tokens: string[], afterSec: number) =>
      buildEscalationMessage(ev, hid, eventId, tokens, afterSec),
  },
} as const;

/**
 * For the trigger: a live lease held by another invocation (which may have crashed)
 * must not end the trigger successfully, or Eventarc stops retrying and the push is
 * lost. Throwing keeps it retrying until the lease expires and it can re-claim, or
 * until the push is sent (then it sees `already-sent`).
 */
export function throwIfUnsettled(result: NotifyResult | string): void {
  if (result === "claimed-elsewhere") {
    throw new Error("push claim held by another invocation; retrying");
  }
}

/**
 * Releases a lease only if it is still this invocation's: state `sending` and the exact
 * `leaseUntil` it wrote. A slow invocation never deletes a newer claim or a `sent` one.
 */
export async function releaseLease(
  db: Firestore,
  claimRef: DocumentReference,
  myLease: Timestamp,
): Promise<void> {
  await db.runTransaction(async (tx) => {
    const snap = await tx.get(claimRef);
    const claim = snap.data() as Claim | undefined;
    if (claim?.state === "sending" && claim.leaseUntil?.isEqual(myLease)) {
      tx.delete(claimRef);
    }
  });
}

/**
 * Sends the push for one event at most once.
 *
 * A transaction claims `pushClaims/{eventId}` with a 60 s lease, so concurrent or
 * redelivered invocations do not double-send. Dead tokens are pruned. Success (or no
 * devices at all) stamps the kind's fields and marks the claim `sent`:
 * - primary: `notifiedAt` plus `notifyResult`;
 * - escalation: `escalatedAt` plus `escalationResult` plus `escalationRecipients` (P60).
 * If every send fails,
 * this invocation's lease is released and the error is thrown so the trigger retries.
 *
 * Returns `already-sent` when the claim is `sent` or `notifiedAt` is set, and
 * `claimed-elsewhere` while another invocation holds a live `sending` lease.
 */
export async function notifyEvent(
  db: Firestore,
  send: SendFn,
  hid: string,
  eventId: string,
  now = Date.now(),
  opts: { kind?: NotifyKind; afterSec?: number } = {},
): Promise<NotifyResult> {
  const kind = KINDS[opts.kind ?? "primary"];
  const household = db.doc(`households/${hid}`);
  const eventRef = household.collection("events").doc(eventId);
  const claimRef = household.collection("pushClaims").doc(kind.claimId(eventId));

  const myLease = Timestamp.fromMillis(now + LEASE_MS);
  const claimed = await db.runTransaction(async (tx) => {
    const [evSnap, claimSnap] = await Promise.all([tx.get(eventRef), tx.get(claimRef)]);
    const claim = claimSnap.data() as Claim | undefined;
    const ev = evSnap.data() as EventLike | undefined;
    if (claim?.state === "abandoned") return { outcome: "abandoned" as const };
    if (claim?.state === "sent" || evSnap.get(kind.stampField) != null) {
      return { outcome: "already-sent" as const };
    }
    if (claim?.state === "sending" && claim.leaseUntil && claim.leaseUntil.toMillis() > now) {
      return { outcome: "claimed-elsewhere" as const };
    }
    if (!kind.eligible(ev)) return { outcome: "skipped" as const };
    tx.set(claimRef, { state: "sending", leaseUntil: myLease });
    return { outcome: "claimed" as const, ev: ev! };
  });
  if (claimed.outcome !== "claimed") return claimed.outcome;
  const ev = claimed.ev;
  const release = () => releaseLease(db, claimRef, myLease);

  const markSent = async (result: PrimaryResult, recipients: RecipientResults) => {
    const batch = db.batch();
    batch.update(eventRef, {
      [kind.stampField]: FieldValue.serverTimestamp(),
      [kind.resultField]: result,
      ...(kind.recipientsField ? { [kind.recipientsField]: recipients } : {}),
    });
    batch.set(claimRef, { state: "sent" }, { merge: true });
    await batch.commit();
  };

  let devices: { ref: DocumentReference; token: string; uid: string }[];
  let uids: string[];
  try {
    const hh = await household.get();
    uids = kind.recipients(hh.get("members") as Record<string, string> | undefined);
    const snaps = await Promise.all(
      uids.map((uid) => household.collection(`members/${uid}/devices`).get()),
    );
    devices = snaps
      .flatMap((s, i) => s.docs.map((d) => ({ ref: d.ref, token: d.get("token") as unknown, uid: uids[i] })))
      .filter((d): d is { ref: DocumentReference; token: string; uid: string } =>
        typeof d.token === "string" && d.token.length > 0,
      );
  } catch (err) {
    await release();
    throw err;
  }

  if (devices.length === 0) {
    await markSent("no-devices", recipientResults(uids, [], []));
    logger.info("push", { hid, eventId, tokens: 0, success: 0, failure: 0 });
    return "no-devices";
  }

  let res: BatchResponse;
  try {
    res = await send(
      kind.message(ev, hid, eventId, devices.map((d) => d.token), opts.afterSec ?? 60),
    );
  } catch (err) {
    await release();
    throw err;
  }

  const dead = devices.filter((_, i) => {
    const r = res.responses[i];
    return r && !r.success && DEAD_TOKEN_CODES.includes(r.error?.code ?? "");
  });
  await Promise.all(dead.map((d) => d.ref.delete()));

  logger.info("push", {
    hid,
    eventId,
    tokens: devices.length,
    success: res.successCount,
    failure: res.failureCount,
  });

  if (res.successCount > 0) {
    await markSent("sent", recipientResults(uids, devices, res.responses));
    return "sent";
  }
  // Release the lease so the trigger's retry (which may come sooner than 60 s) can re-claim.
  await release();
  throw new Error("all sends failed");
}

/**
 * Gives up on an escalation (e.g. after repeated failures) so the sweep stops retrying it,
 * and records `escalationResult: "failed"` on the event unless it already has an outcome or
 * was acknowledged. It writes no `escalationRecipients`.
 * A claim that is already `sent` or `abandoned` is left alone. Returns whether it changed anything.
 */
export async function abandonEscalation(
  db: Firestore,
  hid: string,
  eventId: string,
): Promise<boolean> {
  const household = db.doc(`households/${hid}`);
  const claimRef = household.collection("pushClaims").doc(KINDS.escalation.claimId(eventId));
  const eventRef = household.collection("events").doc(eventId);
  const changed = await db.runTransaction(async (tx) => {
    const [snap, evSnap] = await Promise.all([tx.get(claimRef), tx.get(eventRef)]);
    const state = (snap.data() as Claim | undefined)?.state;
    if (state === "sent" || state === "abandoned") return false;
    tx.set(claimRef, { state: "abandoned" });
    // Not on an event acked meanwhile: nobody needs to hear it failed (P52 minor).
    if (
      evSnap.exists &&
      evSnap.get("ack") == null &&
      evSnap.get("escalatedAt") == null &&
      evSnap.get("escalationResult") == null
    ) {
      tx.update(eventRef, { escalationResult: "failed" satisfies EscalationResult });
    }
    return true;
  });
  if (changed) logger.error("escalation-abandoned", { hid, eventId });
  return changed;
}
