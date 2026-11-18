import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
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
