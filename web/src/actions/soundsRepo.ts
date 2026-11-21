import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  type Firestore,
  type Timestamp,
  type Unsubscribe,
} from "firebase/firestore";
import {
  deleteObject,
  getDownloadURL,
  ref,
  uploadBytes,
  type FirebaseStorage,
} from "firebase/storage";
import { db, storage } from "../firebase/app";
import { BUILTIN_SOUNDS } from "../rules/model";
import { BUILTIN_SOUNDS_URL, type SoundRef } from "./player";

export type SoundDoc = {
  id: string;
  name: string;
  path: string;
  contentType: string;
  size: number;
  createdAt: Timestamp | null;
  createdBy: string;
};

export const MAX_SOUND_BYTES = 1_048_576;
export const SOUND_TYPE_RE = /^audio\/(mpeg|wav|x-wav|ogg|webm|mp4|aac|x-m4a)$/;
const MAX_NAME = 40;
const FALLBACK = "chime";

export function validateSoundUpload(file: { size: number; type: string }, name: string): string[] {
  const errs: string[] = [];
  if (!SOUND_TYPE_RE.test(file.type)) errs.push("Pick an audio file (MP3, WAV, OGG, WebM, M4A or AAC).");
  if (file.size >= MAX_SOUND_BYTES) errs.push("The file is too big: sounds must be under 1 MB.");
  const n = name.trim();
  if (n.length < 1 || name.length > MAX_NAME) errs.push("Give the sound a name (up to 40 characters).");
  return errs;
}

export const soundPath = (hid: string, id: string) => `households/${hid}/sounds/${id}`;

const soundsCol = (d: Firestore, hid: string) => collection(d, `households/${hid}/sounds`);

export async function uploadSound(
  d: Firestore,
  st: FirebaseStorage,
  hid: string,
  uid: string,
  file: File,
  name: string,
): Promise<string> {
  const errs = validateSoundUpload(file, name);
  if (errs.length) throw new Error(errs.join(" "));
  const id = doc(soundsCol(d, hid)).id;
  const path = soundPath(hid, id);
  await uploadBytes(ref(st, path), file, { contentType: file.type });
  await setDoc(doc(d, path), {
    name: name.trim(),
    path,
    contentType: file.type,
    size: file.size,
    createdAt: serverTimestamp(),
    createdBy: uid,
  });
  return id;
}

export async function deleteSound(
  d: Firestore,
  st: FirebaseStorage,
  hid: string,
  id: string,
): Promise<void> {
  await deleteDoc(doc(d, soundPath(hid, id)));
  try {
    await deleteObject(ref(st, soundPath(hid, id)));
  } catch (err) {
    if ((err as { code?: string })?.code !== "storage/object-not-found") throw err;
  }
}

export function watchSounds(d: Firestore, hid: string, cb: (s: SoundDoc[]) => void): Unsubscribe {
  return onSnapshot(query(soundsCol(d, hid), orderBy("createdAt", "desc")), (snap) =>
    cb(snap.docs.map((s) => ({ id: s.id, ...(s.data({ serverTimestamps: "estimate" }) as Omit<SoundDoc, "id">) }))),
  );
}

export function createSoundResolver(deps: {
  getDoc: (id: string) => Promise<SoundDoc | null>;
  getUrl: (path: string) => Promise<string>;
  warn?: (msg: string) => void;
}): (id: string) => Promise<SoundRef> {
  const warn = deps.warn ?? ((m: string) => console.warn(m));
  const cache = new Map<string, Promise<SoundRef>>();
  const fallback = (): SoundRef => ({ id: FALLBACK, url: BUILTIN_SOUNDS_URL(FALLBACK) });
  const resolve = async (id: string): Promise<SoundRef> => {
    if ((BUILTIN_SOUNDS as readonly string[]).includes(id)) return { id, url: BUILTIN_SOUNDS_URL(id) };
    try {
      const s = await deps.getDoc(id);
      if (!s) {
        warn(`sound ${id} not found, using ${FALLBACK}`);
        return fallback();
      }
      return { id, url: await deps.getUrl(s.path) };
    } catch (err) {
      warn(`sound ${id} could not be loaded (${(err as Error)?.message ?? err}), using ${FALLBACK}`);
      return fallback();
    }
  };
  return (id) => {
    let p = cache.get(id);
    if (!p) {
      p = resolve(id);
      cache.set(id, p);
    }
    return p;
  };
}

export function firebaseSoundResolver(hid: string): (id: string) => Promise<SoundRef> {
  return createSoundResolver({
    getDoc: async (id) => {
      const snap = await getDoc(doc(db, soundPath(hid, id)));
      return snap.exists() ? ({ id, ...snap.data() } as SoundDoc) : null;
    },
    getUrl: (path) => getDownloadURL(ref(storage, path)),
  });
}
