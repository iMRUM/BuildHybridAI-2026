# P52 — Say when escalation reached nobody

Status lives in the index (`../README.md`), not here.

## Why

`notifyEvent` stamps `escalatedAt` (through `markSent()`) even when no device could be reached: a household with no backup contact, or a backup who never enabled push. The phone's alert detail (P42) then says "Sent to Dana at 5:55 PM" when nothing arrived. In a safety app, telling the caregiver help was sent when it wasn't is the worst kind of wrong.

## Sources

- `functions/src/notify.ts` (`markSent` around line 212; the `"no-devices"` result around lines 115 and 238–240)
- `functions/src/escalate.ts` (the scheduled escalation, which keys on `escalatedAt`)
- `web/src/ui/alerts/escalation.ts` (`escalationLine`, `willEscalate`), `web/src/ui/alerts/Countdown.tsx`
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.4 (escalation)
- `docs/queue/items/P42-phone-screens-redesign.md` Log (the finding)

## Decided

- The escalation function must still not retry forever: the event stays marked as handled.
- The phone tells the truth: "Couldn't reach Dana" (or "your backup contact") when no device received it.
- Owner approved queueing this (2026-11-21).

## Open question

Record the outcome as a separate field next to `escalatedAt` (for example `escalationResult: "sent" | "no-devices"`), or stop stamping `escalatedAt` on no-devices and mark the event handled another way? And what exact copy does the alert detail show for each outcome?

## Done when

- An escalation that reaches no device is recorded as such in Firestore, and the escalation function still does not resend it every minute.
- The alert detail shows "Couldn't reach …" for that case and "Sent to … at …" only when a push went out.
- `functions` tests and `cd web && npm test` pass; `npm run build` passes; deployed with `hosted:firebase`.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-21: added by `/superbrainstorming` extend mode, from P42's final review (escalatedAt is stamped on no-devices). Owner approved queueing it.
