// Firebase bootstrap. Imported first by main.tsx so App Check is active before
// any other Firebase call. Later items create getAI(app, ...) from this `app`.
import { initializeApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import { connectAuthEmulator, getAuth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";
import { connectFunctionsEmulator, getFunctions } from "firebase/functions";
import { getMessaging, isSupported, type Messaging } from "firebase/messaging";
import { connectStorageEmulator, getStorage } from "firebase/storage";
import { ENV, firebaseConfig, RECAPTCHA_SITE_KEY } from "./config";

declare global {
  // eslint-disable-next-line no-var
  var FIREBASE_APPCHECK_DEBUG_TOKEN: boolean | string | undefined;
}

if (import.meta.env.DEV) {
  // Token only from the gitignored web/.env.local; `true` makes the SDK generate
  // one and print it to the console so it can be registered (docs/firebase.md).
  self.FIREBASE_APPCHECK_DEBUG_TOKEN = import.meta.env.VITE_APPCHECK_DEBUG_TOKEN || true;
}

export const app = initializeApp(firebaseConfig);
export const appCheck = initializeAppCheck(app, {
  provider: new ReCaptchaEnterpriseProvider(RECAPTCHA_SITE_KEY),
  isTokenAutoRefreshEnabled: true,
});
export const auth = getAuth(app);
export const db = getFirestore(app);
export const storage = getStorage(app);
export const functions = getFunctions(app, "us-central1");

let messagingPromise: Promise<Messaging | null> | undefined;
// Lazy and cached: messaging is unavailable in some browsers (e.g. no Push API).
export function getMessagingIfSupported(): Promise<Messaging | null> {
  messagingPromise ??= isSupported().then((ok) => (ok ? getMessaging(app) : null));
  return messagingPromise;
}

// Dev talks to the emulators unless VITE_USE_EMULATORS=0. The quota project never uses them.
export const usingEmulators =
  import.meta.env.DEV && ENV.name === "main" && import.meta.env.VITE_USE_EMULATORS !== "0";
// Origin of the Storage emulator, or null when talking to the real backend.
export function storageEmulatorOrigin(): string | null {
  return usingEmulators ? `http://${location.hostname === "localhost" ? "127.0.0.1" : location.hostname}:9199` : null;
}
if (usingEmulators) {
  // The page's own host, so a phone on the LAN reaches the laptop's emulators; but 127.0.0.1 for
  // localhost, which can resolve to ::1 while the emulators listen on IPv4.
  const host = location.hostname === "localhost" ? "127.0.0.1" : location.hostname;
  connectAuthEmulator(auth, `http://${host}:9099`, { disableWarnings: true });
  connectFirestoreEmulator(db, host, 8080);
  connectStorageEmulator(storage, host, 9199);
  connectFunctionsEmulator(functions, host, 5001);
}
