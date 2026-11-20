// Escalation clips (P26): ~5 s of video recorded from the trigger, uploaded only for
// escalate events once they are confirmed. Mirrors snapshots.ts; matches storage.rules.
import { doc, updateDoc, type Firestore } from "firebase/firestore";
import { getBlob, ref, uploadBytes, type FirebaseStorage } from "firebase/storage";
import type { Action, EventDoc } from "../rules/model";

/** Storage refuses anything this size or larger. */
export const CLIP_MAX_BYTES = 5 * 1024 * 1024;
const FRESH_MS = 30_000;

export type ClipState =
  | { kind: "loaded"; url: string }
  | { kind: "uploading" }
  | { kind: "none" }
  | { kind: "expired" }
  | { kind: "error"; message: string };

/** Video leaves the home only for rules that escalate (the privacy promise). */
export function shouldUploadClip(actions: Action[]): boolean {
  return actions.some((a) => a.type === "escalate");
}

export function clipPath(hid: string, eventId: string): string {
  return `households/${hid}/events/${eventId}/clip.webm`;
}

/** Uploads the clip and sets the event's clipPath; null when the rule does not escalate or the clip is too big. */
export async function uploadEventClip(
  deps: { db: Firestore; storage: FirebaseStorage },
  hid: string,
  eventId: string,
  actions: Action[],
  blob: Blob,
): Promise<string | null> {
  if (!shouldUploadClip(actions) || blob.size >= CLIP_MAX_BYTES) return null;
  const path = clipPath(hid, eventId);
  await uploadBytes(ref(deps.storage, path), blob, { contentType: "video/webm" });
  await updateDoc(doc(deps.db, `households/${hid}/events/${eventId}`), { clipPath: path });
  return path;
}

export function clipPlaceholder(ev: EventDoc, now: number): "uploading" | "none" {
  if (!shouldUploadClip(ev.actions)) return "none";
  if (ev.createdAt === null) return "uploading";
  return now - ev.createdAt.toMillis() < FRESH_MS ? "uploading" : "none";
}

export async function loadClip(storage: FirebaseStorage, path: string): Promise<ClipState> {
  try {
    const blob = await getBlob(ref(storage, path));
    return { kind: "loaded", url: URL.createObjectURL(blob) };
  } catch (err) {
    const e = err as { code?: string; message?: string };
    if (e?.code === "storage/object-not-found") return { kind: "expired" };
    return { kind: "error", message: e?.message ?? "Could not load the clip" };
  }
}
