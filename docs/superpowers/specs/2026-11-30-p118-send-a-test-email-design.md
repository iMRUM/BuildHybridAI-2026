# P118 — Send a test email (design)

Queue item: `docs/queue/items/P118-send-a-test-email-impeccable.md`. Short design (small change).

- You are already in this item's isolated worktree. Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Ask choices and approvals with `AskUserQuestion` (pick's **Asking the user**).
- When reaching `superpowers:finishing-a-development-branch`, run `/pick done P118` first.
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute docs/superpowers/specs/2026-11-30-p118-send-a-test-email-design.md` in place of `superpowers:writing-plans`.

## Intent

P111 emails opted-in members alongside push, but a member only learns whether email reaches them (inbox or spam) during a real emergency. A "Send a test email" action on People → "Your alerts" lets them check ahead of time. Devpost closes 2026-11-30 14:00 PT; later commits are not judged.

## Goals / non-goals / anti-goals

- Goal: one tap sends one test email to the signed-in member's own verified address, with the result shown inline.
- Goal: works whether "Email me alerts" is on or off (owner, 2026-11-30), so a member can test before opting in. The email says which state they are in.
- Goal: server-enforced rate limit: at most 1 per minute and 5 per rolling 24 h per member (owner, 2026-11-30).
- Non-goal: sending to anyone but the caller; choosing an address; a test push.
- Anti-goal: storing or logging the address (as P111). Anti-goal: the button being usable by guests.

## Approaches

- **A. A callable `sendTestEmail` — chosen (one sensible way).** It checks the caller, enforces the limit in a transaction, sends, and returns the result at once.
- B. The client writes a request doc and a trigger sends: no immediate answer for the button, and the limit is harder to report. Rejected.
- C. Send from the client: would expose the SMTP secret. Rejected.

## Design

**Callable.** `sendTestEmail` in `functions/src/index.ts`, `onCall({ region: "us-central1", enforceAppCheck: true, secrets: [smtpUser, smtpPass] })`, reusing P111's `mailer()` and `getUser`. Core logic in `functions/src/email.ts` (or a sibling `testEmail.ts`) as a pure-ish function taking `(db, mail, getUser, caller, data, now)` for unit and emulator tests. Input `{ hid: string }`.

**Gates, in order** (each an `HttpsError` with a stable `details.reason` the web maps to copy):
1. Not signed in, or an anonymous Auth user → `unauthenticated` / `permission-denied` (`reason: "guest"`).
2. Caller not in `households/{hid}.members` → `permission-denied` (`"not-member"`).
3. Household `anonymous == true` → `failed-precondition` (`"guest"`).
4. Auth user has no `email` or `emailVerified != true` → `failed-precondition` (`"no-verified-email"`).
5. SMTP secrets unset (`mailer()` null) → `unavailable` (`"email-off"`).
6. Rate limit (below) → `resource-exhausted` (`"too-soon"` with `retryAfterSec`, or `"daily-limit"`).

The opt-in switch is *not* a gate; its state is read only to word the email.

**Rate limit.** Server-only doc `households/{hid}/emailTests/{uid}` `{ sent: Timestamp[] }`. In a transaction: drop entries older than 24 h; refuse if the newest is under 60 s old or 5 remain; otherwise append `now` and write. The slot is taken before sending. *(My call:)* if the send then fails, the slot is removed again so a mail outage does not use up the day, but the 60 s cooldown still applies to the retry. `firestore.rules`: `emailTests` has no client read or write; a rules test covers it.

**Message.** One email to the caller. Subject `Hearthguard test email`. Plain text plus simple HTML (P111's `escapeHtml`, same footer style):
- "This is a test from Hearthguard. If you can read this, alert emails reach you."
- Opt-in state: "Email alerts are on: you'll get one when <primary: the hub confirms an alert / backup: nobody answers a critical alert in time>." or "Email alerts are off. Turn on "Email me alerts" in People to get them."
- "If this landed in spam, mark it Not spam so real alerts reach your inbox."
- Link "Open People" → `https://hearthguard-2026.web.app/household`.

Final copy goes through Impeccable (clarify) with the button.

**Logging.** `logger.info("email-test", { hid, uid, result })`; a failure logs only the SMTP `code` / `responseCode` (as P111). Never the address.

**Web.** `web/src/household/` gains `sendTestEmail(hid)` (httpsCallable, App Check like `signInCode.ts`) and an error-reason mapper. In the "Your alerts" panel, under the switch hint, a secondary button "Send a test email", shown when the user has an address. States: idle; sending (button disabled, "Sending…"); sent ("Sent to <address>. Check your inbox and spam folder." `role="status"`); too-soon ("Wait a minute before sending another."); daily limit ("You've sent 5 test emails today. Try again tomorrow."); unverified / email-off / network errors with plain text (`role="alert"`). Injected through `HouseholdDeps` like `setEmailAlerts`. Guests see nothing new. Impeccable critique, then polish on the button and its states.

## Verification

- `cd functions && npm test`: unit tests for each gate, the message (on/off wording, escaping, no address in logs), and the rate-limit arithmetic (60 s, 5/24 h, rolling expiry, refund on send failure).
- `cd functions && npm run test:emulator`: the transaction against the emulator (cooldown, daily cap, concurrent calls take distinct slots).
- `npm run test:rules`: `emailTests` denied to clients.
- `cd web && npm test`: button states and error mapping.
- Hosted once: deploy `functions:sendTestEmail` and `firestore:rules` from the branch; Hosting from master after the merge (memory: deploy hosting from master only); the owner taps the button and confirms the email in a real inbox.

## Left to the builder

File layout, exact error-to-copy mapping, HTML styling, test names.
