# P13 Escalation and Second Contact Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Secondary members join by one-time invite link, and a scheduled Cloud Function pushes unacknowledged escalate-action events to them about 60 s after the event, with the hub closed.

**Architecture:** All membership changes run in callable Cloud Functions (Admin SDK) whose core logic is plain async functions tested against the Firestore emulator. The escalation sweep reuses P10's `notifyEvent`, generalised by a `kind` option, and waits inside a run for events that fall due before the next run. The web app resolves "my household" via a new `users/{uid}` doc and gains `/join/:hid/:inviteId` and `/household` screens.

**Tech Stack:** Firebase Functions v2 (Node 22, `firebase-functions` 7, `firebase-admin` 14), Firestore rules, React 19 + react-router 8, Vitest 5, `@firebase/rules-unit-testing` 6.

**Spec:** `docs/superpowers/specs/2026-11-18-p13-escalation-and-second-contact-design.md`

**Chain instructions (from the spec, keep):** You are already in this item's isolated worktree (`.worktrees/P13`); do not create another worktree. When you reach `superpowers:finishing-a-development-branch`, run `/pick done P13` first.

## Global Constraints

- Region `us-central1`; functions 2nd gen; runtime nodejs22.
- No email or other PII stored anywhere (invites, users, profiles).
- `members` on the household doc is never client-writable.
- Invite: random 128-bit id generated server side (`randomBytes(16).toString("hex")`), `expiresAt = createdAt + 24 h`, at most 5 open invites per household.
- Escalation: `escalateAfterSec` default 60 (settings range 15..600); events older than 1 h ignored; retries stop 10 min after `dueAt`; scheduled `every 1 minutes`, `timeoutSeconds: 120`.
- Escalation claim doc id: `pushClaims/{eventId}__escalation`.
- Escalation push: title `Backup alert: <ruleName> — <room>`, body `No one has responded for <N> s. <alertText ?? ruleName>`, same link `/alerts/<hid>/<eventId>` and tag as P10.
- All callables require a signed-in, non-anonymous user. App Check not enforced on them.
- UI copy in English, plain classes (P15 styles later).
- Emulator tests use `firebase.test.json` ports; web emulator tests read hosts via `web/test/emulatorHosts.ts`.

## Review Focus

- A member opens an old invite link again → `already-member`, the Join screen goes straight to Alerts, no error. (Task 3 test, Task 7 test.)
- The owner opens their own household's invite link → `is-owner` and a plain "This is your own household" message. (Task 3, Task 7.)
- A household doc without `settings` (or the household doc missing) → the sweep uses 60 s and never throws. (Task 2.)
- An `ack` written in the moment between the sweep's query and its send → no push, `escalatedAt` stays null. (Task 1 transaction re-read; Task 2 test.)
- A removed secondary's phone reopens the app → `resolveHousehold` falls back to their own household, and no further pushes reach the deleted device tokens. (Task 3 deletes devices; Task 5 test.)

---

### Task 1: Generalise `notifyEvent` for escalation

**Files:**
- Modify: `functions/src/notify.ts`
- Test: `functions/src/notify.test.ts`, `functions/test/notify.emulator.test.ts`

**Interfaces:**
- Produces:
  - `type NotifyKind = "primary" | "escalation"`
  - `secondaryUids(members: Record<string,string> | undefined): string[]`
  - `shouldEscalate(ev: EscalationLike | undefined): boolean`, where `EscalationLike = EventLike & { ack: unknown | null; escalatedAt: unknown | null }`. It is true when `status === "confirmed"`, actions include `escalate`, `ack == null` and `escalatedAt == null`.
  - `buildEscalationMessage(ev, hid, eventId, tokens, afterSec, origin?) : MulticastMessage`. It has the same shape as `buildMessage`, with the escalation title and body from Global Constraints.
  - `notifyEvent(db, send, hid, eventId, now = Date.now(), opts: { kind?: NotifyKind; afterSec?: number } = {}): Promise<NotifyResult>`. `NotifyResult` gains `"abandoned"`. With `kind: "escalation"`:
    - claim id `${eventId}__escalation`
    - stamp field `escalatedAt`
    - recipients `secondaryUids`
    - eligibility `shouldEscalate`
    - message `buildEscalationMessage(…, opts.afterSec ?? 60)`
    - a claim with `state: "abandoned"` returns `"abandoned"`
  - `abandonEscalation(db, hid, eventId): Promise<void>`: in a transaction, sets the claim to `{state: "abandoned"}` unless it is `sent`, and logs at error level `escalation-abandoned`.
  - The default kind (`"primary"`) behaves exactly as today.

- [ ] **Step 1: Unit tests** in `notify.test.ts`:
  - `secondaryUids({a:"primary",b:"secondary",c:"owner"})` → `["b"]`.
  - `shouldEscalate`: true for confirmed + `[{type:"escalate"}]` + ack null + escalatedAt null. False for each of: pending, dismissed, ack set, escalatedAt set, actions without escalate.
  - `buildEscalationMessage(ev{ruleName:"Unattended fire",room:"Kitchen",alertText:"Smoke near the stove"}, "h1","e1",["t"],60)`:
    - `webpush.notification.title === "Backup alert: Unattended fire — Kitchen"`
    - `body === "No one has responded for 60 s. Smoke near the stove"`
    - `fcmOptions.link` ends with `/alerts/h1/e1`
    - `tag === "e1"`
- [ ] **Step 2:** Run `npm --prefix functions test`. Expected: FAIL (not exported).
- [ ] **Step 3:** Implement the above in `notify.ts`. Choose the per-kind pieces from one small table object keyed by kind, so the transaction and send path stay single.
- [ ] **Step 4: Emulator tests** in `notify.emulator.test.ts`. Seed the escalation event with `actions:[{type:"escalate"}]`, `ack:null`, `escalatedAt:null`. Cases:
  - **sends:** escalation sends only to `t3` (u2 secondary), stamps `escalatedAt`, and leaves `notifiedAt` untouched.
  - **acked:** an event with `ack` set → `"skipped"`, no send, `escalatedAt` null.
  - **twice:** two concurrent escalation calls → exactly one send.
  - **independent claims:** a P10 primary claim marked `sent` does not block the escalation.
  - **abandoned:** `abandonEscalation` then `notifyEvent(kind:"escalation")` → `"abandoned"`, no send.
  - **no secondaries:** a household without secondaries → `"no-devices"`, `escalatedAt` stamped.
- [ ] **Step 5:** Run `npm --prefix functions test && npm --prefix functions run test:emulator`. Expected: all PASS, and the existing P10 tests are unchanged and passing.
- [ ] **Step 6:** Commit: `feat(p13): notifyEvent escalation kind`.

### Task 2: Escalation sweep

**Files:**
- Create: `functions/src/escalate.ts`, `functions/src/escalate.test.ts`, `functions/test/escalate.emulator.test.ts`
- Modify: `functions/src/index.ts`, `firestore.indexes.json`

**Interfaces:**
- Consumes: `notifyEvent(…, {kind:"escalation", afterSec})`, `abandonEscalation` (Task 1).
- Produces:
  - `type Due = { hid: string; eventId: string; dueAt: number; afterSec: number }`
  - `planSweep(candidates: Due[], runStart: number): { now: Due[]; wait: Due[]; abandon: Due[] }`. This is pure:
    - `abandon` if `runStart > dueAt + 600_000`
    - `now` if `dueAt <= runStart`
    - `wait` if `dueAt < runStart + 60_000`
    - otherwise it is dropped
  - `runSweep(db, send, opts?: { now?: () => number; sleep?: (ms:number)=>Promise<void> }): Promise<{ sent: number; skipped: number; abandoned: number; failed: number }>`
  - `export const escalateSweep = onSchedule({ schedule: "every 1 minutes", region: "us-central1", timeoutSeconds: 120 }, …)` in `index.ts`.

- [ ] **Step 1: Unit tests** for `planSweep`, with runStart = 1_000_000:
  - due 999_000 → now
  - due 1_030_000 → wait
  - due 1_060_000 → dropped
  - due 1_000_000 − 600_001 → abandon
  - due exactly 1_000_000 → now
- [ ] **Step 2:** Run `npm --prefix functions test`. Expected: FAIL.
- [ ] **Step 3: Implement `planSweep` and `runSweep`.** `runSweep`:
  - Queries `collectionGroup("events")` with `status == "confirmed"`, `escalatedAt == null` and `createdAt >= Timestamp.fromMillis(runStart - 3_600_000)`.
  - Keeps docs passing `shouldEscalate`, reads each household's `settings.escalateAfterSec` once per run (default 60 when the doc or field is missing), and computes `dueAt = createdAt.toMillis() + afterSec*1000`.
  - Abandons, sends `now` in parallel, then for `wait` sleeps until each `dueAt` (sorted, one loop) and calls `notifyEvent`, which re-reads the event, so a late ack wins.
  - Catches and logs each event's error (counts `failed`) and never rethrows. `claimed-elsewhere` counts as skipped.
  - Add the `escalateSweep` export in `index.ts`, calling `runSweep(getFirestore(), m => getMessaging().sendEachForMulticast(m))` and logging the counts.
- [ ] **Step 4:** Add the index to `firestore.indexes.json`: collectionGroup `events`, queryScope `COLLECTION_GROUP`, fields `status` ASC, `escalatedAt` ASC, `createdAt` ASC.
- [ ] **Step 5: Emulator tests** in `escalate.emulator.test.ts`, using the fake send and a fake clock and sleep (sleep advances the clock). Cases:
  - **overdue:** an event 70 s old is sent once.
  - **waits:** an event 30 s old is sent after the sleep, and the sleep was called with ≈30_000.
  - **ack during wait:** the fake sleep writes `ack` before the send → no send, `escalatedAt` null.
  - **too old:** an event older than 1 h → untouched.
  - **custom delay:** `settings.escalateAfterSec: 120` with an event 70 s old → not sent this run.
  - **no settings:** no `settings` field and an event 70 s old → sent.
  - **stale:** an event 11 min past due → abandoned, no send.
  - **failing send:** a send that throws for one event → `failed: 1`, and the other event is still sent.
  - **parallel runs:** two `runSweep` in parallel → one send.
- [ ] **Step 6:** Run `npm --prefix functions test && npm --prefix functions run test:emulator && npm --prefix functions run build`. Expected: PASS, and tsc is clean.
- [ ] **Step 7:** Commit: `feat(p13): scheduled escalation sweep`.

### Task 3: Membership callables

**Files:**
- Create: `functions/src/members.ts`, `functions/src/members.test.ts`, `functions/test/members.emulator.test.ts`
- Modify: `functions/src/index.ts`

**Interfaces:**
- Produces:
  - `type MemberErrorCode = "unauthenticated" | "anonymous" | "bad-request" | "not-primary" | "not-owner" | "not-member" | "too-many-invites" | "invite-missing" | "invite-expired" | "invite-used" | "invite-revoked" | "is-owner" | "already-member" | "in-another-household" | "owns-household" | "cannot-change-owner"`
  - `class MemberError extends Error { code: MemberErrorCode }`
  - `type Caller = { uid: string; anonymous: boolean }`
  - Core functions, each `(db: Firestore, caller: Caller | null, data: unknown, now = Date.now())`:
    - `createInvite` → `{ inviteId: string; expiresAt: number }`
    - `previewInvite` → `{ state: "open"|"expired"|"used"|"revoked"|"missing"; ownerName: string }`. `ownerName` is `members/{ownerUid}.displayName` or `"the household owner"`.
    - `revokeInvite` → `{ ok: true }`
    - `acceptInvite` → `{ hid: string; role: "secondary" }`
    - `setMemberRole` (data `{hid, uid, role}`) → `{ ok: true }`
    - `removeMember` (data `{hid, uid}`) → `{ ok: true }`
  - In `index.ts`: six `onCall({ region: "us-central1" }, req => …)` exports with the same names. `req.auth` maps to `Caller` (`anonymous = req.auth.token.firebase.sign_in_provider === "anonymous"`). A `MemberError` is rethrown as `HttpsError("failed-precondition", e.message, { code: e.code })`; `bad-request` becomes `invalid-argument` and `unauthenticated` becomes `unauthenticated`.
- Rules for each function (Global Constraints apply):
  - **all:** `caller` null → `unauthenticated`; anonymous → `anonymous`. `hid`, `inviteId` and `uid` must be strings of 1..128 chars, else `bad-request`.
  - **create:** the caller's role in `members` is `primary` or `owner`, else `not-primary`. Open invites ≥ 5 → `too-many-invites`. Writes `{role:"secondary", createdBy, createdAt, expiresAt, usedBy:null, usedAt:null, revoked:false}`.
  - **revoke:** primary only, sets `revoked: true`.
  - **accept:** one transaction, with checks in this order:
    - missing → `invite-missing`; caller is `ownerUid` → `is-owner`; caller already in `members` → `already-member`
    - revoked → `invite-revoked`; used → `invite-used`; `now > expiresAt` → `invite-expired`
    - `users/{uid}.householdId` exists and differs → `in-another-household`
    - `households/{uid}` exists with any member other than the caller → `owns-household`
    - Writes `members.<uid> = "secondary"`, the invite's `usedBy`/`usedAt`, and `users/{uid} = {householdId: hid, role: "secondary", joinedAt}`.
  - **setMemberRole:** the caller is `ownerUid`, else `not-owner`. Target is the owner → `cannot-change-owner`; target not in members → `not-member`. Updates `members.<uid>` and `users/{uid}.role`.
  - **removeMember:** the caller is the owner, or the caller is the target. Target is the owner → `cannot-change-owner`; target not a member → `not-member`. Uses `FieldValue.delete()` on `members.<uid>`, deletes `users/{uid}`, deletes `members/{uid}` and every doc in `members/{uid}/devices`.

- [ ] **Step 1: Unit tests** in `members.test.ts` for argument validation: null caller → `unauthenticated`; anonymous → `anonymous`; `{hid: 5}` → `bad-request`. Throw before any db access: pass a `db` that throws on use.
- [ ] **Step 2: Emulator tests** in `members.emulator.test.ts`. Seed `households/o` with `{ownerUid:"o", members:{o:"primary"}}` and the profile `members/o {displayName:"Ada"}`. Cases:
  - **create:** create by `o` → invite doc exists, id is 32 hex chars. Create by a non-member → `not-primary`. A sixth open invite → `too-many-invites`.
  - **preview:** an open invite → `{state:"open", ownerName:"Ada"}`. An expired one (now + 25 h) → `"expired"`. A missing one → `"missing"`.
  - **accept:**
    - accept by `s` → members has `s:"secondary"`, `users/s.householdId == "o"`, invite `usedBy == "s"`
    - accept again by `s` → `already-member`
    - accept of the used invite by `t` → `invite-used`
    - accept by `o` → `is-owner`
    - two parallel accepts by `s` and `t` of one invite → exactly one wins
    - `t` with `households/t {members:{t:"primary", x:"secondary"}}` → `owns-household`
    - `t` with only `{t:"primary"}` → succeeds
    - `t` with `users/t.householdId == "other"` → `in-another-household`
  - **setMemberRole:** by `o` to primary → `members.s == "primary"`; by `s` → `not-owner`; targeting `o` → `cannot-change-owner`.
  - **removeMember:** by `o` → members lacks `s`; `users/s`, `members/s` and `members/s/devices/*` are gone. By `s` on themself → succeeds. By `s` on `o` → `cannot-change-owner`.
- [ ] **Step 3:** Run both test commands. Expected: FAIL.
- [ ] **Step 4:** Implement `members.ts` and the `index.ts` exports.
- [ ] **Step 5:** Run `npm --prefix functions test && npm --prefix functions run test:emulator && npm --prefix functions run build`. Expected: PASS.
- [ ] **Step 6:** Commit: `feat(p13): invite, accept and member role callables`.

### Task 4: Firestore rules

**Files:**
- Modify: `firestore.rules`
- Test: `web/test/firestore.rules.test.ts`

**Interfaces:** Produces the client access the web tasks rely on. Primaries read and list `households/{hid}/invites/*`. A user reads their own `users/{uid}`.

- [ ] **Step 1: Failing tests** in a new `describe("P13 membership")`:
  - **invites:** a primary can `getDocs(invites)`. A secondary and a non-member cannot. A primary `setDoc` on an invite fails.
  - **users:** `users/s` is readable by `s` and not by `o`. `setDoc(users/s)` by `s` fails.
  - **members map:** a primary `updateDoc` adding to `members` still fails.
  - **escalatedAt:** a primary or secondary update setting `escalatedAt` fails.
  - **secondary ack:** a secondary can set their own `ack` on an event.
  - **legacy create:** creating a household with `members: {uid:"owner"}` now fails; with `{uid:"primary"}` it succeeds.
- [ ] **Step 2:** Run `npm --prefix web run test:rules`. Expected: the new tests FAIL.
- [ ] **Step 3: Edit the rules.**
  - Add `match /invites/{inviteId} { allow read: if isPrimaryOf(hid); allow write: if false; }` inside households.
  - Add top-level `match /users/{uid} { allow read: if isOwner(uid); allow write: if false; }`.
  - In `isValidNewHousehold`, drop the `"owner"` alternative.
  - Update the header data-model comment for invites and users. P13 now owns membership through callables.
- [ ] **Step 4:** Run `npm --prefix web run test:rules`. Expected: all PASS, including the earlier suites. If a P03/P05 test asserted the legacy create succeeds, change it to assert failure and note that in the commit.
- [ ] **Step 5:** Commit: `feat(p13): rules for invites and users; drop legacy owner create`.

### Task 5: Web household resolution and member client

**Files:**
- Modify: `web/src/household/household.ts`, `web/src/household/useHousehold.ts`, `web/src/firebase/app.ts`
- Create: `web/src/household/members.ts`, `web/src/household/members.test.ts`
- Test: `web/src/household/household.test.ts`, `web/test/household.emulator.test.ts`

**Interfaces:**
- Consumes: the callables (Task 3) and the rules (Task 4).
- Produces:
  - `Household` gains `id: string` and `myRole: Role`.
  - `resolveHousehold(db, user: {uid; isAnonymous}): Promise<Household>`:
    - reads `users/{uid}`
    - if it names `hid` and `households/{hid}` is readable with `uid` in members, returns that household (`myRole` from the map)
    - otherwise (no doc, permission denied, or not a member) returns `ensureHousehold` with `id = uid`, `myRole = "primary"`
  - `ensureProfile(db, hid, user: {uid; displayName: string|null; isAnonymous}): Promise<void>`: writes `saveMemberProfile` with `displayName.slice(0,60)`, `"Guest"` for an anonymous user, else `"Member"`, only when `members/{uid}` does not exist.
  - `useHousehold` calls `resolveHousehold`, then fire-and-forget `ensureProfile` (errors logged at warn).
  - `app.ts` exports `functions = getFunctions(app, "us-central1")`, connected to the emulator at `127.0.0.1:5001` when `usingEmulators`.
  - `members.ts` exports:
    - `createInvite(hid)`, `previewInvite(hid, inviteId)`, `acceptInvite(hid, inviteId)`, `revokeInvite(hid, inviteId)`, `setMemberRole(hid, uid, role)` and `removeMember(hid, uid)`, each via `httpsCallable(functions, name)`, returning the Task 3 result types
    - `memberErrorCode(e: unknown): MemberErrorCode | "offline" | "other"`, which reads `e.details.code` and maps `functions/unavailable` to `"offline"`
    - `MEMBER_ERROR_TEXT: Record<…, string>` (plain sentences, e.g. `invite-expired`: "This invite has expired. Ask for a new link.")
    - `inviteLink(origin, hid, inviteId)` → `${origin}/join/${hid}/${inviteId}`
    - `watchInvites(db, hid, cb)` and `watchProfiles(db, hid, cb)`: `onSnapshot` lists with `onError`
- [ ] **Step 1: Failing tests.**
  - `household.emulator.test.ts`:
    - **joined:** `resolveHousehold` for `s`, where `users/s` points at `o` and `o.members` has `s` → `{id:"o", myRole:"secondary"}`.
    - **stale:** `users/s` points at `o` but `s` was removed → falls back to `{id:"s", myRole:"primary"}`, and `households/s` exists.
    - **no join:** no users doc → own household.
    - **ensureProfile:** writes once and does not overwrite an existing name.
  - `members.test.ts`:
    - `memberErrorCode({code:"functions/failed-precondition", details:{code:"invite-used"}})` → `"invite-used"`.
    - `{code:"functions/unavailable"}` → `"offline"`.
    - `inviteLink("https://x","o","abc")` → `"https://x/join/o/abc"`.
- [ ] **Step 2:** Run `npm --prefix web test && npm --prefix web run test:rules`. Expected: FAIL.
- [ ] **Step 3:** Implement. Update the existing tests and fixtures that build `Household` literals to include `id` and `myRole`.
- [ ] **Step 4:** Run `npm --prefix web test && npm --prefix web run test:rules && npm --prefix web run build`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(p13): resolve joined household; member client`.

### Task 6: Alerts and hub use the resolved household

**Files:**
- Modify: `web/src/ui/alerts/AlertsScreen.tsx`, `web/src/ui/alerts/AlertDetail.tsx`, `web/src/ui/hub/HubScreen.tsx`
- Test: `web/src/ui/alerts/alerts.test.tsx`, `web/src/ui/hub/HubScreen.test.tsx`

**Interfaces:** Consumes `Household.id` and `myRole` (Task 5). The alerts components take the hid from `useHousehold(user)` when ready (`household.household.id`), and render "Loading household…" or `<HouseholdError>` otherwise. Deps-injected tests may pass `hid` directly through a new optional `deps.hid`.

- [ ] **Step 1: Failing tests.**
  - **feed:** with `deps.hid = "o"` and user `s`, AlertsScreen calls `watchEvents` with `"o"`, and `refreshPush` or `enablePush` with `("o", "s")`.
  - **detail:** AlertDetail at `/alerts/o/e1` with `deps.hid = "o"`, user `s`, renders the event and the ack buttons, not "belongs to another household". At `/alerts/x/e1` it still refuses.
  - **hub:** WithHousehold, where household `id: "o"` ≠ uid `s`, renders "You're a member of this household. The hub runs on the owner's account." with a link to `/alerts`, and does not create a router or source manager. Inject or mock `useHousehold` and spy on `pickRouter`.
- [ ] **Step 2:** Run `npm --prefix web test`. Expected: FAIL.
- [ ] **Step 3:** Implement. In `HubScreen.WithHousehold`, create the manager and router only when the household is ready and `household.id === uid`. Pass `undefined` as the owned-router key otherwise.
- [ ] **Step 4:** Run `npm --prefix web test && npm --prefix web run build`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(p13): alerts follow the joined household; hub only for the owner`.

### Task 7: Join screen

**Files:**
- Create: `web/src/ui/household/JoinScreen.tsx`, `web/src/ui/household/household.css`, `web/src/ui/household/JoinScreen.test.tsx`
- Modify: `web/src/App.tsx` (route `join/:hid/:inviteId` inside the `RequireAuth` layout)

**Interfaces:**
- Consumes: `previewInvite`, `acceptInvite`, `memberErrorCode`, `MEMBER_ERROR_TEXT` (Task 5), `retryHousehold`, `signInPath` (P21, `web/src/auth/returnTo.ts`).
- Produces: `JoinScreen({ deps?: { preview?; accept?; navigate? } })`.
- [ ] **Step 1: Failing tests.**
  - **anonymous:** an anonymous user → "Sign in with Google to accept" and a sign-in button. No preview call.
  - **open:** preview `open` with `ownerName "Ada"` → the text "Join Ada's household as a backup contact? You'll get an alert if nobody responds to a critical alarm." with Accept and Not now.
  - **accept:** Accept → `accept("o","abc")`, `retryHousehold` called, navigate to `/alerts`.
  - **expired:** preview `expired` → the `MEMBER_ERROR_TEXT["invite-expired"]` sentence, no Accept.
  - **already member:** accept rejects `already-member` → navigate to `/alerts`, no error.
  - **own household:** accept rejects `is-owner` → "This is your own household."
  - **another household:** accept rejects `in-another-household` → its sentence plus a link to `/household`.
  - **not now:** Not now → navigate to `/`.
- [ ] **Step 2:** Run `npm --prefix web test`. Expected: FAIL.
- [ ] **Step 3:** Implement and add the route.
- [ ] **Step 4:** Run `npm --prefix web test && npm --prefix web run build`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(p13): join screen`.

### Task 8: Household screen

**Files:**
- Create: `web/src/ui/household/HouseholdScreen.tsx`, `web/src/ui/household/HouseholdScreen.test.tsx`
- Modify: `web/src/App.tsx` (route `household`), `web/src/ui/shell/Layout.tsx` (header link "Household", hidden for anonymous users), `web/package.json` (add `qrcode` and `@types/qrcode` at their current latest versions, checked with `npm view`)

**Interfaces:**
- Consumes: `useHousehold`, `watchProfiles`, `watchInvites`, `createInvite`, `revokeInvite`, `setMemberRole`, `removeMember`, `inviteLink`, `memberErrorCode`, `MEMBER_ERROR_TEXT`, `updateSettings`, `retryHousehold`.
- Produces: `HouseholdScreen({ deps? })`, with every call injectable for tests.
- Behaviour by viewer:
  - **Members list:** each row shows the display name (or "Unnamed member") and role.
  - **The owner** (`household.ownerUid === uid`) sees, for each other member, a role toggle "Make primary" / "Make secondary" and "Remove". After each, it calls `retryHousehold()`.
  - **A primary** sees "Invite a backup contact", which shows the link (Copy button via `navigator.clipboard`) and a QR code (`QRCode.toDataURL` into an `<img alt="Invite QR code">`). Primaries also see a pending invites list with "Expires in N h" and Revoke, and an "Escalate after (seconds)" number input (15–600). It saves on blur, through `updateSettings`; an out-of-range value shows "Enter 15 to 600 seconds." and is not saved.
  - **A secondary** sees their own row with "Leave household". It calls `removeMember(hid, uid)`, then `retryHousehold()`, then navigates to `/`.
  - **A guest** (anonymous) sees "Sign in with Google to add a backup contact."
- [ ] **Step 1: Failing tests.**
  - **owner:** sees Remove and Make primary for `s` and none for themself. Clicking Remove calls `removeMember("o","s")`.
  - **invite:** Invite shows a link ending in `/join/o/<id>` and an img with alt "Invite QR code".
  - **secondary:** sees Leave household, no Invite, no Remove.
  - **delay:** an escalate-after value of 5 shows the range error and makes no `updateSettings` call. 90 calls `updateSettings("o", {escalateAfterSec: 90})`.
  - **guest:** sees the sign-in sentence.
- [ ] **Step 2:** Run `npm --prefix web test`. Expected: FAIL.
- [ ] **Step 3:** Implement, then add the route and the header link.
- [ ] **Step 4:** Run `npm --prefix web test && npm --prefix web run build`. Expected: PASS.
- [ ] **Step 5:** Commit: `feat(p13): household screen with invites, roles and escalation delay`.

### Task 9: Deploy and live check

**Files:** none (the result is recorded later by `/pick done P13`).

- [ ] **Step 1:** Full suite: `npm --prefix functions test && npm --prefix functions run test:emulator && npm --prefix web test && npm --prefix web run test:rules && npm --prefix web run build`. Expected: all PASS.
- [ ] **Step 2:** Copy `web/.env.local` from the root checkout into the worktree's `web/` (P24 gotcha). Confirm the gcloud and firebase logins are live.
- [ ] **Step 3:** `npx -y firebase-tools@latest deploy --project hearthguard-2026 --only functions,firestore,hosting`. Expected: the deploy completes.
  - If Cloud Scheduler or Eventarc is not enabled yet, enable it (console via Chrome if the CLI cannot) and retry after about 4 min.
  - Remote Config is **not** deployed.
- [ ] **Step 4: Live check with the owner** (spec "Deploy and live check" steps 1–4).
  - Invite from the owner's account; the second Google account accepts on the Pixel or in a second Chrome profile and enables push.
  - Raise a critical fire event on the hub, then close the hub tab. Confirm the "Backup alert" arrives about 60 s after `createdAt` (function log `escalation` with timestamps).
  - Repeat with "Seen it" tapped within 60 s: no backup push, and `escalatedAt` stays null.
- [ ] **Step 5:** Note the observed timings for the Log entry.
