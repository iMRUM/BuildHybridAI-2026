# P61 — Say when the first alert reached no phone

Status lives in the index (`../README.md`), not here.

## Why

The primary push has the blind spot P52 fixed for escalation: `notifyEvent` stamps `notifiedAt` even when no primary device holds a push token (`no-devices`). Nothing tells the owner their phone never got the alert, so a fire can be "alerted" with nobody notified.

## Sources

- `functions/src/notify.ts` (`KINDS.primary`, `markSent`, `no-devices`)
- `web/src/ui/alerts` (alert detail and feed), `web/src/ui/hub` (where the hub could warn)
- `docs/queue/items/P52-say-when-escalation-reached-nobody.md` (the pattern: a result field next to the stamp)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.4

## Decided

- Same shape as P52: keep `notifiedAt` as the handled marker, record the outcome next to it.
- Owner approved queueing this (2026-11-22, Claude's recommendation).

## Open question

Where should "no phone got this alert" show: on the hub (which is in the room and on screen), on the alert detail, or both, and with what copy?

## Done when

- A primary push that reaches no device is recorded as such in Firestore, and the trigger does not resend it.
- The chosen screen says no phone got the alert; tested.
- `functions` tests, `cd web && npm test`, `npm run test:rules` and `npm run build` pass; deployed with `hosted:firebase`.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-22: added by `/superbrainstorming` extend mode from P52's final review. Owner approved queueing it.
