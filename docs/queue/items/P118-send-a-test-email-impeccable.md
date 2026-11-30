# P118 — Send a test email (Impeccable)

Status lives in the index (`../README.md`), not here.

## Why

P111 emails opted-in members alongside push, but nobody finds out whether email reaches them until a real emergency. In P111's Impeccable critique (2026-11-30), the owner chose to queue a "Send a test email" action on the Household "Your alerts" panel so a member can check delivery (inbox, spam folder) ahead of time.

## Sources

- `docs/queue/items/P111-alerts-by-email-impeccable.md` (Log, 2026-11-30)
- `docs/superpowers/specs/2026-11-30-p111-alerts-by-email-design.md`
- `functions/src/email.ts` (gates, `buildEmail`, `emailRecipients`), `functions/src/index.ts` (`mailer`, `getUser`, secrets `SMTP_USER` / `SMTP_APP_PASSWORD`)
- `web/src/ui/household/HouseholdScreen.tsx` ("Your alerts" panel)
- `docs/firebase.md` row "Email alerts (P111)"

## Decided

- It sends only to the signed-in member, never to anyone else, using P111's gates: opted in, verified Auth address, not a guest household.
- The address is never stored or logged, as in P111.
- The button and its states go through Impeccable.

## Open question

How is it rate-limited (per member per hour?), and does it work while the switch is off (test before opting in) or only when on?

## Done when

- A "Send a test email" action on "Your alerts" sends one email to the signed-in member through a callable, with the rate limit enforced on the server.
- Unit and emulator tests cover the gates and the rate limit.
- The action has had an Impeccable critique and polish pass.
- `cd functions && npm test` and `cd web && npm test` pass.
- Verified once on the hosted project with a real inbox.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-30: added from P111's closeout (owner approved).
- 2026-11-30: done (turbo; session 9ebe3b02; merged to master `4f0ccd2` before the hosted check, by the owner's choice, so this entry and the index row land on master).
  - **Spec:** `docs/superpowers/specs/2026-11-30-p118-send-a-test-email-design.md`.
  - **Plan:** `docs/superpowers/plans/2026-11-30-p118-send-a-test-email.md`.
  - **Answers to the open question** (owner, 2026-11-30): works whether the email switch is on or off (the email says which); 1 per minute and 5 per rolling 24 h per member.
  - **What changed:**
    - `functions/src/testEmail.ts`: callable `sendTestEmail` (App Check enforced, SMTP secrets bound). Gates: signed in, not anonymous, member of the household, not a guest household, verified Auth address, email configured. Limit in the Admin-only doc `households/{hid}/emailTests/{uid}` (`sent[]`, `lastAttempt`) under a transaction; a failed send gives back its daily slot but keeps the minute's wait. Address never stored or logged.
    - `web/src/household/testEmail.ts` and the "Your alerts" panel: "Send a test email" with Sending…, a "Send again in N s" countdown, quiet notes for limits and setup, alerts only for real failures. The Firebase SDK appends " [status]" to HttpsError messages; the client reads the first word (found in the browser, fixed test-first).
    - `firestore.rules` (comments only: `emailTests` default deny) and a rules test; `docs/firebase.md` row.
  - **Impeccable:** critique 24/36 (dual-agent); the owner chose all four fixes: 44 px button, muted (not red) limit and setup text, countdown and disable after the daily limit, sent line names the subject and the spam folder (email-off replaces the hint and hides the button).
  - **Final review:** fresh reviewer, ready to merge, no Critical or Important. Deferred minors:
    - a stalled Gmail (SMTP timeouts up to ~50 s) passes the 30 s client timeout and shows the offline message;
    - a failed send has no countdown (the next tap gets "too soon");
    - a member removed mid-screen sees "Try again in a minute";
    - the reason travels in the HttpsError message, not `details.reason`;
    - no unit test that log lines omit the address (the emulator test checks it).
  - **Tests:**
    - `cd functions && npm test`: 136 passed.
    - `npm run test:emulator`: 137 passed.
    - `cd web && npm test`: 2793 passed, 1 expected fail; `npx tsc -b` clean.
    - `npm run test:rules`: 188 passed.
  - **Hosted:**
    - `functions:sendTestEmail` deployed from the branch (owner approved); Hosting deployed from master `4f0ccd2`, live bundle has the button.
    - The owner tapped it on the live People page: log 17:34:53Z `email-test` `result: sent` (App Check and auth VALID, no address in the log); the owner confirmed the email arrived.
  - **Incident:** while setting up the critique, the local functions emulator read the real `SMTP_USER` / `SMTP_APP_PASSWORD` from Secret Manager (empty `.secret.local` values count as unset), and two real test emails went from the alerts Gmail to a made-up `example.com` address (expect bounces). Safe local override: `functions/.secret.local` with `SMTP_USER=emulator-off` and a whitespace-only password, never committed.
