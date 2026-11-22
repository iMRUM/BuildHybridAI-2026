import { collection, doc, getDocs, serverTimestamp, Timestamp, writeBatch, type Firestore } from "firebase/firestore";
import { roomKey, type PresenceDoc } from "./model";

/** Writes PresenceTracker.dirtyRooms() in one batch, one doc per room key. */
export async function savePresence(db: Firestore, hid: string, docs: PresenceDoc[]): Promise<void> {
  if (docs.length === 0) return;
  const batch = writeBatch(db);
  for (const d of docs) {
    batch.set(doc(db, `households/${hid}/presence/${roomKey(d.room)}`), {
      room: d.room,
      lastPersonSeenAt: d.lastPersonSeenAt === null ? null : Timestamp.fromMillis(d.lastPersonSeenAt),
      lastSourceId: d.lastSourceId,
      updatedAt: serverTimestamp(),
    });
  }
  await batch.commit();
}

export async function loadPresence(db: Firestore, hid: string): Promise<PresenceDoc[]> {
  const snap = await getDocs(collection(db, `households/${hid}/presence`));
  return snap.docs.map((d) => {
    const v = d.data();
    return {
      room: v.room as string,
      lastPersonSeenAt: v.lastPersonSeenAt ? (v.lastPersonSeenAt as Timestamp).toMillis() : null,
      lastSourceId: (v.lastSourceId as string | null) ?? null,
    };
  });
}
