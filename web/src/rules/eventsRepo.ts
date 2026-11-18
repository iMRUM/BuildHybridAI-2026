import {
  addDoc,
  collection,
  doc,
  limit as limitTo,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  type Firestore,
  type Unsubscribe,
} from "firebase/firestore";
import type { AckKind, CloudVerdict, EventDoc, EventInput } from "./model";

const eventsCol = (db: Firestore, hid: string) => collection(db, `households/${hid}/events`);
const eventRef = (db: Firestore, hid: string, id: string) => doc(db, `households/${hid}/events/${id}`);

/** The hub (a primary) records an event. Push and escalation fields start empty. */
export async function createEvent(db: Firestore, hid: string, input: EventInput): Promise<string> {
  const ref = await addDoc(eventsCol(db, hid), {
    ...input,
    createdAt: serverTimestamp(),
    ack: null,
    notifiedAt: null,
    escalatedAt: null,
  });
  return ref.id;
}

/** Once per event: the rules refuse a second verdict or a status change after the first. */
export async function recordCloudVerdict(
  db: Firestore,
  hid: string,
  eventId: string,
  cloud: CloudVerdict,
  status: "confirmed" | "dismissed",
  alertText?: string,
): Promise<void> {
  await updateDoc(eventRef(db, hid, eventId), {
    cloud,
    status,
    ...(alertText !== undefined ? { alertText } : {}),
  });
}

/** "Seen it" / "False alarm". Once per event; `uid` must be the signed-in user. */
export async function ackEvent(db: Firestore, hid: string, eventId: string, uid: string, kind: AckKind): Promise<void> {
  await updateDoc(eventRef(db, hid, eventId), { ack: { by: uid, at: serverTimestamp(), kind } });
}

/** Newest first. Local pending writes arrive with null server timestamps. */
export function watchEvents(
  db: Firestore,
  hid: string,
  cb: (events: EventDoc[]) => void,
  opts: { limit?: number } = {},
): Unsubscribe {
  const q = query(eventsCol(db, hid), orderBy("createdAt", "desc"), limitTo(opts.limit ?? 50));
  return onSnapshot(q, (snap) => cb(snap.docs.map((d) => ({ id: d.id, ...d.data() }) as EventDoc)));
}
