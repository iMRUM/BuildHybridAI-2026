# P111 Alerts by email Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Opted-in members get an email next to the push for confirmed events (primaries) and escalations (secondaries).

**Architecture:** A new `functions/src/email.ts` mirrors `notify.ts`'s claim pattern with its own claim docs, so email and push never block each other. Recipients are resolved at send time: role list, then the member profile's `emailAlerts` flag, then a verified Auth address (never stored). A Household-screen switch writes the flag.

**Tech Stack:** Firebase Functions v2 (Node 22, TS, vitest), nodemailer (Gmail SMTP), React + Firestore web SDK, Firestore rules.

**Spec:** `docs/superpowers/specs/2026-11-30-p111-alerts-by-email-design.md`

## Global Constraints

- Email alongside push, never instead; an email failure never fails, delays or repeats a push.
- Opt-in per member, off by default; a member writes only their own flag.
- No email address stored in Firestore or the repo; secrets `smtp-user`, `smtp-app-password` via `defineSecret`, values never committed. Run `bash tools/check-secrets.sh --staged` before each commit.
- Guest households (`anonymous == true`) get no email.
- Link origin `https://hearthguard-2026.web.app`, path `/alerts/{hid}/{eventId}`.
- UI in English; the opt-in control goes through Impeccable (critique, then polish).
- Firestore rules are edited through the `firebase:firestore-rules-author` subagent.
- Hosted deploy only from master (memory: deploy-hosting-from-master-only).
- Not in a dispatched session. Ask with `AskUserQuestion`. Run `/pick done P111` before finishing. No new worktree.

## Review Focus

1. A later write to an old confirmed event (ack, notifiedAt stamp) must not send a first email: email is attempted only where push is attempted (`shouldNotify` / `escalateNow` / sweep candidate). Test in Task 2.
2. Push stamps `notifiedAt`/`escalatedAt` before email's transaction reads the event: email eligibility must ignore those stamps. Test in Task 1.
3. A deleted Auth user or an unverified address → that member is skipped, others still mailed. Test in Task 1.
4. SMTP secrets unset (emulators, first deploy) → email returns `disabled`, push unaffected, no throw. Test in Task 1/2.
5. Toggling the switch must not wipe `displayName`, and must pass the rules' `updatedAt == request.time`. Test in Task 3 (rules) and Task 4 (web call shape).

---

### Task 1: `email.ts` core (gates, message, exactly-once send)

**Files:**
- Create: `functions/src/email.ts`, `functions/src/email.test.ts`
- Modify: `functions/package.json` (add `nodemailer`, `@types/nodemailer` dev)

**Interfaces:**
- Consumes: from `notify.ts`: `EventLike`, `EscalationLike`, `NotifyKind`, `primaryUids`, `secondaryUids`, `buildMessage`, `buildEscalationMessage`, `releaseLease`.
- Produces:
  - `type MailMessage = { to: string; subject: string; text: string; html: string }`
  - `type MailFn = (m: MailMessage) => Promise<void>`
  - `type GetUserFn = (uid: string) => Promise<{ email?: string; emailVerified: boolean } | null>`
  - `emailEligible(kind: NotifyKind, ev: EscalationLike | undefined): boolean`
  - `buildEmail(kind: NotifyKind, ev: EventLike, hid: string, eventId: string, to: string, afterSec: number): MailMessage`
  - `emailRecipients(db: Firestore, getUser: GetUserFn, hid: string, kind: NotifyKind): Promise<{ uid: string; email: string }[]>`
  - `type EmailResult = "disabled" | "skipped" | "already-sent" | "claimed-elsewhere" | "sent" | "no-recipients"`
  - `emailEvent(db: Firestore, mail: MailFn | null, getUser: GetUserFn, hid: string, eventId: string, now?: number, opts?: { kind?: NotifyKind; afterSec?: number }): Promise<EmailResult>`

- [ ] **Step 1: Write failing unit tests** (`email.test.ts`, pure functions; Firestore paths use a small fake like other unit tests or are left to the emulator test):
  - `emailEligible("primary", …)`: true for confirmed + push action **even with `notifiedAt` set**; false for pending, no push action, undefined.
  - `emailEligible("escalation", …)`: true for confirmed + escalate action, `ack` null, **even with `escalatedAt` set**; false when `ack` set, when `checkin.outcome === "ok"`, without escalate action.
  - `buildEmail("primary", base, "h1", "e1", "a@x", 60)`: `subject === "Unattended fire — Kitchen"`, `text` contains `"Smoke near the stove"` and `"https://hearthguard-2026.web.app/alerts/h1/e1"`, `html` contains the same link, `to === "a@x"`.
  - `buildEmail("escalation", …, 60)`: `subject === "Backup alert: Unattended fire — Kitchen"`, text contains `"No one has responded for 60 s."`.
  - HTML escapes rule/room/alert text (`<b>` in alertText appears as `&lt;b&gt;`).
- [ ] **Step 2:** `cd functions && npx vitest run src/email.test.ts` → FAIL (module missing).
- [ ] **Step 3: Implement** `emailEligible` and `buildEmail` (subject/body taken from `buildMessage`/`buildEscalationMessage`'s notification title/body so push and email always say the same thing; text = body + blank line + `Open the alert: <link>`; html = escaped body + `<a href>` "Open the alert").
- [ ] **Step 4:** tests PASS.
- [ ] **Step 5: Emulator tests** in `functions/test/email.emulator.test.ts` (copy setup from `notify.emulator.test.ts`):
  - `emailRecipients`: household `members {p1: primary, p2: primary, s1: secondary}`, profiles `p1 {emailAlerts: true}`, `p2 {}` → primary returns only p1 with getUser's address; p1 unverified → `[]`; getUser returns null → `[]`; household `anonymous: true` → `[]` even when opted in; kind escalation → only opted-in secondaries.
  - `emailEvent`: `mail === null` → `"disabled"` and no claim doc written; opted-in primary → `"sent"`, mail called once per recipient, claim `pushClaims/e1__email` has `state: "sent"` and `results: {p1: "sent"}`; second call → `"already-sent"`, mail not called again; event already has `notifiedAt` → still `"sent"` (Review Focus 2); nobody opted in → `"no-recipients"` and claim `sent`; mail throws for every recipient → rejects, claim lease released (doc absent); one of two recipients fails → `"sent"` with results `{a: "sent", b: "failed"}`; escalation kind uses claim id `e1__escalation__email`.
- [ ] **Step 6: Implement** `emailRecipients` (read household → if `anonymous === true` return `[]`; uids from `primaryUids`/`secondaryUids`; read each `members/{uid}` profile, keep `emailAlerts === true`; `getUser` → keep `emailVerified && email`) and `emailEvent` (claim transaction exactly like `notifyEvent`: `abandoned`/`sent` → `already-sent`, live lease → `claimed-elsewhere`, `!emailEligible` → `skipped`; **no** check of the event's push stamps; `mail === null` returns `"disabled"` before the transaction; send one message per recipient with `Promise.allSettled`; none succeeded and ≥1 recipient → `releaseLease` + throw; else set claim `{state: "sent", results}`; log `email` with `{hid, eventId, kind, recipients, sent, failed}`, never addresses).
- [ ] **Step 7:** `cd functions && npm run build && npm test` PASS; `npm run test:emulator` PASS (or report if the emulator cannot run).
- [ ] **Step 8: Commit** `feat(P111): email alerts core (gates, message, exactly-once send)`.

### Task 2: Wire email next to push (trigger, sweep, secrets)

**Files:**
- Modify: `functions/src/onEvent.ts`, `functions/src/escalate.ts`, `functions/src/index.ts`, their unit/emulator tests, `docs/firebase.md`

**Interfaces:**
- Consumes: Task 1's `emailEvent`, `MailFn`, `GetUserFn`.
- Produces: `handleEventWritten(db, send, hid, eventId, after, email?: { mail: MailFn | null; getUser: GetUserFn })`; `runSweep(db, send, opts & { email?: { mail: MailFn | null; getUser: GetUserFn } })`. `email` omitted ⇒ no email (keeps every existing caller and test valid).

- [ ] **Step 1: Failing tests:**
  - `handleEventWritten`: with `after` where `shouldNotify` is true → `emailEvent` kind primary attempted (observe via emulator claim doc `e1__email` or a fake `mail`); with `after` having `notifiedAt` set (a later write) → no email attempt (Review Focus 1); `escalateNow` true → escalation email attempted; email rejects while push succeeds → handler rejects (trigger retries) **but push claim is `sent`** (retry is a push no-op); push rejects while email succeeds → email claim `sent`.
  - `runSweep`: a due candidate with opted-in secondary → mail called once; email failure counted in a new `emailFailed` count and never turns `sent` into `failed`.
- [ ] **Step 2:** run, FAIL.
- [ ] **Step 3: Implement.** `onEvent.ts`: add the email promises to the existing `Promise.allSettled` under the same conditions as their push twins (`shouldNotify(after)` → primary; `escalateNow(after)` → escalation, afterSec 0). `escalate.ts`: in `attempt`, run push and `emailEvent(kind: "escalation", afterSec)` with `Promise.allSettled`; push outcome counts as today; email rejection → `counts.emailFailed++` + `logger.error("escalation-email-failed", …)`. `SweepCounts` gains `emailFailed: number`. Known limit (write it as a comment): the sweep lists only events with `escalatedAt == null`, so a failed escalation email is not retried next minute.
- [ ] **Step 4: `index.ts`:** `const smtpUser = defineSecret("smtp-user"); const smtpPass = defineSecret("smtp-app-password");` add `secrets: [smtpUser, smtpPass]` to `onEventWritten` and `escalateSweep`. `mailer(): MailFn | null` returns null when either value is empty, else a cached `nodemailer.createTransport({ service: "gmail", auth: { user, pass } })` whose send uses `from: \`Hearthguard <${user}>\``. `getUser` wraps `getAuth().getUser(uid)` returning `{email, emailVerified}`, `null` on `auth/user-not-found`.
- [ ] **Step 5:** `cd functions && npm run build && npm test && npm run test:emulator` PASS.
- [ ] **Step 6: Docs:** `docs/firebase.md` services table row "Email alerts (P111)": secrets `smtp-user` (the Gmail address) and `smtp-app-password` (a Google app password, 2-Step Verification required), set with `npx -y firebase-tools@latest functions:secrets:set smtp-user --project hearthguard-2026` (same for the password); no values in the repo.
- [ ] **Step 7: Commit** `feat(P111): send email alongside push and escalation`.

### Task 3: Rules allow the opt-in flag

**Files:**
- Modify: `firestore.rules` (header comment lines 19-21 and `isValidProfile` ~436), `web/test/firestore.rules.test.ts` (~192-215)

Delegate the rules edit to the `firebase:firestore-rules-author` subagent with exactly this change: `isValidProfile` keeps `hasAll(["displayName","updatedAt"])`, `hasOnly` adds `"emailAlerts"`, and `emailAlerts`, when present, `is bool`. Comment: profile may carry `emailAlerts: bool` (P111 opt-in; not PII).

- [ ] **Step 1: Failing rules tests:** sam sets own profile with `emailAlerts: true` → succeeds; with `emailAlerts: "yes"` → fails; `updateDoc` own profile `{emailAlerts: false, updatedAt: serverTimestamp()}` → succeeds and `displayName` remains; sam writes alice's profile `emailAlerts` → fails; `email` field still fails (existing test).
- [ ] **Step 2:** `cd web && npm run test:rules` → new tests FAIL.
- [ ] **Step 3:** rules-author edits `firestore.rules`.
- [ ] **Step 4:** `npm run test:rules` PASS.
- [ ] **Step 5: Commit** `feat(P111): rules allow the email opt-in on a member profile`.

### Task 4: "Your alerts" switch on the Household screen (Impeccable)

**Files:**
- Modify: `web/src/household/household.ts`, `web/src/household/members.ts`, `web/src/ui/household/HouseholdScreen.tsx`, `web/src/ui/household/household.css`, tests `web/src/household/household.test.ts`, `web/src/ui/household/HouseholdScreen.test.tsx`

**Interfaces:**
- Produces: `setEmailAlerts(db: Firestore, hid: string, uid: string, on: boolean): Promise<void>` (updateDoc `{ emailAlerts: on, updatedAt: serverTimestamp() }`); `ProfileDoc` gains `emailAlerts: boolean` (`=== true`); `HouseholdDeps.setEmailAlerts?: (hid: string, uid: string, on: boolean) => Promise<void>`.

- [ ] **Step 1: Failing tests:**
  - `household.test.ts`: `setEmailAlerts(db, "h1", "u2", true)` calls `updateDoc` with `{path: "households/h1/members/u2"}` and `{emailAlerts: true, updatedAt: SENTINEL}`.
  - `HouseholdScreen.test.tsx`: signed-in member sees a switch named "Email me alerts" (role `switch`), unchecked when the own profile lacks the flag, checked when `emailAlerts: true`; the hint shows the user's address and, for a primary, "confirmed alerts", for a secondary, "backup alerts"; toggling calls `deps.setEmailAlerts(hid, uid, true)`; a rejected save shows the screen's error text and the switch returns to its stored value; anonymous user sees no switch.
- [ ] **Step 2:** `cd web && npx vitest run src/household src/ui/household` FAIL.
- [ ] **Step 3: Implement** the helper, `watchProfiles` mapping, and a `panel` section `aria-labelledby="hh-alerts"`, heading "Your alerts", placed right after Members, visible to any signed-in non-anonymous member. Saving uses the existing `run()` helper.
- [ ] **Step 4:** tests PASS; `npm test` and `npx tsc -b` (or the project's typecheck) PASS.
- [ ] **Step 5: Impeccable:** run `/impeccable critique` on the Household screen's "Your alerts" panel (browser at the dev server or the test render), apply material fixes, then `/impeccable polish`. Keep tests green; update copy assertions if copy changes.
- [ ] **Step 6: Commit** `feat(P111): email opt-in switch on the Household screen (Impeccable)`.

### Task 5: Hosted check with a real inbox

- [ ] **Step 1:** Owner creates a Gmail app password and runs the two `functions:secrets:set` commands with `!` (Claude never sees the values).
- [ ] **Step 2:** Deploy **functions and rules only** from this branch (it is up to date with master; hosting waits for master): `npx -y firebase-tools@latest deploy --only functions,firestore:rules --project hearthguard-2026`. Ask approval first.
- [ ] **Step 3:** Set the owner's `emailAlerts: true` on their profile with the Firestore MCP (the UI is not hosted yet), fire a confirmed push event; confirm the email arrives with the right subject and a working link; `functions_get_logs` shows an `email` line with `sent: 1`.
- [ ] **Step 3b:** After `/pick done P111` merges to master: deploy hosting from master and check the live bundle shows the switch.
- [ ] **Step 4:** Record the result in the item Log.
