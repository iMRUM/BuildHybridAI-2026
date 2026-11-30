# P118 Send a test email Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A "Send a test email" button on People → "Your alerts" that emails the signed-in member through a rate-limited callable.

**Architecture:** A new callable `sendTestEmail` (functions) with its core in `functions/src/testEmail.ts`, reusing P111's `mailer()` and `getUser`. A rolling per-member limit lives in the Admin-only doc `households/{hid}/emailTests/{uid}`. The web calls it from `web/src/household/testEmail.ts` and shows the result under the email switch.

**Tech Stack:** Firebase Functions v2 (TypeScript, vitest, Firestore emulator), React + Vite (vitest + Testing Library), nodemailer (existing).

**Spec:** `docs/superpowers/specs/2026-11-30-p118-send-a-test-email-design.md`

You are already in this item's isolated worktree (`.worktrees/P118`). Do not create another worktree. Ask choices and approvals with `AskUserQuestion`. When reaching `superpowers:finishing-a-development-branch`, run `/pick done P118` first.

## Global Constraints

- Sends only to the caller's own Auth `email`, and only when `emailVerified === true`. Never stored, never logged (log uid, hid, result, SMTP `code`/`responseCode` only).
- The opt-in switch (`members/{uid}.emailAlerts`) is not a gate; it only changes the email wording.
- Limit: 1 per 60 s and 5 per rolling 24 h per member (`households/{hid}/emailTests/{uid}`, `{ sent: Timestamp[], lastAttempt: Timestamp }`). A failed send removes its entry from `sent` (no daily slot used) but keeps `lastAttempt`, so the 60 s cooldown still applies.
- Callable: `region: "us-central1"`, `enforceAppCheck: true`, `secrets: [smtpUser, smtpPass]`.
- Error reasons (HttpsError message = reason; `details` carries `retryAfterSec` for too-soon): `unauthenticated`, `guest`, `not-member`, `bad-request`, `no-verified-email`, `email-off`, `too-soon`, `daily-limit`, `send-failed`.
- Subject exactly `Hearthguard test email`. Link `https://hearthguard-2026.web.app/household`.
- UI copy in English; guests (anonymous) see nothing new; no PII in the repo (`bash tools/check-secrets.sh --staged` before committing).

## Review Focus

- Two taps in quick succession (or two tabs): the transaction must give only one a slot; the other gets `too-soon`. → emulator test in Task 1.
- A user whose Google address is unverified (rare, but possible with custom tokens from P54): the server says `no-verified-email`, the UI says so plainly instead of "Sent". → unit + web test.
- SMTP down / bad app password: the user sees "Couldn't send" and can retry after a minute without losing a daily slot. → emulator test (refund) + web test.
- Offline tap: `httpsCallable` rejects with `unavailable`/network code; UI shows the network message, button re-enabled. → web test.
- The member is removed from the household while the screen is open: `not-member`, no email. → emulator test.

---

### Task 1: Server core, callable and rules

**Files:**
- Create: `functions/src/testEmail.ts`, `functions/src/testEmail.test.ts`, `functions/test/testEmail.emulator.test.ts`
- Modify: `functions/src/index.ts` (export `sendTestEmail`), `firestore.rules` (header comment + comment near `pushClaims`: `emailTests` is Admin-only, default deny), `web/test/firestore.rules.test.ts` (test beside "denies all client access to pushClaims"), `docs/firebase.md` (Email alerts row: mention `sendTestEmail` and `emailTests`)

**Interfaces:**
- Produces (functions):
  - `export const TEST_COOLDOWN_MS = 60_000; export const TEST_DAILY_MAX = 5; export const TEST_WINDOW_MS = 86_400_000;`
  - `export type TestEmailReason = "unauthenticated" | "guest" | "not-member" | "bad-request" | "no-verified-email" | "email-off" | "too-soon" | "daily-limit" | "send-failed";`
  - `export class TestEmailError extends Error { constructor(readonly reason: TestEmailReason, readonly retryAfterSec?: number) }`
  - `export function takeSlot(sent: number[], lastAttempt: number | null, now: number): { ok: true; sent: number[] } | { ok: false; reason: "too-soon"; retryAfterSec: number } | { ok: false; reason: "daily-limit" }` — pure; drops entries `<= now - TEST_WINDOW_MS`, refuses when `lastAttempt` within cooldown (retryAfterSec = ceil remaining), refuses when kept count `>= TEST_DAILY_MAX`, else returns kept + `now`.
  - `export function buildTestEmail(to: string, opts: { alertsOn: boolean; role: "primary" | "secondary" }): MailMessage`
  - `export async function sendTestEmail(db: Firestore, mail: MailFn | null, getUser: GetUserFn, caller: Caller | null, data: unknown, now = Date.now()): Promise<{ ok: true }>`
  - `export function toTestEmailHttpsError(e: unknown): unknown` — maps reason to status: unauthenticated→`unauthenticated`; guest, not-member→`permission-denied`; bad-request→`invalid-argument`; no-verified-email→`failed-precondition`; email-off→`unavailable`; too-soon, daily-limit→`resource-exhausted` (details `{ retryAfterSec }` for too-soon); send-failed→`internal`. Message = reason.
- Consumes: `MailFn`, `GetUserFn`, `MailMessage` from `./email.js`; `Caller` from `./members.js`; `mailer()`, `getUser`, `callerOf`, `smtpUser`, `smtpPass` in `index.ts`.

- [ ] **Step 1: Write failing unit tests** in `functions/src/testEmail.test.ts`:
  - `takeSlot([], null, T)` → `{ ok: true, sent: [T] }`.
  - `takeSlot([T-30_000], T-30_000, T)` → `{ ok: false, reason: "too-soon", retryAfterSec: 30 }`.
  - five entries within 24 h, lastAttempt 2 h ago → `daily-limit`.
  - five entries of which one is exactly `T - 86_400_000` → ok, returned `sent` has 5 entries (old one dropped, `T` appended).
  - `lastAttempt` set but `sent` empty (refunded failure) 10 s ago → `too-soon` with 50.
  - `buildTestEmail("a@x.test", { alertsOn: true, role: "primary" })`: `subject === "Hearthguard test email"`; `text` contains "If you can read this, alert emails reach you.", "when the hub confirms an alert", "mark it Not spam", "https://hearthguard-2026.web.app/household".
  - `alertsOn: false` → text contains `Turn on "Email me alerts" in People`; `role: "secondary"` + on → "when nobody answers a critical alert in time".
  - html escapes (`html` contains `&quot;Email me alerts&quot;`, not a raw `"` inside text nodes).
  - `toTestEmailHttpsError(new TestEmailError("too-soon", 42))` → `HttpsError` code `resource-exhausted`, message `too-soon`, `details.retryAfterSec === 42`; a non-TestEmailError passes through unchanged.
- [ ] **Step 2: Run** `cd functions && npx vitest run src/testEmail.test.ts` → FAIL (module missing).
- [ ] **Step 3: Implement `functions/src/testEmail.ts`.** `sendTestEmail` order: caller null → `unauthenticated`; `caller.anonymous` → `guest`; `data.hid` not a non-empty string ≤ 128 → `bad-request`; household missing or caller not in `members` → `not-member`; `anonymous === true` → `guest`; `getUser(uid)` lacks verified email → `no-verified-email`; `mail === null` → `email-off`. Then a transaction on `emailTests/{uid}` (`{ sent: Timestamp[], lastAttempt: Timestamp }`): `takeSlot`, throw its refusal, else write `{ sent, lastAttempt: now }`. Read `members/{uid}.emailAlerts === true` and the role from `members` map, `mail(buildTestEmail(...))`. On send failure: transaction removing the `now` entry from `sent` (keep `lastAttempt`), log `email-test-failed` with `{ hid, uid, code, responseCode }`, throw `send-failed`. On success log `email-test` `{ hid, uid, result: "sent" }`. Email body copy (text; html is the same paragraphs, escaped, P111 footer style):
  ```
  This is a test from Hearthguard. If you can read this, alert emails reach you.

  Email alerts are on: you'll get one when the hub confirms an alert.     (secondary: when nobody answers a critical alert in time)
  | Email alerts are off. Turn on "Email me alerts" in People to get them.

  If this landed in spam, mark it Not spam so real alerts reach your inbox.

  Open People: https://hearthguard-2026.web.app/household
  ```
- [ ] **Step 4: Run** unit tests → PASS.
- [ ] **Step 5: Emulator tests** `functions/test/testEmail.emulator.test.ts` (same `clear()`/`getUser`/`fakeMail` pattern as `email.emulator.test.ts`): sends one mail to the caller's address (opted out still sends, with "off" wording); second call at `now+10_000` → `too-soon`; six calls spaced 61 s → sixth `daily-limit`; two concurrent calls at the same `now` → exactly one resolves, one rejects `too-soon`; guest household → `guest`, no mail; non-member → `not-member`; unverified → `no-verified-email`; `mail` null → `email-off`; failing mail → `send-failed`, then the doc's `sent` is empty and a call at `now+61_000` succeeds. Assert logger calls never contain `@`.
- [ ] **Step 6: Wire** `export const sendTestEmail = onCall({ region: "us-central1", enforceAppCheck: true, secrets: [smtpUser, smtpPass] }, ...)` in `index.ts`, using `toTestEmailHttpsError`. Add the rules comments, the rules test ("denies all client access to emailTests": getDoc and setDoc fail for alice on `households/alice/emailTests/alice`), and the `docs/firebase.md` note.
- [ ] **Step 7: Run** `cd functions && npm run build && npm test && npm run test:emulator`, and `cd web && npm run test:rules` → all pass.
- [ ] **Step 8: Commit** `feat(P118): sendTestEmail callable with per-member rate limit`.

### Task 2: Web call and the button

**Files:**
- Create: `web/src/household/testEmail.ts`, `web/src/household/testEmail.test.ts`
- Modify: `web/src/ui/household/HouseholdScreen.tsx`, `web/src/ui/household/HouseholdScreen.test.tsx`, `web/src/ui/household/household.css`

**Interfaces:**
- Consumes: the reasons and `details.retryAfterSec` from Task 1.
- Produces:
  - `export async function sendTestEmail(hid: string): Promise<void>` (httpsCallable `"sendTestEmail"`, timeout 30_000).
  - `export type TestEmailOutcome = "sent" | "too-soon" | "daily-limit" | "no-verified-email" | "email-off" | "offline" | "failed";`
  - `export function testEmailOutcome(e: unknown): Exclude<TestEmailOutcome, "sent">` — FirebaseError message/`details` → reason; codes `functions/unavailable` with message not `email-off`, or `functions/deadline-exceeded`, or `navigator.onLine === false` → `offline`; anything else → `failed`.
  - `HouseholdDeps.sendTestEmail?: (hid: string) => Promise<void>`.

- [ ] **Step 1: Failing tests.** `testEmail.test.ts`: maps `{ code: "functions/resource-exhausted", message: "too-soon" }` → `too-soon`; `daily-limit`; `functions/failed-precondition` `no-verified-email`; `functions/unavailable` `email-off` → `email-off`; `functions/unavailable` other → `offline`; `functions/internal` → `failed`. `HouseholdScreen.test.tsx`: the button "Send a test email" is shown when the user has an email (switch on or off) and absent when `user.email` is null or the household is anonymous; click → button disabled with text "Sending…", then status `Sent to <address>. Check your inbox and spam folder.`; rejection too-soon → "Wait a minute before sending another."; daily-limit → "You've sent 5 test emails today. Try again tomorrow."; no-verified-email → "Your Google account's email isn't verified, so Hearthguard can't email it."; email-off → "Email isn't set up on this Hearthguard yet."; offline → "Couldn't send. Check your connection and try again."; failed → "Couldn't send the test email. Try again in a minute."; errors are `role="alert"`, sent is `role="status"`; button re-enabled after each outcome.
- [ ] **Step 2: Run** `cd web && npx vitest run src/household/testEmail.test.ts src/ui/household/HouseholdScreen.test.tsx` → FAIL.
- [ ] **Step 3: Implement** `testEmail.ts` and the panel: a secondary `button` (existing `.compact`/secondary style) under `#hh-alerts-hint`, its own state (`idle | sending | outcome`), independent of the switch's save state; clicking again clears the previous message.
- [ ] **Step 4: Run** the tests → PASS; then `cd web && npm test` (full) and `npx tsc -b` → pass.
- [ ] **Step 5: Commit** `feat(P118): send a test email button on Your alerts`.

### Task 3: Impeccable critique and polish

- [ ] **Step 1:** Run the Impeccable critique on the "Your alerts" panel (button + all states) in the running app (emulators, `npm run dev`), Playwright screenshots at phone and laptop widths.
- [ ] **Step 2:** Show the owner the score and issues; ask which to fix (AskUserQuestion, multiSelect).
- [ ] **Step 3:** Polish the chosen ones (copy changes update Task 2 tests), rerun `cd web && npm test` → pass.
- [ ] **Step 4: Commit** `style(P118): Impeccable polish of the test email button`.

### Task 4: Hosted check

- [ ] **Step 1:** Ask the owner to approve the deploy (functions + rules from the branch). Then `npx -y firebase-tools@latest deploy --only functions:sendTestEmail,firestore:rules --project hearthguard-2026`.
- [ ] **Step 2:** Because Hosting deploys only from master, verify through a local build against the hosted project (`cd web && npm run build && npx vite preview`) or after merge; owner taps the button signed in with a real account and confirms the email (inbox or spam) and the second tap's "Wait a minute" message. Check `functions_get_logs` for `email-test` with no address.
- [ ] **Step 3:** Record results for the item Log.
