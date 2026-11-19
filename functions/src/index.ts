import { initializeApp } from "firebase-admin/app";
import { getFirestore, type Firestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { onCall, type CallableRequest } from "firebase-functions/v2/https";
import { logger } from "firebase-functions";
import { runSweep } from "./escalate.js";
import * as members from "./members.js";
import { toHttpsError, type Caller } from "./members.js";
import { notifyEvent, shouldNotify, throwIfUnsettled, type EventLike } from "./notify.js";

initializeApp();

export const onEventWritten = onDocumentWritten(
  { document: "households/{hid}/events/{eventId}", region: "us-central1", retry: true },
  async (event) => {
    const after = event.data?.after.data() as EventLike | undefined;
    if (!shouldNotify(after)) return;
    const { hid, eventId } = event.params;
    const result = await notifyEvent(
      getFirestore(),
      (m) => getMessaging().sendEachForMulticast(m),
      hid,
      eventId,
    );
    throwIfUnsettled(result);
  },
);

export const escalateSweep = onSchedule(
  { schedule: "every 1 minutes", region: "us-central1", timeoutSeconds: 120 },
  async () => {
    const counts = await runSweep(getFirestore(), (m) => getMessaging().sendEachForMulticast(m));
    logger.info("escalate-sweep", counts);
  },
);

/** `req.auth` as a Caller; anonymous means the Firebase anonymous sign-in provider. */
function callerOf(req: CallableRequest): Caller | null {
  if (!req.auth) return null;
  return {
    uid: req.auth.uid,
    anonymous: req.auth.token.firebase?.sign_in_provider === "anonymous",
  };
}

type Core<R> = (db: Firestore, caller: Caller | null, data: unknown) => Promise<R>;

/** A thin onCall wrapper: maps auth to a Caller and a MemberError to an HttpsError. */
function memberCallable<R>(core: Core<R>) {
  return onCall({ region: "us-central1" }, async (req) => {
    try {
      return await core(getFirestore(), callerOf(req), req.data);
    } catch (e) {
      throw toHttpsError(e);
    }
  });
}

export const createInvite = memberCallable(members.createInvite);
export const previewInvite = memberCallable(members.previewInvite);
export const revokeInvite = memberCallable(members.revokeInvite);
export const acceptInvite = memberCallable(members.acceptInvite);
export const setMemberRole = memberCallable(members.setMemberRole);
export const removeMember = memberCallable(members.removeMember);
