# P13: Escalation and second contact (design)

Queue item: `docs/queue/items/P13-escalation-and-second-contact.md`. Project spec: `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.4, §5.6.

**Chain instructions (keep):**
- You are already in this item's isolated worktree (`.worktrees/P13`). Do not create another worktree (skip `superpowers:using-git-worktrees`).
- When you reach `superpowers:finishing-a-development-branch`, run `/pick done P13` first, which closes the item and then finishes the branch.
- Turbo: once the user approves this spec, invoke `super2powers:plan-execute <this spec path>` in place of `superpowers:writing-plans`.

## Intent

Unattended fire needs a backup person when the first one doesn't respond. If no one acknowledges a critical alert within about 60 s, a second person (a "secondary" member) gets a push on their own phone. This runs in the cloud, so it still works when the hub laptop is closed, asleep or has lost power. For this to work, a second Google account has to be able to join the household as a secondary.

## Goals

- A primary invites a backup contact with a one-time link (or a QR code of it). The invitee signs in with Google, taps Accept, and becomes a `secondary` member.
- The secondary's phone opens Alerts for the household they joined, registers for push, sees the feed and can acknowledge alerts.
- A scheduled Cloud Function escalates confirmed events that have an `escalate` action and nobody acknowledged within `settings.escalateAfterSec` (default 60) by pushing to the secondaries. The push lands about 60 s after the event, not 60–120 s.
- Acknowledging ("Seen it" or "False alarm") before the deadline prevents the escalation. So does dismissing the event.
- The household owner can see members, change a member between primary and secondary, and remove a member. A secondary can leave.

## Non-goals

- Uploading the escalation **clip** (`clip.webm`). Snapshots already upload for `escalate` events (P24). Recording a clip is new hub work in `web/src/inference/router`, which P13 does not touch. It is recorded as new work.
- Invites by email address. *(Owner's choice: a link, so the household stores no email.)*
- More than one household per user (parked in the queue README).
- A third escalation tier, SMS or phone calls.
- Deploying `remoteconfig.template.json` (still the owner's call; P13 deploys `functions,firestore,storage,hosting` only).
- Styling beyond plain, readable screens (P15 owns design polish).

## Anti-goals

- Storing an email address or other PII of the invitee anywhere.
- A secondary gaining any write access beyond `ack` and their own profile and device docs.
- An invite link that can be reused, guessed, or still works after it expires.
- Escalating the same event twice, or escalating old events in bulk when the function is first deployed.

## Constraints

- Firebase only (Functions 2nd gen, `us-central1`, Node 22; Firestore; FCM web push). No Cloud Tasks *(item Decided: a scheduled function every minute)*.
- `members` on the household doc stays client-immutable. Every membership change goes through Admin SDK code in a callable function.
- Reuse P10's push code (`functions/src/notify.ts`): `buildMessage`, dead-token pruning, and the claim-lease pattern against double sends.
- Emulator tests use `firebase.test.json` ports and `web/test/emulatorHosts.ts`.
- The UI is in English, plain styles.

## Approaches considered

Invite flow:
- **One-time link (picked by the owner):** the primary creates an invite and gets `/join/<hid>/<inviteId>`. A callable function accepts it. No email is stored, it's easy to demo, and it works from a QR code.
- **By email:** the primary types an address and the invitee is matched on sign-in. This is closer to §5.6's wording, but the household would store an email, and member profiles deliberately hold none.

Escalation timing:
- **Scheduled sweep every minute, which waits inside the run for events that fall due before the next run (picked).** Push latency is about 60 s, not 60–120 s. No new services are needed. Runs only stay alive while an event is about to fall due, which is rare.
- **Plain sweep (no waiting):** simplest, but a push lands anywhere from 60 to 120 s after the event, which misses "about 60 s".
- **Cloud Tasks per event:** exact timing, but it adds a queue, IAM, and an enqueue path in the event trigger, and the item already decided against it.

Finding the household a secondary belongs to:
- **A `users/{uid}` doc written by the accept function (picked):** `{ householdId, role, joinedAt }`. The app reads it on sign-in. It needs one read and no query.
- **A collection query over households where `members.<uid>` exists:** this needs an index per uid field, so it's not workable.

## Design

### Data

- `households/{hid}/invites/{inviteId}`. `inviteId` is a random 128-bit id, generated server side, and it is the secret.
  - Fields: `role: "secondary"`, `createdBy: uid`, `createdAt`, `expiresAt` (24 h), `usedBy: uid | null`, `usedAt: timestamp | null`, `revoked: bool`.
  - Clients: primaries of `hid` may read and list. All writes are Admin-only.
- `users/{uid}`: `{ householdId: string, role: "secondary" | "primary", joinedAt }`. The user may read their own doc. All writes are Admin-only. It exists only for users who joined another person's household. The owner's own household is still `households/{uid}`.
- The household `members` map gets entries `{ <uid>: "secondary" }` from the accept function.
- Events: the function stamps `escalatedAt` (it is already in the schema). Claims for escalation pushes go to `households/{hid}/pushClaims/{eventId}__escalation`. This uses the same Admin-only collection and the same lease logic as P10.

### Callable functions (`functions/src/members.ts`)

All of them require a signed-in, non-anonymous (Google) user. A guest household never invites; the Household screen hides member controls for guests. They return plain error codes, which the UI turns into sentences.

- `createInvite({ hid })`: the caller must be a primary of `hid`. It allows at most 5 open (unused, unexpired, unrevoked) invites per household. It returns `{ inviteId, expiresAt }`. The app builds the link `/join/<hid>/<inviteId>`.
- `previewInvite({ hid, inviteId })`: any signed-in user holding the link. Returns `{ state: "open" | "expired" | "used" | "revoked" | "missing", ownerName }`, where `ownerName` is the owner's profile display name (or "the household owner"). The invitee can read nothing else before accepting, so this is what the Join screen shows. *(Builder check, my call.)*
- `revokeInvite({ hid, inviteId })`: primary only.
- `acceptInvite({ hid, inviteId })`: runs in a transaction. The invite must exist, be unused, unrevoked and unexpired, and the caller must be a Google (non-anonymous) user.
  - The caller must not be the owner and must not already be a member of `hid`. If they are already a member, it returns `already-member` and changes nothing. (Accepting twice is idempotent from the user's view: they land on Alerts.)
  - The caller must not be a member of a *different* joined household (`users/{uid}.householdId` set to another `hid`). If they are, it returns `in-another-household` and the UI says "Leave that household first".
  - If the caller's own household `households/{uid}` has any other member, refuse with `owns-household` ("You already run a household with other members"). *(Builder check, my call: never orphan someone else's alerts.)* Otherwise their own household, if any, is left alone. They become secondary in `hid`, and the app uses the joined household from then on.
  - Writes: `members.<uid> = "secondary"`, invite `usedBy`/`usedAt`, `users/{uid}`.
- `setMemberRole({ hid, uid, role: "primary" | "secondary" })`: only the owner (`ownerUid`) may call it. A promoted primary gets first-tier pushes and may invite and edit settings. The hub still runs only on the owner's account. *(Builder check, my call.)* The owner's own role cannot change. It updates `members` and `users/{uid}.role`.
- `removeMember({ hid, uid })`: the owner can remove any member except themself, and any member can remove themself ("Leave"). It deletes `members.<uid>`, `users/{uid}`, and the member's `members/{uid}` profile and `devices` subcollection, so their phone stops receiving pushes.

App Check is not enforced on these callables. This matches the current Firestore and Storage choice, which is still the owner's to make. The client sends the token anyway.

### Escalation (`functions/src/escalate.ts`, scheduled `every 1 minutes`)

1. Query the collection group `events` with `status == "confirmed"`, `escalatedAt == null`, and `createdAt` between `now - 1 h` and `now + 0`. The 1 h floor means a first deploy never escalates old events. A composite index for this goes in `firestore.indexes.json`.
2. Keep only events whose `actions` include `{type: "escalate"}` and whose `ack` is null. For each one, read its household's `settings.escalateAfterSec` (default 60) and compute `dueAt = createdAt + escalateAfterSec`.
3. Events already due are escalated now. Events due before `runStart + 60 s` are escalated at their due time: the run waits with a timer (function timeout 120 s). Later events are left for a later run.
4. Escalating one event uses the generalised `notifyEvent(kind: "escalation")`. It claims `pushClaims/{eventId}__escalation` in a transaction that *re-reads the event*, then:
   - If the event now has an `ack` or is not `confirmed` → skip and do not stamp.
   - Otherwise the recipients are the secondaries' devices. The message:
     - title `Backup alert: <ruleName> — <room>`
     - body `No one has responded for <N> s. <alertText>`
     - the same `/alerts/<hid>/<eventId>` link and tag
   - Stamp `escalatedAt` on success. With no secondaries or no devices, stamp it anyway, and log `escalation` with `secondaries: 0`.
5. Failures are logged and the event is left unstamped, so the next run retries it. A run never throws on one bad event. Retries stop 10 minutes after `dueAt`: the claim is marked `abandoned`, `escalatedAt` stays null, and an `escalation-abandoned` error is logged, so a backup alert never arrives long after the fact. *(Builder check, my call.)*

`notify.ts` is generalised, not copied. `notifyEvent(db, send, hid, eventId, { kind })` picks the claim id, the stamp field (`notifiedAt` or `escalatedAt`), the recipient filter (`primaryUids` or `secondaryUids`), the eligibility check and the message wording. P10's trigger behaviour does not change.

Timing note: the escalation clock starts at `createdAt`. An event that is confirmed after it is already due escalates on the next run.

### Web app

- **`web/src/household/`:**
  - `resolveHousehold(db, user)` reads `users/{uid}` first. If it names a household where the user is still a member, it returns that household. Otherwise it falls back to `ensureHousehold` (own household, as today).
  - `Household` gains `id` (the hid) and `myRole`. `useHousehold` uses `resolveHousehold`.
  - New thin client wrappers for the five callables (`members.ts`).
- **Alerts:** `AlertsScreen` and `AlertDetail` use `household.id`, not `user.uid`. This covers the feed, push registration (`enablePush(household.id, uid)`), and the "is this my household" check in the detail screen. A secondary acknowledges through the existing `ackEvent` (rules already allow it).
- **`/join/:hid/:inviteId`** (`web/src/ui/household/JoinScreen.tsx`), behind `RequireAuth`, so a signed-out visitor goes through sign-in and comes back (P21's `next`):
  - Anonymous (guest) users see "Sign in with Google to accept" and a sign-in button.
  - Otherwise the screen says "Join <owner display name>'s household as a backup contact? You'll get an alert if nobody responds to a critical alarm." with **Accept** and **Not now**.
  - On success it retries the household (`retryHousehold()`) and goes to `/alerts`, which asks for push permission.
  - Errors read plainly: expired, already used, already a member, in another household.
- **`/household`** (`web/src/ui/household/HouseholdScreen.tsx`), linked from the header:
  - **Members:** display name (from `members/{uid}` profiles; "Unnamed member" if there is no profile) and role.
  - For the owner, each other member has **Make primary / Make secondary** and **Remove**. A secondary viewing it sees their own row with **Leave household**.
  - **Invite a backup contact** (primaries): creates an invite and shows the link with Copy, plus a QR code. Pending invites are listed with their expiry and a Revoke button.
  - **Escalate after:** a number input in seconds (15–600) bound to `settings.escalateAfterSec`, for primaries.
- **Hub for anyone but the owner:** if `household.id` is not the user's uid (a secondary, or a promoted primary) and the user opens `/hub`, they see "You're a member of this household. The hub runs on the owner's account." and a link to Alerts. No hub is started.
- Members save a display name: on sign-in, `saveMemberProfile` is called with the Google display name (or "Member") if no profile exists yet, so the owner sees who joined. This needs the existing rule only.
- QR rendering: the hub's QR library if P11 lands first. Otherwise a small dependency (`qrcode`), already the common pick. *(Builder's call.)*

### Rules

- **Firestore:**
  - Add `invites` (primaries read and list; no client writes) and `users/{uid}` (self read; no client writes).
  - Remove the legacy `{uid: "owner"}` household-create path (new households are created only as `primary`). Reading the legacy `"owner"` role stays, for existing docs.
  - Update the header data model comment.
- **Storage:** no change. Secondaries already read snapshots through `isMember`.
- `firestore.indexes.json`: the collection-group index for the escalation query.

### Tests

- **Functions unit tests (vitest):** the eligibility and due-time maths, `secondaryUids`, the escalation message wording, and invite validation (expired, used, revoked, anonymous, owner, already member, other household, owns a household with members), preview states, and the 10-minute retry cutoff.
- **Functions emulator tests (Firestore emulator, Admin SDK):**
  - accept writes members, users and the invite atomically. A second accept of the same invite fails. Two parallel accepts let exactly one win.
  - escalation stamps once under concurrent runs. An ack placed before the due time prevents the push. A dismissed event is skipped. An event older than 1 h is ignored.
  - `removeMember` deletes devices.
- **Rules emulator tests:** clients cannot write invites, `users`, `members` or `escalatedAt`. A secondary can read events and set `ack` only. The legacy owner-create path is refused.
- **Web unit tests:** `resolveHousehold` (joined, stale join that falls back, own); JoinScreen states; HouseholdScreen role controls by role; Alerts uses `household.id`.

### Deploy and live check

- Deploy `functions,firestore,storage,hosting` to `hearthguard-2026`. The first scheduled function enables Cloud Scheduler (an API enable; it may need the console). Copy `web/.env.local` from the root checkout before the hosting build (P24 gotcha).
- **Live check (this is the item's *Done when*). The owner signs in with the second Google account; the agent cannot.**
  1. On the laptop, the owner's account opens Household and creates an invite.
  2. The second account (on the Pixel 7a, or a second Chrome profile) opens the link, signs in, accepts, opens Alerts and enables push.
  3. A critical fire event is raised on the hub (lighter or a demo clip), then the hub tab is closed. About 60 s later the secondary's device gets the "Backup alert" push. Check the function log timestamps.
  4. Repeat, with the primary tapping "Seen it" within 60 s: no push reaches the secondary, and `escalatedAt` stays null.

## Left to the builder

- Exact file split inside `functions/src` and `web/src/ui/household`. Error-code strings.
- Whether the run's wait uses one timer per event or one sorted loop.
- The QR library (see above).
- The header link's wording and placement.

## New work found (for the queue, after P13)

- Escalation clip: record about 5 s of video around an `escalate` event on the hub and upload `clip.webm` (Storage rules widen at the same time). Owner: router/hub area.
