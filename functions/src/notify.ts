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

/** Members who get pushes: primaries, plus the legacy `owner` role, which reads as primary. */
export function primaryUids(members: Record<string, string> | undefined): string[] {
  if (!members) return [];
  return Object.entries(members)
    .filter(([, role]) => role === "primary" || role === "owner")
    .map(([uid]) => uid);
}

export type SendFn = (m: MulticastMessage) => Promise<BatchResponse>;

const LEASE_MS = 60_000;

type Claim = { state?: string; leaseUntil?: Timestamp };

export type NotifyResult = "skipped" | "already-sent" | "claimed-elsewhere" | "sent" | "no-devices";

/**
 * For the trigger: a live lease held by another invocation (which may have crashed)
 * must not end the trigger successfully, or Eventarc stops retrying and the push is
 * lost. Throwing keeps it retrying until the lease expires and it can re-claim, or
 * until the push is sent (then it sees `already-sent`).
 */
export function throwIfUnsettled(result: NotifyResult): void {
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
 * devices at all) stamps `notifiedAt` and marks the claim `sent`. If every send fails,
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
): Promise<NotifyResult> {
  const household = db.doc(`households/${hid}`);
  const eventRef = household.collection("events").doc(eventId);
  const claimRef = household.collection("pushClaims").doc(eventId);

  const myLease = Timestamp.fromMillis(now + LEASE_MS);
  const claimed = await db.runTransaction(async (tx) => {
    const [evSnap, claimSnap] = await Promise.all([tx.get(eventRef), tx.get(claimRef)]);
    const claim = claimSnap.data() as Claim | undefined;
    const ev = evSnap.data() as EventLike | undefined;
    if (claim?.state === "sent" || ev?.notifiedAt != null) {
      return { outcome: "already-sent" as const };
    }
    if (claim?.state === "sending" && claim.leaseUntil && claim.leaseUntil.toMillis() > now) {
      return { outcome: "claimed-elsewhere" as const };
    }
    if (!shouldNotify(ev)) return { outcome: "skipped" as const };
    tx.set(claimRef, { state: "sending", leaseUntil: myLease });
    return { outcome: "claimed" as const, ev: ev! };
  });
  if (claimed.outcome !== "claimed") return claimed.outcome;
  const ev = claimed.ev;
  const release = () => releaseLease(db, claimRef, myLease);

  const markSent = async () => {
    const batch = db.batch();
    batch.update(eventRef, { notifiedAt: FieldValue.serverTimestamp() });
    batch.set(claimRef, { state: "sent" }, { merge: true });
    await batch.commit();
  };

  let devices: { ref: DocumentReference; token: string }[];
  try {
    const hh = await household.get();
    const uids = primaryUids(hh.get("members") as Record<string, string> | undefined);
    const snaps = await Promise.all(
      uids.map((uid) => household.collection(`members/${uid}/devices`).get()),
    );
    devices = snaps
      .flatMap((s) => s.docs)
      .map((d) => ({ ref: d.ref, token: d.get("token") as unknown }))
      .filter((d): d is { ref: DocumentReference; token: string } =>
        typeof d.token === "string" && d.token.length > 0,
      );
  } catch (err) {
    await release();
    throw err;
  }

  if (devices.length === 0) {
    await markSent();
    logger.info("push", { hid, eventId, tokens: 0, success: 0, failure: 0 });
    return "no-devices";
  }

  let res: BatchResponse;
  try {
    res = await send(buildMessage(ev, hid, eventId, devices.map((d) => d.token)));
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
    await markSent();
    return "sent";
  }
  // Release the lease so the trigger's retry (which may come sooner than 60 s) can re-claim.
  await release();
  throw new Error("all sends failed");
}
