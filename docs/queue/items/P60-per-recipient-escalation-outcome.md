# P60 — Per-recipient escalation outcome

Status lives in the index (`../README.md`), not here.

## Why

P52's `escalationResult` is household-wide: when one of two backups had alerts on and got the push, the result is `sent` and the alert detail reads "Sent to your backup contacts", though the other never got it. A caregiver may assume both were told.

## Sources

- `functions/src/notify.ts` (`notifyEvent` device collection and `markSent`; `abandonEscalation`)
- `web/src/ui/alerts/escalation.ts`, `web/src/ui/alerts/Countdown.tsx`
- `firestore.rules` (event shape: `escalationResult`)
- `docs/queue/items/P52-say-when-escalation-reached-nobody.md` Log (deferred minors)

## Decided

- The sweep must still not resend; `escalatedAt` stays the handled marker.
- Fold in P52's deferred minors: `abandonEscalation` should not write `failed` on an event that was acked meanwhile (add `ack == null` to its guard, with a test); a test for `failed` with no backups → "No backup contact yet"; the `notifyEvent` docstring names the stamp field per kind.
- Owner approved queueing this (2026-11-22).

## Open question

Store which members were reached (uids on the event) or only counts, and what does the alert detail say ("Sent to Dana. Couldn't reach Sam.")?

## Done when

- With two backups and one reachable, the alert detail names who got it and who didn't; tested.
- P52's deferred minors above are fixed with tests.
- `functions` tests (unit and emulator), `cd web && npm test`, `npm run test:rules` and `npm run build` pass; deployed with `hosted:firebase`.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-22: added by `/superbrainstorming` extend mode from P52's final review. Owner approved queueing it.
