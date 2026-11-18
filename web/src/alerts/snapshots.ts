import { doc, updateDoc, type Firestore } from "firebase/firestore";
import { getBlob, ref, uploadBytes, type FirebaseStorage } from "firebase/storage";
import type { Action, EventDoc } from "../rules/model";

const FRESH_MS = 30_000;

export type SnapshotState =
  | { kind: "loaded"; url: string }
  | { kind: "uploading" }
  | { kind: "stayed-home" }
  | { kind: "expired" }
  | { kind: "error"; message: string };

/** Snapshots are stored only for events that notify or escalate (matches storage.rules). */
export function shouldUploadSnapshot(actions: Action[]): boolean {
  return actions.some((a) => a.type === "push" || a.type === "escalate");
}

export function snapshotPath(
  hid: string,
  eventId: string,
  type: "image/jpeg" | "image/png",
): string {
  return `households/${hid}/events/${eventId}/snapshot.${type === "image/png" ? "png" : "jpg"}`;
}

export async function uploadEventSnapshot(
  deps: { db: Firestore; storage: FirebaseStorage },
  hid: string,
  eventId: string,
  actions: Action[],
  blob: Blob,
): Promise<string | null> {
  if (!shouldUploadSnapshot(actions)) return null;
  const type = blob.type === "image/png" ? "image/png" : "image/jpeg";
  const path = snapshotPath(hid, eventId, type);
  await uploadBytes(ref(deps.storage, path), blob, { contentType: blob.type });
  await updateDoc(doc(deps.db, `households/${hid}/events/${eventId}`), { snapshotPath: path });
  return path;
}

export function snapshotPlaceholder(ev: EventDoc, now: number): "uploading" | "stayed-home" {
  if (!shouldUploadSnapshot(ev.actions)) return "stayed-home";
  if (ev.createdAt === null) return "uploading";
  return now - ev.createdAt.toMillis() < FRESH_MS ? "uploading" : "stayed-home";
}

export async function loadSnapshot(
  storage: FirebaseStorage,
  path: string,
): Promise<SnapshotState> {
  try {
    const blob = await getBlob(ref(storage, path));
    return { kind: "loaded", url: URL.createObjectURL(blob) };
  } catch (err) {
    const e = err as { code?: string; message?: string };
    if (e?.code === "storage/object-not-found") return { kind: "expired" };
    return { kind: "error", message: e?.message ?? "Could not load the snapshot" };
  }
}
