// Firebase bootstrap. Imported first by main.tsx so App Check is active before
// any other Firebase call. Later items create getAI(app, ...) from this `app`.
import { initializeApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import { connectAuthEmulator, getAuth } from "firebase/auth";
import { connectFirestoreEmulator, getFirestore } from "firebase/firestore";
import { getMessaging, isSupported, type Messaging } from "firebase/messaging";
import { connectStorageEmulator, getStorage } from "firebase/storage";
import { firebaseConfig, RECAPTCHA_SITE_KEY } from "./config";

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

let messagingPromise: Promise<Messaging | null> | undefined;
// Lazy and cached: messaging is unavailable in some browsers (e.g. no Push API).
export function getMessagingIfSupported(): Promise<Messaging | null> {
  messagingPromise ??= isSupported().then((ok) => (ok ? getMessaging(app) : null));
  return messagingPromise;
}

// Dev talks to the emulators unless VITE_USE_EMULATORS=0.
export const usingEmulators = import.meta.env.DEV && import.meta.env.VITE_USE_EMULATORS !== "0";
if (usingEmulators) {
  // location.hostname (not 127.0.0.1) so a phone on the LAN reaches the laptop's emulators.
  connectAuthEmulator(auth, `http://${location.hostname}:9099`, { disableWarnings: true });
  connectFirestoreEmulator(db, location.hostname, 8080);
  connectStorageEmulator(storage, location.hostname, 9199);
}
