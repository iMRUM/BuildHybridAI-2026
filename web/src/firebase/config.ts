// Public web config (not a secret; see docs/firebase.md). Access is protected by
// App Check and security rules.
export const firebaseConfig = {
  apiKey: "AIzaSyD7qwYkiodAY3G8tDjyooCywn87_J9daZg",
  authDomain: "hearthguard-2026.firebaseapp.com",
  projectId: "hearthguard-2026",
  storageBucket: "hearthguard-2026.firebasestorage.app",
  messagingSenderId: "766983788223",
  appId: "1:766983788223:web:c5da62afc757df015d980a",
};

// Web push (VAPID) public key; not a secret.
export const VAPID_KEY =
  "BDOQmEQxe5nmAdrJ_a_YQj2nAwkU61u2kbPKafomHVmHSWElqbR8A_QOwafHHzr2khLS6WiOEk87w1yZrfchTlk";

export const RECAPTCHA_SITE_KEY = "6LcyIyUuAAAAAJNTzyahRtFl7B_85C0jt8lT2TH8";
