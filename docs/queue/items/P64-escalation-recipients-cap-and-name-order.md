# P64 — Escalation recipients: cap and name order

Status lives in the index (`../README.md`), not here.

## Why

P60's final review left two minors:
- **The 50-entry cap can block acks.** `firestore.rules` caps `escalationRecipients` at `size() <= 50`, but nothing caps members: `functions/src/members.ts` only caps open invites at `MAX_OPEN_INVITES = 5`. The backend (Admin SDK) would write a bigger map, and then every member ack fails `isValidEvent`, so nobody could ever acknowledge that alert.
- **Names come out in an arbitrary order.** The alert detail lists names in uid order (`fromRecipients` sorts `Object.keys`), which looks arbitrary ("Sam and Dana").

## Sources

- `firestore.rules` (`isValidEvent`, `escalationRecipients`)
- `functions/src/members.ts` (`acceptInvite`, `MAX_OPEN_INVITES`), `functions/src/notify.ts` (`recipientResults`)
- `web/src/ui/alerts/escalation.ts` (`fromRecipients`, `joinNames`)
- `docs/queue/items/P60-per-recipient-escalation-outcome.md` Log (deferred minors)

## Decided

- An ack must never be blocked by a backend-written field.
- Names are listed alphabetically by display name; unnamed ones go last, as `joinNames` already does.
- Owner approved queueing this (2026-11-22, "go ahead with your recommendations").

## Open question

Which fix for the cap?
- Cap household members when an invite is accepted.
- Have the backend stop at 50 entries.
- Drop the size check, since only Cloud Functions write the field.

## Done when

- A household with more backups than the cap can still acknowledge an escalated alert, or can't reach that state; tested in rules or functions.
- Names in the alert detail are sorted by display name; tested.
- `functions` tests (unit and emulator), `npm --prefix web test`, `npm --prefix web run test:rules` and `npm --prefix web run build` pass. Deployed with `hosted:firebase` if rules or functions changed.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-22: added by `/superbrainstorming` extend mode from P60's final review. Owner approved.
