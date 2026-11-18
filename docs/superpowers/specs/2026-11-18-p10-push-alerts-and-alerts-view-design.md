# P10: Push alerts and alerts view (design)

Queue item: `docs/queue/items/P10-push-alerts-and-alerts-view.md`. Project design: `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.4, §5.5.

## Chain instructions

- When the work reaches `superpowers:finishing-a-development-branch`, run `/pick done P10` first. It closes the item and then finishes the branch.
- You are already in this item's isolated worktree (`.worktrees/P10`). Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Turbo: once the user approves this spec, invoke `super2powers:plan-execute <this spec path>` in place of `superpowers:writing-plans`.

## Intent

This is the caregiver's side of Hearthguard. An alert that never reaches a phone does not save a house. When the hub records a confirmed event whose rule asks for a push, the primary members' phones get a notification within seconds. Tapping it opens an installable Alerts view that shows the snapshot, the alert sentence, and **Seen it** / **False alarm** buttons.

## Goals

1. **Push.** A Cloud Function sends FCM web push to the primary members' registered devices. It does this once per event, when the event is `confirmed` and its `actions` include `push`.
2. **Alerts view.** `/alerts` is an installable web app with these parts:
   - a push-permission card
   - a newest-first event feed
   - an event detail with the snapshot, the alert text, the rule, the room and the time
   - Seen it / False alarm, which write `ack` through the existing `ackEvent()`
3. **Snapshots.**
   - `shouldUploadSnapshot(event)` and `uploadEventSnapshot()` helpers for the hub's event writer (P08/P22).
   - Storage rules: household members can read; primaries can write JPEG/PNG under 2 MB, only at the event's own path.
   - A 7-day lifecycle rule deletes the files.
4. **Verified on the Pixel 7a:** a test event produces a notification within a few seconds.

## Non-goals

- Escalation to secondaries and the every-minute sweep. P13 owns these; P10 leaves `escalatedAt` alone.
- Wiring the upload helper into the hub loop. P08/P22 call it.
- Clip uploads. P13 adds them with escalation.
- Sounds or siren on the phone (P12).

## Anti-goals

- **No home image on a public URL.** Notifications are text-only (owner's choice on 2026-11-18, open to revisit). Images load inside the signed-in app through the Storage SDK (`getBlob`), never through a token download URL.
- **No duplicate pushes on retries.** Function retries or a second write must not re-notify.
- **No push for `pending` or `dismissed` events.** A cloud-rejected candidate never reaches a phone.

## Constraints

- Same codebase: Vite + React + TypeScript, Chrome only. App Check stays on.
- Firestore rules go through the `firestore-rules-author` workflow and are covered by emulator tests (`npm --prefix web run test:rules`, extended to Storage).
- No secrets in the repo. The VAPID public key is not a secret (`docs/firebase.md`).
- `hosted:firebase`: this item deploys `functions`, `hosting`, `firestore:rules`, `storage` and `firestore:indexes` to `hearthguard-2026`. It does **not** deploy `remoteconfig`: deploying it would switch the live model to flash-lite / v2 and overwrite console edits. That stays the owner's decision (knowledge log, P06).
- The deploy also carries the P05/P09 Firestore rules, which are not deployed yet. That is intended.

## Approaches

| Choice | Picked | Rejected, and why |
|---|---|---|
| When to push | Firestore `onDocumentWritten` on `households/{hid}/events/{eid}`. Push when `after.status == "confirmed"`, `actions` has `push`, and `notifiedAt == null`. A leased claim doc prevents duplicates, and `notifiedAt` is set after the send. | `onDocumentCreated` only: events created `pending` and confirmed later would push either never or too early. Hub calls FCM directly: needs server credentials on a client and stops when the hub dies. |
| 7-day retention | GCS lifecycle rule (age 7 days, prefix `households/`), kept as `storage.lifecycle.json` with a documented `gcloud storage buckets update --lifecycle-file` command | Scheduled cleanup function: more code, runs on a schedule, and gains nothing |
| Service worker / installability | Hand-written `web/public/firebase-messaging-sw.js` + `manifest.webmanifest` + icons | `vite-plugin-pwa`: a new dependency and offline caching the app does not need |
| Notification content | Text only: title `"<rule name> — <room>"`, body `alertText` (or the rule name), and a link to `/alerts/<hid>/<eventId>` | Image in the notification: needs a public download URL (the owner chose text-only) |

The owner handed the "how" to the builder. Every row above is the builder's call.

## Design

### Data

- **Device tokens:** `households/{hid}/members/{uid}/devices/{tokenId}`, with `{ token, userAgent, createdAt, updatedAt }`.
  - `tokenId` is a SHA-256 hex of the token, so re-registering is idempotent.
  - Rules: only the member themselves can create, update, delete and read it. The function reads it through the Admin SDK.
  - Size bounds: token ≤ 4096 chars, userAgent ≤ 300.
- **Events:** no schema change. The function sets `notifiedAt` (Admin SDK only, as P05 decided). The hub sets `snapshotPath` with an update after uploading, which is already allowed for primaries. Acks use the existing `ackEvent()` and rules (once per event, any member).
- **Storage object path:** `households/{hid}/events/{eventId}/snapshot.jpg` (or `.png`). It matches `isScopedMediaPath`.

### Cloud Function (`functions/`, TypeScript, Node 22, 2nd gen, us-central1)

`onEventWritten` runs with retries **on**, so a transient FCM failure or a crash is retried instead of lost. Its steps:

1. Return early unless `after` exists, `after.status == "confirmed"`, `after.notifiedAt == null` and `after.actions` contains `{type:"push"}`.
2. In a transaction, claim a separate Admin-only doc `households/{hid}/pushClaims/{eventId}` with `{ state: "sending" | "sent", leaseUntil }`.
   - Go ahead if the doc is missing, or is `sending` with an expired lease (60 s). Stop if it is `sent` or holds a live lease.
   - *Builder's call:* the event doc cannot take a new field, because `isValidEvent` uses `hasOnly` and later client ack or verdict updates would fail.
   - Firestore rules deny all client access to `pushClaims`.
3. Read `households/{hid}.members` and collect the uids whose role is `primary` or the legacy `owner`.
4. Read every primary's `devices` subcollection, then `sendEachForMulticast` a message with three parts:
   - a `webpush.notification` with the title, body, `icon` and `tag: eventId`
   - `webpush.fcmOptions.link` pointing to the hosted `/alerts/{hid}/{eventId}`
   - `data: {hid, eventId}`
5. Delete the device docs whose sends failed with `registration-token-not-registered` or `invalid-argument`.
6. If at least one send succeeded, or there are no devices, set the event's `notifiedAt` and mark the claim `sent`. If every send failed with a transient error, throw, so the retry re-claims once the lease expires. Log the send count and failures.

**Who receives:** every device that a primary member registered with "Enable alerts", including a laptop on the same account. Until P13 adds members, the Pixel signs in with the same Google account as the hub, and that is the test setup. *(Builder's call.)*

The pure parts get unit tests in `functions/` with vitest, covering two pieces:
- `shouldNotify(before, after)`
- `buildMessage(event, hid, origin)`

An emulator test checks that a confirmed push event gets `notifiedAt` set exactly once. Messaging cannot be emulated, so the test stubs the send. The real path is verified on the Pixel.

### Web

- **`web/src/alerts/` (new):**
  - `push.ts`: `enablePush(hid, uid)`. It registers `/firebase-messaging-sw.js`, calls `getToken(messaging, {vapidKey, serviceWorkerRegistration})`, and writes the device doc. It also exposes `pushSupport()`, which returns `unsupported`, `default`, `granted` or `denied`.
  - `snapshots.ts`: `shouldUploadSnapshot(actions)` returns true iff the actions include `push` or `escalate`. `uploadEventSnapshot(hid, eventId, blob)` uploads with `uploadBytes`, then sets `snapshotPath`. It refuses (and returns `null`) when `shouldUploadSnapshot` is false, so a careless caller cannot leak a frame.
  - `loadSnapshot(path)`: `getBlob` → an object URL. A not-found error is reported as `expired`.
- **`web/src/firebase/app.ts`:** add `storage` (`getStorage`) and a lazy `messaging`, created only when `isSupported()` is true. Connect the Storage emulator (port 9199) in dev.
- **`web/src/ui/alerts/`:**
  - `AlertsScreen`: shows the permission card (Enable alerts / Blocked: how to unblock / Unsupported browser), then the feed through the existing `useEvents(hid)`.
    - Each row shows the severity, the rule name, the room, the time ago, the alert text and an ack state.
    - Pending and dismissed events appear muted. The feed is not only push events: the caregiver sees the household's history.
  - `AlertDetail` at `/alerts/:hid/:eventId` watches the event live, because the push can arrive before the upload. The snapshot area has four states:
    - the loaded image
    - "Snapshot uploading…" while `snapshotPath` is null, the actions include push or escalate, and the event is under 30 s old
    - "No snapshot — this event's image stayed in the home" otherwise
    - "Snapshot expired" on not-found

    Below it come the alert text, the on-device and cloud verdicts in one line, and the **Seen it** / **False alarm** buttons.
    - The buttons are disabled once acked, and then show who acked and when.
    - If the `hid` in the URL is not the user's household, show "This alert belongs to another household".
  - While the app is open in the foreground, `onMessage` shows a small in-app banner. The feed updates live anyway.
- **PWA:**
  - `web/public/manifest.webmanifest`: name Hearthguard, `start_url: /alerts`, `display: standalone`, theme colour, and 192/512 icons. The icons are original and simple, generated in-repo.
  - The service worker uses the compat messaging SDK by `importScripts` from gstatic. It shows the notification, and on `notificationclick` it focuses or opens the link.

### Storage rules (`storage.rules`)

```
match /households/{hid}/events/{eventId}/{file} {
  allow read:  if member of hid   // firestore.get(households/hid).data.members[uid] exists
  allow create: if primary of hid && file.matches('snapshot\\.(jpg|png)')
                && event doc exists && its actions contain {type:"push"} or {type:"escalate"}
                && request.resource.size < 2 MB
                && request.resource.contentType matches image/(jpeg|png)
  allow update, delete: if false   // immutable; lifecycle deletes
}
default deny
```

- The event-actions check enforces the privacy promise on the server, not only in a client helper: the rules refuse a snapshot for a sound-only event. *(Builder's call.)*
- Cross-service `firestore.get` needs the Storage service agent to hold a Firestore role. The CLI offers to grant it on the first `deploy --only storage`.
- **Write order for P08/P22:** `createEvent`, then `uploadEventSnapshot`, then the `snapshotPath` update.
- Clips are left out. P13 widens the rule when escalation starts uploading them.
- App Check is **not** newly enforced on Storage here, which matches Firestore (not enforced, per the P01 log). The SDK still sends tokens. *(Builder's call. Enforcement is a separate console decision.)*

Storage rules are tested in the emulator alongside the Firestore rules: `test:rules` adds `storage` to `--only`.

### Verification (*Done when*)

1. **Push on the Pixel 7a:**
   - Deploy.
   - The owner opens `https://hearthguard-2026.web.app/alerts` on the Pixel, signs in, installs the app and taps Enable alerts.
   - A script `tools/push-test` (Admin SDK, using the owner's ADC) writes a confirmed event with a push action to the owner's household. Its `alertText` is "Test alert from Hearthguard".
   - Time the gap from the write to the notification. Target: under 5 s. Record what we observed: installed vs browser tab, screen locked vs unlocked. This answers the item's open question.
2. **Alerts view:** tap the notification. It opens the detail with the snapshot (the test script also uploads a bundled test JPEG). Seen it, and on a second event False alarm, update `ack` (check it in Firestore).
3. **Snapshots and retention:**
   - Unit tests show `shouldUploadSnapshot` is false for a sound-only action set, and that `uploadEventSnapshot` makes no Storage call for it.
   - An emulator test shows a sound-only event ends with `snapshotPath == null` and no object under its path.
   - Storage rules tests pass.
   - `gcloud storage buckets describe` shows the 7-day lifecycle rule.
4. `npm --prefix web test`, `npm --prefix web run test:rules`, `npm --prefix functions test` and `npm --prefix web run build` all pass.

## Left to the builder

- The exact feed and detail layout and the visual styling, within the existing `styles.css` language. P15 polishes it later.
- Icon artwork (simple, original).
- Whether `tools/push-test` lives in `tools/` or `functions/scripts/`.
- Whether to add a composite index; the function reads by path, so probably none.

## Owner involvement

- Open the hosted app on the Pixel 7a, install it, allow notifications, and report when the notification arrives. The agent cannot touch the phone.
- Approve the deploy. It carries the pending Firestore rules but not Remote Config.
