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
- 2026-11-22: done. Owner picked "drop the size check" for the open question. `firestore.rules` `isValidEvent` now accepts `escalationRecipients` as absent, null or any map (the `size() <= 50` check is gone; clients still cannot create or change the field). `fromRecipients` in `web/src/ui/alerts/escalation.ts` orders backups by display name (case-insensitive, uid tie-break, unnamed last). Tests: new rules test "lets members acknowledge an event whose escalationRecipients has more than 50 entries (P64)" (60 entries, primary and secondary ack) and unit test "lists names alphabetically, not in uid order (P64)", both watched fail then pass. `npm --prefix functions test` 88/88, `npm --prefix functions run test:emulator` 89/89, `npm --prefix web test` 1539 passed + 1 expected fail, `npm --prefix web run test:rules` 165/165, `npm --prefix web run build` ok. Fresh reviewer (opus): no critical or important findings; deferred minors: no explicit `escalationRecipients: null` rules test, `localeCompare` uses the runtime locale. Rules deploy to `hearthguard-2026` runs after the merge into master (functions unchanged). Spec `docs/superpowers/specs/2026-11-22-p64-escalation-recipients-cap-and-order-design.md`, plan `docs/superpowers/plans/2026-11-22-p64-escalation-recipients-cap-and-order.md`. Session `1666e691-6dce-42c6-9f1b-aed1466dce9b`.
