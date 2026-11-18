import { initializeApp } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";
import { getMessaging } from "firebase-admin/messaging";
import { onDocumentWritten } from "firebase-functions/v2/firestore";
import { onSchedule } from "firebase-functions/v2/scheduler";
import { logger } from "firebase-functions";
import { runSweep } from "./escalate.js";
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
