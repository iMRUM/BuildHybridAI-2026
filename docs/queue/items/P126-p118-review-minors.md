# P126 — P118 review minors

Status lives in the index (`../README.md`), not here.

## Why

P118's final review (2026-11-30) passed "Send a test email" but left five small points. None blocks the submission; the owner queued them as deferred.

## Sources

- `docs/queue/items/P118-send-a-test-email-impeccable.md` (Log, 2026-11-30, deferred minors)
- `functions/src/testEmail.ts` (gates, `toTestEmailHttpsError`, logs), `functions/src/index.ts` (`mailer()` SMTP timeouts 15 + 15 + 20 s)
- `web/src/household/testEmail.ts` (30 s call timeout, `testEmailOutcome`), `web/src/ui/household/HouseholdScreen.tsx` ("Your alerts" test email states)

## Decided

- A stalled Gmail must not say "Check your connection": raise the client timeout above the server's SMTP timeouts (about 60 s), or map `deadline-exceeded` to `failed`.
- A failed send also starts the 60 s "Send again in N s" countdown.
- `not-member` gets its own message instead of "Try again in a minute".
- The server also returns the reason in `details.reason`; the client prefers it over the message text.
- A unit test asserts the `email-test` log lines carry no address.

## Open question

None.

## Done when

- All five points are in, each with a test that failed first.
- `cd functions && npm test`, `npm run test:emulator` and `cd web && npm test` pass.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-30: added from P118's final review (owner: queue as deferred).
