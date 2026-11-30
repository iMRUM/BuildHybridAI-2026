# P111 — Alerts by email (design)

Queue item: `docs/queue/items/P111-alerts-by-email-impeccable.md`. Short design (small change).

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P111` first.
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute docs/superpowers/specs/2026-11-30-p111-alerts-by-email-design.md` in place of `superpowers:writing-plans`.

## Intent

Alerts reach people only as FCM web push. A member with no paired phone, blocked notifications or only a laptop is never reached, and P52/P61 can only report that. Email gives every signed-in member a second channel. Owner asked 2026-11-30. Devpost closes 2026-11-30 14:00 PT; later commits are not judged.

## Goals / non-goals / anti-goals

- Goal: a confirmed event with a `push` action emails opted-in **primary** members; an escalation emails opted-in **secondary** members. Sent alongside push, never instead.
- Goal: per-member opt-in, **off by default**, each member controls only their own.
- Non-goal: email in the hub/alert "reach" lines (P60/P61 UI). *(My call: the result is logged and stored on the claim doc only; a follow-up can surface it.)*
- Non-goal: snapshots or clips in the email. *(My call: privacy; a snapshot in an inbox is a frame that left the home outside the app's accounting.)*
- Anti-goal: storing any email address in Firestore or the repo. Anti-goal: an email failure delaying, blocking or repeating a push.

## Approaches

- **A. Gmail SMTP from Functions via nodemailer — chosen by the owner.** App password on an owner-chosen Gmail account in Secret Manager. No new vendor, real inboxes without a domain, ~500/day limit.
- B. Firebase Trigger Email extension: same SMTP account underneath; harder to unit-test and to keep exactly-once with the existing claims.
- C. API provider (Resend/SendGrid/Mailgun): without a verified domain mail reaches only the account owner or spam; fails the real-inbox check today.

## Design

**Opt-in.** Optional boolean `emailAlerts` on the member's own profile `households/{hid}/members/{uid}`. `firestore.rules` `isValidProfile` allows it (`hasOnly` gains it, bool when present); only the member writes their profile (existing rule). Profile writes that exist today (`ensureProfile`, `saveMemberProfile`) must not wipe the flag (merge, or carry it). Touches gain `firestore.rules` + `web/src/household`.

**Address.** Read at send time with Admin `getAuth().getUser(uid)`: use `email` only if present and `emailVerified`. Never stored. Anonymous users have none.

**Gates (pure, unit-tested).** A recipient gets an email only when: the existing push gate for that kind passed (`shouldNotify` / `shouldEscalate`, same role lists `primaryUids` / `secondaryUids`); the household is not a guest household (`anonymous != true`); the member's profile has `emailAlerts === true`; Auth gives a verified address.

**Sending, exactly once, independent of push.** A separate claim doc per kind, `pushClaims/{eventId}__email` and `pushClaims/{eventId}__escalation__email` (same lease/`sent` pattern as push, own state). Email runs from the same places push does (`handleEventWritten`, the escalation sweep), in parallel with push via `Promise.allSettled`, so a mail failure never fails or delays the push. Mail send failure → release lease and throw (trigger retries). The sweep lists only events with `escalatedAt == null`, so a failed escalation email is logged and counted but not retried next minute (amended in the plan). Result per recipient logged (`email` log line) and written to the claim doc (`results: {uid: "sent"|"failed"}`), never on the event. If the SMTP secrets are not set, email is skipped with a warning (emulators, tests).

**Message.** From the Gmail account, `Hearthguard <address>`. Subject = the push title (`<rule> — <room>`, or `Backup alert: …`). Plain text + simple HTML body: the push body text, the time, and a button/link to `https://hearthguard-2026.web.app/alerts/{hid}/{eventId}`. One email per recipient (no shared To list).

**Secrets.** `defineSecret("SMTP_USER")`, `defineSecret("SMTP_APP_PASSWORD")` (firebase-tools stores new secret names in upper case) bound to `onEventWritten` and `escalateSweep`. Owner creates the Gmail app password and sets both with `firebase functions:secrets:set`. Recorded in `docs/firebase.md` without values.

**UI (Household screen, through Impeccable).** A "Your alerts" panel for every signed-in, non-anonymous member: a switch "Also email me alerts", a hint naming where (the signed-in address, shown from the client's own `user.email`) and when (primary: confirmed alerts; backup: escalations). Saves on change, with the screen's existing error state. Guests see nothing new. Impeccable critique then polish on this control.

## Verification

- `cd functions && npm test`, `cd web && npm test` pass; new unit tests: not opted in → no email; guest household → no email; no verified address → no email; email failure leaves push result untouched; claim dedupe.
- Rules emulator test for the new field if the existing rules test suite covers profiles.
- Hosted once: deploy functions + rules + hosting from master, opt in, fire a confirmed push event, receive the email in a real inbox.

## Left to the builder

File layout (`functions/src/email.ts` suggested), nodemailer transport details, HTML styling of the email, exact copy (through Impeccable's clarify if needed).
