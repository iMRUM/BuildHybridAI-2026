/* global firebase, clients */
// Version must match the installed `firebase` npm package.
importScripts("https://www.gstatic.com/firebasejs/13.4.0/firebase-app-compat.js");
importScripts("https://www.gstatic.com/firebasejs/13.4.0/firebase-messaging-compat.js");

// Public web config (same values as src/firebase/config.ts; not a secret).
firebase.initializeApp({
  apiKey: "AIzaSyD7qwYkiodAY3G8tDjyooCywn87_J9daZg",
  authDomain: "hearthguard-2026.firebaseapp.com",
  projectId: "hearthguard-2026",
  storageBucket: "hearthguard-2026.firebasestorage.app",
  messagingSenderId: "766983788223",
  appId: "1:766983788223:web:c5da62afc757df015d980a",
});

// Background messages with a `notification` payload are displayed by the SDK itself.
firebase.messaging();

// The SDK's own notificationclick listener (registered by messaging() above) already
// handles FCM notifications: it closes them, focuses or opens the same-origin
// FCM_MSG.fcmOptions.link / notification.click_action, and stops propagation. This
// listener is registered after it, so it only runs for clicks the SDK ignored
// (no FCM_MSG, or an action button) and never double-opens.
self.addEventListener("notificationclick", (event) => {
  const msg = event.notification.data && event.notification.data.FCM_MSG;
  const target =
    (msg && ((msg.fcmOptions && msg.fcmOptions.link) || (msg.notification && msg.notification.click_action))) ||
    "/alerts";
  event.notification.close();
  event.waitUntil(
    clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      const url = new URL(target, self.location.origin).href;
      for (const c of list) if (c.url === url && "focus" in c) return c.focus();
      return clients.openWindow(url);
    }),
  );
});
