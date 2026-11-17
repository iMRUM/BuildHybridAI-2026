import { initializeApp } from "firebase/app";
import { initializeAppCheck, ReCaptchaEnterpriseProvider } from "firebase/app-check";
import { getAI, getGenerativeModel, GoogleAIBackend } from "firebase/ai";

// Public web config (not a secret; see docs/firebase.md).
const firebaseConfig = {
  apiKey: "AIzaSyD7qwYkiodAY3G8tDjyooCywn87_J9daZg",
  authDomain: "hearthguard-2026.firebaseapp.com",
  projectId: "hearthguard-2026",
  storageBucket: "hearthguard-2026.firebasestorage.app",
  messagingSenderId: "766983788223",
  appId: "1:766983788223:web:c5da62afc757df015d980a",
};

export const MODEL_NAME = "gemini-3.8-flash";

declare global {
  // eslint-disable-next-line no-var
  var FIREBASE_APPCHECK_DEBUG_TOKEN: boolean | string | undefined;
}

export function initFirebase() {
  const siteKey = import.meta.env.VITE_RECAPTCHA_SITE_KEY;
  if (!siteKey) throw new Error("VITE_RECAPTCHA_SITE_KEY is not set (see .env.example)");

  if (import.meta.env.DEV) {
    // Debug token comes only from the gitignored .env.local; `true` makes the SDK
    // generate one and print it to the console so it can be registered.
    self.FIREBASE_APPCHECK_DEBUG_TOKEN = import.meta.env.VITE_APPCHECK_DEBUG_TOKEN || true;
  }

  const app = initializeApp(firebaseConfig);
  initializeAppCheck(app, {
    provider: new ReCaptchaEnterpriseProvider(siteKey),
    isTokenAutoRefreshEnabled: true,
  });
  const ai = getAI(app, { backend: new GoogleAIBackend(), useLimitedUseAppCheckTokens: true });
  return getGenerativeModel(ai, { model: MODEL_NAME });
}
