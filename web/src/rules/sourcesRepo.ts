// Source documents only; capture and streaming are P07's.
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Firestore,
} from "firebase/firestore";
import type { Source } from "./model";

const sourcesCol = (db: Firestore, hid: string) => collection(db, `households/${hid}/sources`);

export async function listSources(db: Firestore, hid: string): Promise<Source[]> {
  const snap = await getDocs(sourcesCol(db, hid));
  return snap.docs.map((d) => {
    const v = d.data();
    return { id: d.id, name: v.name, room: v.room, kind: v.kind, modalities: v.modalities };
  });
}

/** Creates (new or unknown id) or updates (existing id) a source; returns its id. */
export async function saveSource(
  db: Firestore,
  hid: string,
  source: Omit<Source, "id"> & { id?: string },
): Promise<string> {
  const { id, ...fields } = source;
  const ref = id ? doc(sourcesCol(db, hid), id) : doc(sourcesCol(db, hid));
  if (id && (await getDoc(ref)).exists()) {
    await updateDoc(ref, { ...fields, updatedAt: serverTimestamp() });
  } else {
    await setDoc(ref, { ...fields, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  }
  return ref.id;
}

export async function deleteSource(db: Firestore, hid: string, id: string): Promise<void> {
  await deleteDoc(doc(sourcesCol(db, hid), id));
}
