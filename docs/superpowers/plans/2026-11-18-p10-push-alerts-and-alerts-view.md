# P10 Push Alerts and Alerts View Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A confirmed event with a `push` action reaches the primary members' phones as a text-only web push, and opens an installable Alerts view with the snapshot and Seen it / False alarm.

**Architecture:**
- A 2nd-gen Firestore-triggered Cloud Function (`functions/`) claims a lease doc and sends FCM multicast to device tokens stored under each primary member.
- The web app gains Storage plus Messaging, a hand-written messaging service worker and manifest, snapshot helpers gated on the rule's actions, and a feed and detail UI under `/alerts`.
- Storage rules enforce the snapshot privacy rule on the server. A GCS lifecycle rule deletes files after 7 days.

**Tech Stack:**
- Web: Vite 8, React 19, TypeScript 7, firebase JS SDK 13, vitest 5, @firebase/rules-unit-testing 6
- Functions: firebase-functions v2 API and firebase-admin, on Node 22
- Tools: firebase-tools (via `npx -y firebase-tools@latest`) and gcloud

**Spec:** `docs/superpowers/specs/2026-11-18-p10-push-alerts-and-alerts-view-design.md`

**Worktree:** `/home/imry/Desktop/Imry/hackathons/BuildHybridAI-2026/.worktrees/P10`. Do not create another worktree. When finishing, run `/pick done P10` before `superpowers:finishing-a-development-branch`.

## Global Constraints

- **Project and functions:** project `hearthguard-2026`. Functions run in region `us-central1`, 2nd gen, on runtime `nodejs22`.
- **Notifications** are text only, with no image URL:
  - title `"<ruleName> — <room>"`
  - body `alertText ?? ruleName`
  - `tag: eventId`
  - link `https://hearthguard-2026.web.app/alerts/<hid>/<eventId>`
- **When to push:** only when `status == "confirmed"`, `actions` contains `{type:"push"}`, and `notifiedAt == null`. Never for `pending` or `dismissed` events.
- **Push claims:** the claim doc is `households/{hid}/pushClaims/{eventId}` = `{state: "sending"|"sent", leaseUntil: Timestamp}`, with a 60 s lease. Clients can neither read nor write it.
- **Device docs:**
  - Path: `households/{hid}/members/{uid}/devices/{tokenId}`, where `tokenId` = SHA-256 hex of the token.
  - Fields: `{token ≤4096, userAgent ≤300, createdAt, updatedAt}`.
  - Only the owning member can read or write.
- **Snapshot objects:**
  - Path: `households/{hid}/events/{eventId}/snapshot.jpg|png`.
  - Type `image/jpeg|png` only, under 2 MB, create-only.
  - Read: any household member. Write: a primary, and only if the event's actions contain push or escalate.
- **Retention:** a GCS lifecycle rule deletes objects under prefix `households/` at age 7 days.
- **Deploy targets:** `functions,hosting,firestore,storage`. **Never `remoteconfig`.**
- **VAPID public key** (not a secret): `BDOQmEQxe5nmAdrJ_a_YQj2nAwkU61u2kbPKafomHVmHSWElqbR8A_QOwafHHzr2khLS6WiOEk87w1yZrfchTlk`.
- **App and repo rules:**
  - The UI is in English.
  - No secrets in the repo.
  - App Check stays initialized first, in `web/src/firebase/app.ts`.
- **Household id:** in this app the household id (`hid`) equals the owner's uid (`HubScreen` uses `user.uid`). Roles are `primary`/`secondary`; the legacy `owner` reads as primary.
- **Firestore rules edits** follow the `firestore-rules-author` workflow: delegate the rules text to that subagent.

## Review Focus

- **Pending, then confirmed.** An event created `pending` that a later update confirms must push exactly once, on that update. An event updated to `dismissed` never pushes. *(Task 3 tests.)*
- **Two function invocations racing.** Two invocations for the same event (a retry plus a second write) send once: the second sees a live lease or `sent`. *(Task 3 emulator test.)*
- **Re-enabling alerts on the same phone.** Tapping Enable again, or a token refresh, does not create a duplicate device doc, because the doc id is the token hash. *(Task 5 test.)*
- **Permission or browser problems.** Permission `denied`, or a browser without push support, shows an explanatory card instead of crashing or showing a dead button. *(Task 6 test.)*
- **Bad alert links.** A deep link to another household's event, a missing event, or an expired snapshot shows a clear message, not a blank page or a spinner. *(Task 6 tests.)*

---

### Task 1: Firestore rules for device tokens and push claims

**Files:**
- Modify: `firestore.rules` (inside `match /households/{hid}`, under `members/{uid}`)
- Test: `web/test/firestore.rules.test.ts` (new `describe("devices and push claims")`)

**Interfaces:**
- Produces: the client may write `households/{hid}/members/{uid}/devices/{tokenId}` with `{token, userAgent, createdAt: request.time, updatedAt: request.time}` when `uid == auth.uid` and the caller is a member. Update keeps `createdAt` and sets `updatedAt: request.time`. Delete is allowed for the owner. Read is allowed for the owner only. `pushClaims/**` is fully denied.

- [ ] **Step 1: Write the failing tests.** The household doc is set with `withSecurityRulesDisabled`, with `members: {alice:"primary", bob:"secondary"}`.
  - `it("lets a member register their own device")`: alice `setDoc` on `households/alice/members/alice/devices/t1` with `{token:"tok", userAgent:"ua", createdAt: serverTimestamp(), updatedAt: serverTimestamp()}` → assertSucceeds. Bob does the same at his own path → assertSucceeds.
  - `it("refuses another member's device path")`: bob writes `members/alice/devices/t1` → assertFails. Bob reads alice's device → assertFails.
  - `it("refuses non-members and bad shapes")`: carol (no member) → assertFails. A token of 4097 chars → assertFails. An extra key `x` → assertFails. `createdAt` not equal to request time → assertFails.
  - `it("allows re-registering the same device")`: alice creates the doc, then `updateDoc` with `{updatedAt: serverTimestamp(), token:"tok2"}` → assertSucceeds. Changing `createdAt` → assertFails.
  - `it("denies all client access to pushClaims")`: alice reads or writes `households/alice/pushClaims/e1` → assertFails.
- [ ] **Step 2: Run `npm --prefix web run test:rules`.** Expected: the new tests FAIL (writes denied by the default rule).
- [ ] **Step 3: Delegate to the `firestore-rules-author` subagent.** Add `match /devices/{tokenId}` under `members/{uid}` with an `isValidDevice(d)` helper matching the shape above. pushClaims needs no rule: it falls through to deny. Add a comment that it is Admin-only.
- [ ] **Step 4: Run `npm --prefix web run test:rules`.** Expected: all PASS, old and new.
- [ ] **Step 5: Commit** `feat(rules): member device tokens for push (P10)`.

### Task 2: Storage rules, Storage emulator tests, and the lifecycle file

**Files:**
- Modify: `storage.rules`
- Modify: `web/package.json`: `test:rules` changes `--only firestore,auth` to `--only firestore,auth,storage`
- Create: `web/test/storage.rules.test.ts`
- Create: `storage.lifecycle.json`
- Modify: `docs/firebase.md`: a "Storage retention" section with the apply command `gcloud storage buckets update gs://hearthguard-2026.firebasestorage.app --lifecycle-file=storage.lifecycle.json` and the verify command `gcloud storage buckets describe gs://hearthguard-2026.firebasestorage.app --format="json(lifecycle_config)"`

**Interfaces:**
- Produces: object path `households/{hid}/events/{eventId}/snapshot.{jpg|png}`. The rules use `firestore.get(/databases/(default)/documents/households/$(hid))` and `.../events/$(eventId)`.

- [ ] **Step 1: Write the failing tests** in `web/test/storage.rules.test.ts` (`// @vitest-environment node`).
  - Setup: `initializeTestEnvironment` with both `firestore` (rules from `firestore.rules`, 127.0.0.1:8080) and `storage` (rules from `storage.rules`, 127.0.0.1:9199).
  - Seed, with rules disabled:
    - household `alice` with members `{alice:"primary", bob:"secondary"}`
    - event `ePush` with `actions:[{type:"push"}]`
    - event `eSound` with `actions:[{type:"sound",sound:"bark",on:"detecting"}]`
    - event `eEsc` with `actions:[{type:"escalate"}]`
  - A shared `jpeg = new Uint8Array([0xff,0xd8,0xff,0xd9])` with `{contentType:"image/jpeg"}`.
  - Tests:
    - `it("lets a primary upload a snapshot for a push event")`: `uploadBytes(ref(alice,"households/alice/events/ePush/snapshot.jpg"))` → assertSucceeds. The same for `eEsc` → assertSucceeds.
    - `it("refuses a snapshot for a sound-only event")`: `eSound` → assertFails.
    - `it("refuses a snapshot for a missing event")`: `eNope` → assertFails.
    - `it("refuses secondaries and non-members writing")`: bob on `ePush` → assertFails. Carol → assertFails.
    - `it("refuses wrong names, types and sizes")`:
      - `clip.webm` → assertFails
      - `other.jpg` → assertFails
      - contentType `text/plain` → assertFails
      - 2 MB + 1 bytes → assertFails
    - `it("refuses overwrite and delete")`: a second upload to the same path → assertFails. `deleteObject` → assertFails.
    - `it("lets members read, not others")`: bob `getBytes` on the uploaded `ePush` snapshot → assertSucceeds. Carol → assertFails.
- [ ] **Step 2: Run `npm --prefix web run test:rules`.** Expected: the storage tests FAIL (deny-all).
- [ ] **Step 3: Write `storage.rules`.**
  - Helpers: `household(hid)`, `role(hid)` (`request.auth.uid in members ? members[uid] : ""`), `isMember`, `isPrimary` (`primary`/`owner`).
  - `pushOrEscalate(hid, eid)`: `firestore.exists(eventPath) && ({"type":"push"} in ev.actions || {"type":"escalate"} in ev.actions)`.
  - The create condition is `resource == null && file.matches('snapshot[.](jpg|png)') && size < 2*1024*1024 && contentType.matches('image/(jpeg|png)')`.
  - update and delete are false. Everything else is denied by default.
- [ ] **Step 4: Write `storage.lifecycle.json`.** Content: `{"rule":[{"action":{"type":"Delete"},"condition":{"age":7,"matchesPrefix":["households/"]}}]}`.
- [ ] **Step 5: Run `npm --prefix web run test:rules`.** Expected: all PASS.
- [ ] **Step 6: Commit** `feat(storage): snapshot rules and 7-day lifecycle (P10)`.

### Task 3: The Cloud Function `onEventWritten`

**Files:**
- Create: `functions/package.json`
  - deps: `firebase-admin`, `firebase-functions`
  - dev deps: `typescript`, `vitest`
  - `"main": "lib/index.js"`, `"engines": {"node": "22"}`
  - scripts: `build` (`tsc`), `test` (`vitest run --exclude 'test/**'`), and `test:emulator` (`npx -y firebase-tools@latest emulators:exec --config ../firebase.json --project hearthguard-2026 --only firestore "vitest run test/"`)
- Create: `functions/tsconfig.json` (module NodeNext, outDir `lib`, strict), and `functions/.gitignore` (`lib/`, `node_modules/`)
- Create: `functions/src/notify.ts`: the pure logic plus `notifyEvent`, with dependencies injected
- Create: `functions/src/index.ts`: the trigger wiring only
- Test: `functions/src/notify.test.ts`, `functions/test/notify.emulator.test.ts`
- Modify: `firebase.json`: add `"functions": [{"source":"functions","codebase":"default","runtime":"nodejs22","predeploy":["npm --prefix \"$RESOURCE_DIR\" ci","npm --prefix \"$RESOURCE_DIR\" run build"]}]`, and an emulator entry `"functions": {"port": 5001}`

**Interfaces:**
- Produces (in `notify.ts`):
  - `type EventLike = { status: string; actions: {type:string}[]; notifiedAt: unknown | null; ruleName: string; room: string; alertText: string | null }`
  - `shouldNotify(after: EventLike | undefined): boolean`
  - `buildMessage(ev: EventLike, hid: string, eventId: string, tokens: string[], origin = "https://hearthguard-2026.web.app"): MulticastMessage` (from `firebase-admin/messaging`)
  - `primaryUids(members: Record<string,string> | undefined): string[]`: returns `primary` and `owner` roles
  - `DEAD_TOKEN_CODES = ["messaging/registration-token-not-registered", "messaging/invalid-argument", "messaging/invalid-registration-token"]`
  - `notifyEvent(db: Firestore, send: (m: MulticastMessage) => Promise<BatchResponse>, hid: string, eventId: string, now = Date.now()): Promise<"skipped"|"claimed-elsewhere"|"sent"|"no-devices">`
  - In `index.ts`: `onEventWritten = onDocumentWritten({document: "households/{hid}/events/{eventId}", region: "us-central1", retry: true}, ...)`. It returns early on `!shouldNotify(after)`, otherwise calls `notifyEvent(getFirestore(), (m) => getMessaging().sendEachForMulticast(m), hid, eventId)`.

- [ ] **Step 1: Write the failing unit tests** in `notify.test.ts`.
  - `shouldNotify`:
    - true for `{status:"confirmed", actions:[{type:"push"}], notifiedAt:null}`
    - false for `pending`, for `dismissed`, for no push action (`[{type:"sound"}]`), when `notifiedAt` is set, and for `undefined`
  - `buildMessage(ev, "h1", "e1", ["a","b"])`:
    - `.tokens` equals `["a","b"]`
    - `.webpush.notification.title === "Unattended fire — Kitchen"`
    - `.body === "Smoke near the stove"`
    - `.tag === "e1"`
    - `.webpush.fcmOptions.link === "https://hearthguard-2026.web.app/alerts/h1/e1"`
    - `.data` deep-equals `{hid:"h1", eventId:"e1"}`
    - `.webpush.notification` has no `image` key
    - with `alertText:null` the body equals `ruleName`
  - `primaryUids({a:"primary", b:"secondary", c:"owner"})` → `["a","c"]`. `primaryUids(undefined)` → `[]`.
- [ ] **Step 2: Run `npm --prefix functions install && npm --prefix functions test`.** Expected: FAIL (module missing).
- [ ] **Step 3: Implement the pure functions in `functions/src/notify.ts`.**
- [ ] **Step 4: Run `npm --prefix functions test`.** Expected: PASS.
- [ ] **Step 5: Write the failing emulator test** in `functions/test/notify.emulator.test.ts`.
  - Setup: `initializeApp({projectId:"hearthguard-2026"})` with `FIRESTORE_EMULATOR_HOST` set by emulators:exec. Clear data between tests through `DELETE http://127.0.0.1:8080/emulator/v1/projects/hearthguard-2026/databases/(default)/documents`.
  - Seed: household `h1` with members `{u1:"primary", u2:"secondary"}`, device docs `members/u1/devices/d1 {token:"t1"}`, `members/u1/devices/d2 {token:"t2"}` and `members/u2/devices/d3 {token:"t3"}`, and event `e1` confirmed with a push action and `notifiedAt:null`.
  - The fake `send` records its calls and returns `responses` per token.
  - Tests:
    - `it("sends once to primaries only and stamps notifiedAt")`:
      - the first `notifyEvent` → `"sent"`, and `send` was called once with tokens `["t1","t2"]`
      - `e1.notifiedAt` is a Timestamp, and the claim `state == "sent"`
      - a second `notifyEvent` → `"claimed-elsewhere"`, and `send` is still called once
    - `it("concurrent invocations send once")`: `Promise.all` of two `notifyEvent` calls → `send` called once.
    - `it("prunes dead tokens")`: the fake returns `t2` failed with code `messaging/registration-token-not-registered` → `devices/d2` no longer exists, `d1` remains.
    - `it("throws on all-transient failure and lets a retry re-claim after the lease")`:
      - The fake fails all tokens with `messaging/internal-error` → `notifyEvent` rejects, and `notifiedAt` stays null.
      - Calling again with `now + 61_000` and a succeeding fake → `"sent"`.
    - `it("no devices → no-devices, notifiedAt stamped")`.
- [ ] **Step 6: Run `npm --prefix functions run test:emulator`.** Expected: FAIL.
- [ ] **Step 7: Implement `notifyEvent`.**
  - Claim in a `runTransaction`: re-read the event (stop with `"skipped"` if `!shouldNotify`), read the claim, and refuse with `"claimed-elsewhere"` if it is `sent` or has `leaseUntil > now`. Otherwise set `{state:"sending", leaseUntil: Timestamp.fromMillis(now+60_000)}`.
  - Then read the household, collect the primaries' device docs, `send`, and delete the docs whose error code is in `DEAD_TOKEN_CODES`.
  - Success (`successCount>0`, or zero tokens): a batch sets `notifiedAt: FieldValue.serverTimestamp()` and the claim `state:"sent"`.
  - Otherwise throw `Error("all sends failed")`.
  - Log `{hid, eventId, tokens, success, failure}` with `logger.info`.
- [ ] **Step 8: Write `functions/src/index.ts`, then run the checks.** `npm --prefix functions run build && npm --prefix functions test && npm --prefix functions run test:emulator`. Expected: build clean, all PASS.
- [ ] **Step 9: Commit** `feat(functions): FCM push on confirmed push events (P10)`.

### Task 4: Storage SDK wiring and snapshot helpers

**Files:**
- Modify: `web/src/firebase/app.ts`: `export const storage = getStorage(app)`, plus `connectStorageEmulator(storage, "127.0.0.1", 9199)` under `usingEmulators`
- Create: `web/src/alerts/snapshots.ts`
- Test: `web/src/alerts/snapshots.test.ts`, `web/test/snapshots.emulator.test.ts`

**Interfaces:**
- Consumes: `Action` and `EventDoc` from `web/src/rules/model.ts`; `db` and `storage` from `firebase/app.ts`.
- Produces:
  - `shouldUploadSnapshot(actions: Action[]): boolean`
  - `snapshotPath(hid: string, eventId: string, type: "image/jpeg"|"image/png"): string`
  - `uploadEventSnapshot(deps: {db: Firestore; storage: FirebaseStorage}, hid: string, eventId: string, actions: Action[], blob: Blob): Promise<string | null>`: returns the path, or `null` without any Storage or Firestore call when it should not upload. It uploads with `uploadBytes(ref, blob, {contentType: blob.type})`, then `updateDoc(event, {snapshotPath})`.
  - `type SnapshotState = {kind:"loaded"; url:string} | {kind:"uploading"} | {kind:"stayed-home"} | {kind:"expired"} | {kind:"error"; message:string}`
  - `snapshotPlaceholder(ev: EventDoc, now: number): "uploading" | "stayed-home"`: returns `"uploading"` iff `shouldUploadSnapshot(ev.actions)` and `createdAt` is under 30 s old (null `createdAt` counts as fresh). Otherwise `"stayed-home"`.
  - `loadSnapshot(storage: FirebaseStorage, path: string): Promise<SnapshotState>`: uses `getBlob` and `URL.createObjectURL`. The error code `storage/object-not-found` gives `expired`.

- [ ] **Step 1: Write the failing unit tests.**
  - `shouldUploadSnapshot`: `[{type:"sound",sound:"bark",on:"detecting"}]` → false; `[]` → false; `[{type:"push"}]` → true; `[{type:"escalate"}]` → true; `[{type:"siren"}]` → false.
  - `snapshotPath("h","e","image/png")` → `"households/h/events/e/snapshot.png"`.
  - `uploadEventSnapshot` with sound-only actions → `null`. Use `vi.mock("firebase/storage")` and `vi.mock("firebase/firestore")` to show `uploadBytes` and `updateDoc` were never called.
  - `snapshotPlaceholder`: push action at 10 s old → `uploading`; push at 31 s → `stayed-home`; sound-only at 1 s → `stayed-home`.
  - `loadSnapshot` with `getBlob` rejecting `{code:"storage/object-not-found"}` → `{kind:"expired"}`.
- [ ] **Step 2: Run `npm --prefix web test -- src/alerts/snapshots.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement `snapshots.ts` and the `app.ts` change.**
- [ ] **Step 4: Run the same command.** Expected: PASS.
- [ ] **Step 5: Write the emulator test** `web/test/snapshots.emulator.test.ts`.
  - Use `initializeTestEnvironment` with firestore and storage, and alice's authenticated context's `firestore()` and `storage()`.
  - The seeded event `eSound` has sound-only actions; the seeded event `ePush` has a push action.
  - `uploadEventSnapshot(..., "eSound", soundActions, jpegBlob)` → null. Then `listAll(ref(storage,"households/alice/events/eSound"))` has 0 items, and the event's `snapshotPath` is still null.
  - `ePush` → a path is returned, `listAll` has 1 item, and the event's `snapshotPath` equals the path.
- [ ] **Step 6: Run `npm --prefix web run test:rules`.** Expected: PASS. It runs every file in `test/`.
- [ ] **Step 7: Commit** `feat(alerts): snapshot upload gated on push/escalate (P10)`.

### Task 5: Push registration, service worker, and manifest

**Files:**
- Modify: `web/src/firebase/app.ts`: `export async function getMessagingIfSupported(): Promise<Messaging | null>` (lazy, cached, using `isSupported()` from `firebase/messaging`)
- Create: `web/src/alerts/push.ts`
- Create: `web/public/firebase-messaging-sw.js`
- Create: `web/public/manifest.webmanifest`, `web/public/icons/icon-192.png`, `web/public/icons/icon-512.png`
  - The icons are original: a simple flame-in-house glyph on a solid background. Generate them with a small checked-in script, `web/scripts/make-icons.mjs`, that writes PNGs without new dependencies (e.g. hand-encoded PNG with zlib from node), or with `rsvg-convert`/`convert` if present. Commit the PNGs.
- Modify: `web/index.html`: add `<link rel="manifest" href="/manifest.webmanifest">`, `<meta name="theme-color" content="#b23a1e">` and `<link rel="apple-touch-icon" href="/icons/icon-192.png">`
- Test: `web/src/alerts/push.test.ts`

**Interfaces:**
- Produces:
  - `type PushSupport = "unsupported" | "default" | "granted" | "denied"`
  - `pushSupport(env = {Notification: globalThis.Notification, serviceWorker: navigator.serviceWorker, messagingSupported: boolean}): PushSupport`
  - `tokenId(token: string): Promise<string>`: SHA-256 hex via `crypto.subtle`
  - `registerDevice(db: Firestore, hid: string, uid: string, token: string, userAgent: string): Promise<void>`: `setDoc(..., {token, userAgent: ua.slice(0,300), createdAt: serverTimestamp(), updatedAt: serverTimestamp()})` when the doc is new, otherwise `updateDoc({token, userAgent, updatedAt})`. Use `getDoc` first.
  - `enablePush(hid: string, uid: string): Promise<PushSupport>`:
    1. request permission
    2. if granted: `navigator.serviceWorker.register("/firebase-messaging-sw.js")`, then `getToken(messaging, {vapidKey: VAPID_KEY, serviceWorkerRegistration})`, then `registerDevice`
    3. return the final permission
  - `VAPID_KEY` is exported from `web/src/firebase/config.ts`, with the value from Global Constraints.
  - The service worker:
    - `importScripts` of `https://www.gstatic.com/firebasejs/<the installed firebase version>/firebase-app-compat.js` and `firebase-messaging-compat.js`
    - `firebase.initializeApp(<same public config literal>)` and `firebase.messaging()`. The FCM `webpush.notification` is shown automatically.
    - add a `notificationclick` handler that focuses an open client whose URL matches, or else `clients.openWindow(event.notification.data?.FCM_MSG?.notification?.click_action ?? event.notification.data?.FCM_MSG?.fcmOptions?.link ?? "/alerts")`. Check the exact payload shape in the Firebase docs (Context7) before writing it.
  - The manifest: `{"name":"Hearthguard","short_name":"Hearthguard","start_url":"/alerts","scope":"/","display":"standalone","background_color":"#1b1b1f","theme_color":"#b23a1e","icons":[{"src":"/icons/icon-192.png","sizes":"192x192","type":"image/png"},{"src":"/icons/icon-512.png","sizes":"512x512","type":"image/png","purpose":"any maskable"}]}`

- [ ] **Step 1: Write the failing tests** in `push.test.ts`.
  - `pushSupport`: `{Notification: undefined}` → `unsupported`; `messagingSupported:false` → `unsupported`; `Notification.permission="denied"` → `denied`; `"default"` → `default`; `"granted"` → `granted`.
  - `tokenId("abc")` → `"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"`.
  - `registerDevice` called twice with the same token: mock `firebase/firestore` so the first `getDoc` reports missing and the second reports existing. Assert one `setDoc` then one `updateDoc`, both at the doc path `households/h/members/u/devices/<tokenId>`.
- [ ] **Step 2: Run `npm --prefix web test -- src/alerts/push.test.ts`.** Expected: FAIL.
- [ ] **Step 3: Implement `push.ts`, the `app.ts` helper, the `VAPID_KEY`, the SW, the manifest, the icons and the `index.html` tags.**
- [ ] **Step 4: Run `npm --prefix web test && npm --prefix web run build`.** Expected: PASS. `web/dist/firebase-messaging-sw.js` and `web/dist/manifest.webmanifest` exist (check with `ls`).
- [ ] **Step 5: Commit** `feat(alerts): web push registration, service worker and manifest (P10)`.

### Task 6: Alerts feed and alert detail UI

**Files:**
- Modify: `web/src/ui/alerts/AlertsScreen.tsx`
- Create: `web/src/ui/alerts/PushCard.tsx`, `web/src/ui/alerts/AlertDetail.tsx`, `web/src/ui/alerts/useEvent.ts`, `web/src/ui/alerts/alerts.css`
- Modify: `web/src/App.tsx`: add `<Route path="alerts/:hid/:eventId" element={<AlertDetail />} />`
- Modify: `web/src/rules/eventsRepo.ts`: add `watchEvent(db, hid, eventId, cb: (e: EventDoc | null) => void, onError?: (e: Error) => void): Unsubscribe`
- Test: `web/src/ui/alerts/alerts.test.tsx`

**Interfaces:**
- Consumes:
  - `useEvents(hid, watch?)` and `EventsState` from `web/src/ui/hub/useEvents.ts`
  - `ago` and `eventTime` from `web/src/ui/hub/format.ts`
  - `ackEvent` from `eventsRepo`
  - `snapshotPlaceholder`, `loadSnapshot` and `SnapshotState` (Task 4)
  - `pushSupport` and `enablePush` (Task 5)
  - `useAuth` from `web/src/auth/AuthProvider`
- Produces:
  - `AlertsScreen({deps?})`
  - `AlertDetail({deps?})`
  - `PushCard({support, onEnable})`
  - `useEvent(hid, eventId, watch = watchEvent): {status:"loading"} | {status:"missing"} | {status:"ready"; event: EventDoc} | {status:"error"; message:string}`

  Use a `deps` injection like `HubScreen` (`watchEvents`, `watchEvent`, `ack`, `loadSnapshot`, `pushSupport`, `enablePush`, `now`), so tests need no Firebase.

**Copy (exact):**
- PushCard:
  - `default`: a button "Enable alerts" with the text "Get a notification on this phone when Hearthguard confirms an alert."
  - `granted`: "Alerts are on for this device."
  - `denied`: "Notifications are blocked. Open the site settings in Chrome and allow notifications, then reload."
  - `unsupported`: "This browser can't receive push alerts. Use Chrome on Android or desktop."
- Feed:
  - Each row links to `/alerts/<hid>/<id>` and shows the severity, `ruleName`, `room`, `ago`, and `alertText` (if any).
  - Ack badge: "Seen", "False alarm", or nothing.
  - Rows with status `pending` or `dismissed` get the class `muted`.
  - Empty: "No alerts yet."
- Detail:
  - Snapshot states: "Snapshot uploading…", "No snapshot — this event's image stayed in the home.", "Snapshot expired (deleted after 7 days)."
  - Buttons: "Seen it", "False alarm". Once acked: "Marked <Seen|False alarm> <ago>"; the buttons are not shown.
  - Missing event: "This alert no longer exists."
  - Wrong household (`hid !== user.uid`): "This alert belongs to another household."
  - Back link: "All alerts".
- Foreground banner: while `/alerts` is open, `onMessage` shows a dismissible banner "New alert: <title>".

- [ ] **Step 1: Write the failing tests** in `alerts.test.tsx` (MemoryRouter + injected deps, no Firebase).
  - `it("shows the enable card and registers on tap")`: support `default` → click "Enable alerts" → `enablePush` was called with `("u1","u1")`, and the card then shows "Alerts are on for this device." when it resolves `granted`.
  - `it("explains blocked and unsupported")`: `denied` → the blocked text; `unsupported` → the unsupported text; no "Enable alerts" button in either.
  - `it("lists events newest first with ack badges and muted pending")`: three events (one acked `false_alarm`, one `pending`) → the row texts are in order, a "False alarm" badge shows, and the pending row has class `muted`.
  - `it("detail acks Seen it once")`: click "Seen it" → `ack` was called with `("u1","e1","seen")`. Rerender the event with `ack` set → the buttons are gone and "Marked Seen" shows.
  - `it("detail shows uploading, stayed-home and expired states")`: push event 5 s old with null `snapshotPath` → "Snapshot uploading…"; sound-only → "…stayed in the home."; a path plus `loadSnapshot` resolving expired → "Snapshot expired".
  - `it("detail refuses another household and missing events")`: route `/alerts/other/e1` → the other-household text; `watchEvent` yields null → "This alert no longer exists."
- [ ] **Step 2: Run `npm --prefix web test -- src/ui/alerts`.** Expected: FAIL.
- [ ] **Step 3: Implement the components, `useEvent`, `watchEvent`, the route and the CSS** (follow `styles.css` tokens; no new libraries). The detail revokes object URLs on unmount.
- [ ] **Step 4: Run `npm --prefix web test && npm --prefix web run build`.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(alerts): alerts feed, detail and push card (P10)`.

### Task 7: Push-test tool, deploy, retention, and Pixel verification

**Files:**
- Create: `functions/scripts/push-test.mjs`
  - Uses the Admin SDK with ADC and project `hearthguard-2026`.
  - Args: `--hid <uid> [--sound-only] [--no-snapshot]`.
  - Writes a confirmed event with all `isValidEvent` fields: `ruleId:"push-test"`, `ruleName:"Test alert"`, `room:"Kitchen"`, `actions:[{type:"push"}]` (or a sound action with `--sound-only`), `alertText:"Test alert from Hearthguard"`, `createdAt` the server time, and the other fields null or defaults.
  - Unless `--no-snapshot` or `--sound-only`, it uploads `functions/scripts/test-snapshot.jpg` (an original, generated image) and sets `snapshotPath`.
  - It prints the event id and the ISO write time.
- Modify: `docs/firebase.md`: notes on Functions, push testing and Storage retention.

- [ ] **Step 1: Run the full local suite.** `npm --prefix web test && npm --prefix web run test:rules && npm --prefix functions test && npm --prefix functions run test:emulator && npm --prefix web run build`. Expected: all PASS.
- [ ] **Step 2: Stop for the owner: the deploy.** It is an outward-facing action. Show the exact command: `npx -y firebase-tools@latest deploy --project hearthguard-2026 --only functions,hosting,firestore,storage`. Point out that it carries the pending P05/P09 Firestore rules and does not touch Remote Config. After a yes, run it and accept the Storage → Firestore IAM grant prompt. Expected: "Deploy complete!", and `onEventWritten(us-central1)` is listed.
- [ ] **Step 3: Apply the retention rule.**
  - Apply: `gcloud storage buckets update gs://hearthguard-2026.firebasestorage.app --lifecycle-file=storage.lifecycle.json`
  - Verify: `gcloud storage buckets describe gs://hearthguard-2026.firebasestorage.app --format="json(lifecycle_config)"`. Expected: a Delete rule with age 7 and prefix `households/`.
- [ ] **Step 4: Owner on the Pixel 7a.**
  1. Open `https://hearthguard-2026.web.app/alerts`.
  2. Sign in with the same Google account as the hub.
  3. Install the app (Chrome menu → Install app).
  4. Open it from the home screen, then tap Enable alerts and Allow.
  5. Confirm that the device doc exists: `firestore_list_documents` on `households/<uid>/members/<uid>/devices`.
- [ ] **Step 5: Run `node functions/scripts/push-test.mjs --hid <uid>`** with the screen locked. The owner reports the arrival time. Record the delta (target < 5 s), and repeat with the screen unlocked and the app closed. Check the function logs: `npx -y firebase-tools@latest functions:log --only onEventWritten`.
- [ ] **Step 6: Tap the notification.** It opens `/alerts/<uid>/<id>` with the snapshot. Tap "Seen it", then run a second test event and tap "False alarm". Verify `ack.kind` on both events with `firestore_get_document`.
- [ ] **Step 7: Run `node functions/scripts/push-test.mjs --hid <uid> --sound-only`.** Verify: no notification arrives, and `gcloud storage ls gs://hearthguard-2026.firebasestorage.app/households/<uid>/events/<id>/` lists nothing.
- [ ] **Step 8: Record the observations** (latencies, installed vs tab, locked vs unlocked) in `docs/firebase.md` under "Push on Pixel 7a", which answers the item's open question. Commit `docs: P10 push verification and retention notes`.
