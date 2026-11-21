// Public web config (not a secret; see docs/firebase.md). Access is protected by
// App Check and security rules.
import type { FirebaseOptions } from "firebase/app";

export type FirebaseEnvName = "main" | "quota";
type WebConfig = Required<
  Pick<FirebaseOptions, "apiKey" | "authDomain" | "projectId" | "storageBucket" | "messagingSenderId" | "appId">
>;
export type FirebaseEnv = {
  name: FirebaseEnvName;
  firebaseConfig: WebConfig;
  recaptchaSiteKey: string;
  /** Web push (VAPID) public key; null where push is not set up. */
  vapidKey: string | null;
};

// The judged project. Every build uses it unless Vite runs with `--mode quota`.
const MAIN: FirebaseEnv = {
  name: "main",
  firebaseConfig: {
    apiKey: "AIzaSyD7qwYkiodAY3G8tDjyooCywn87_J9daZg",
    authDomain: "hearthguard-2026.firebaseapp.com",
    projectId: "hearthguard-2026",
    storageBucket: "hearthguard-2026.firebasestorage.app",
    messagingSenderId: "766983788223",
    appId: "1:766983788223:web:c5da62afc757df015d980a",
  },
  recaptchaSiteKey: "6LcyIyUuAAAAAJNTzyahRtFl7B_85C0jt8lT2TH8",
  vapidKey: "BDOQmEQxe5nmAdrJ_a_YQj2nAwkU61u2kbPKafomHVmHSWElqbR8A_QOwafHHzr2khLS6WiOEk87w1yZrfchTlk",
};

// Sprint 2 quota project (temporary, deleted about 2026-11-24; docs/firebase.md "Quota project").
// No Functions, push or TURN there.
const QUOTA: FirebaseEnv = {
  name: "quota",
  firebaseConfig: {
    apiKey: "AIzaSyA91ZD7kF3bRLD0-i4uW21yogpSUSwaeiM",
    authDomain: "fbailogic26vrt-3058.firebaseapp.com",
    projectId: "fbailogic26vrt-3058",
    storageBucket: "fbailogic26vrt-3058.firebasestorage.app",
    messagingSenderId: "820208179144",
    appId: "1:820208179144:web:3353df3037520cb863d2fd",
  },
  recaptchaSiteKey: "6LeVLysuAAAAAEZoo16XsZ0x6hrGAw7ZmLVbPNf9",
  vapidKey: null,
};

/** The Firebase project for a Vite mode: `quota` selects the quota project, anything else the main one. */
export function selectEnv(mode: string): FirebaseEnv {
  return mode === "quota" ? QUOTA : MAIN;
}

export const ENV = selectEnv(import.meta.env.MODE);
export const firebaseConfig = ENV.firebaseConfig;
export const RECAPTCHA_SITE_KEY = ENV.recaptchaSiteKey;
export const VAPID_KEY = ENV.vapidKey;
