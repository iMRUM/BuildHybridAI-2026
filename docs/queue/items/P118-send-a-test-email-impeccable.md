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
