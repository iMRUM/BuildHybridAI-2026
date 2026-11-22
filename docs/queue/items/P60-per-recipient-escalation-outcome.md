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
- 2026-11-22: done. Spec `docs/superpowers/specs/2026-11-22-p60-per-recipient-escalation-design.md`, plan `docs/superpowers/plans/2026-11-22-p60-per-recipient-escalation.md`.
  - **Backend:** the escalation push now writes `escalationRecipients: {uid: "sent" | "no-devices" | "failed"}` in the same batch as `escalatedAt` and `escalationResult`. The helper is the pure `recipientResults`. A person counts as `sent` if any of their phones got it. `escalatedAt` stays the handled marker, so the sweep never resends. The primary push and `abandonEscalation` write no map.
  - **Rules:** `escalationRecipients` is Cloud Functions only and absent at create: null, or a map with at most 50 entries. Members can still acknowledge an event that carries it.
  - **Alert detail:** it names who got it and who didn't, e.g. "Sent to Dana at 5:03 PM. Couldn't reach Sam. Alerts aren't turned on on their phone." When everyone was reached: "Sent to Dana and Sam at …". A contact with no name reads "a backup contact". A backup contact sees their own outcome, and one who wasn't tried (added later) sees no line. Events from before P60 read as before.
  - **P52 minors:** `abandonEscalation` no longer writes `failed` on an acknowledged event (tested). Added a test that `failed` with no backups shows "No backup contact yet". The `notifyEvent` docstring now names the fields for each kind.
  - **Tests:**
    - `npm --prefix functions test` → 88 passed
    - `npm --prefix functions run test:emulator` → 89 passed
    - `npm --prefix web test` → 130 files, 1534 passed, 1 expected fail
    - `npm --prefix web run test:rules` → 164 passed
    - `npm --prefix web run build` → built
  - **Deploy:** `firestore:rules` went to `hearthguard-2026` first, then `functions` (both "Deploy complete!"). Rules first, because the old rules would refuse acks on events carrying the new map. Hosting was not deployed from the worktree. The new wording reaches phones with the next hosting deploy of master.
  - **Execution:** inline (executing-plans); final whole-branch review by a fresh reviewer (opus). The reviewer's Minor "backup not tried is told it came to them" was re-graded Important and fixed test-first.
  - **Rulings:** kept `backupNames` alongside `nameOf`; `unreached` gained `count` (copy unchanged); deploy rules before functions.
  - **Deferred minors:** the rules' `size() <= 50` cap would block acks if a household ever had more than 50 backups (no member cap exists); names are listed in uid order, not name order.
