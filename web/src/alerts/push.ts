// Phone-side push registration: permission -> service worker -> FCM token -> device doc.
import { getToken, type Messaging } from "firebase/messaging";
import { doc, getDoc, serverTimestamp, setDoc, updateDoc, type Firestore } from "firebase/firestore";
import { db, getMessagingIfSupported } from "../firebase/app";
import { VAPID_KEY } from "../firebase/config";

export type PushSupport = "unsupported" | "default" | "granted" | "denied";

export interface PushEnv {
  Notification: typeof Notification | undefined;
  serviceWorker: ServiceWorkerContainer | undefined;
  messagingSupported: boolean;
}

export function pushSupport(
  env: PushEnv = {
    Notification: globalThis.Notification,
    serviceWorker: typeof navigator === "undefined" ? undefined : navigator.serviceWorker,
    messagingSupported: true,
  },
): PushSupport {
  if (!env.Notification || !env.serviceWorker || !env.messagingSupported) return "unsupported";
  return env.Notification.permission;
}

export async function tokenId(token: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(token));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, "0")).join("");
}

// The rules forbid changing createdAt on update, so create and update are separate writes.
export async function registerDevice(
  firestore: Firestore,
  hid: string,
  uid: string,
  token: string,
  userAgent: string,
): Promise<void> {
  const ref = doc(firestore, "households", hid, "members", uid, "devices", await tokenId(token));
  const ua = userAgent.slice(0, 300);
  const existing = await getDoc(ref);
  if (existing.exists()) {
    await updateDoc(ref, { token, userAgent: ua, updatedAt: serverTimestamp() });
  } else {
    await setDoc(ref, { token, userAgent: ua, createdAt: serverTimestamp(), updatedAt: serverTimestamp() });
  }
}

async function fetchAndRegister(messaging: Messaging, hid: string, uid: string): Promise<void> {
  const serviceWorkerRegistration = await navigator.serviceWorker.register("/firebase-messaging-sw.js");
  const token = await getToken(messaging, { vapidKey: VAPID_KEY ?? undefined, serviceWorkerRegistration });
  if (!token) throw new Error("No push token");
  await registerDevice(db, hid, uid, token, navigator.userAgent);
}

/** Asks for permission (no prompt when already decided), then registers this device. */
export async function enablePush(hid: string, uid: string): Promise<PushSupport> {
  if (!VAPID_KEY) return "unsupported";
  const messaging = await getMessagingIfSupported();
  if (!messaging || typeof Notification === "undefined" || !navigator.serviceWorker) return "unsupported";
  const permission = await Notification.requestPermission();
  if (permission === "granted") await fetchAndRegister(messaging, hid, uid);
  return permission;
}

/** Quietly re-registers an already-granted device (rotated or pruned token); never prompts. */
export async function refreshPush(hid: string, uid: string): Promise<PushSupport> {
  if (!VAPID_KEY) return "unsupported";
  const messaging = await getMessagingIfSupported();
  if (!messaging || typeof Notification === "undefined" || !navigator.serviceWorker) return "unsupported";
  if (Notification.permission !== "granted") return Notification.permission;
  await fetchAndRegister(messaging, hid, uid);
  return "granted";
}
