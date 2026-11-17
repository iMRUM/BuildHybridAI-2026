# P10 — Push alerts and alerts view

Status lives in the index (`../README.md`), not here.

## Why

The caregiver's side of the product. An alert that never reaches a phone does not save a house.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.4 (push, acknowledgement, snapshot rule, retention)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.5 (alerts mode)

## Decided

- A Cloud Function triggered when an event is created sends FCM web push to primary members.
- Snapshots are uploaded only for rules with a push action or for escalated events; they are deleted after 7 days.

## Open question

Does web push work reliably on the Pixel 7a from an installed web app? What does the alert screen contain?

## Done when

- A test event produces a push notification on the Pixel 7a within a few seconds.
- The installable alerts view lists events with snapshot and alert text; Seen it and False alarm update the event.
- Storage rules and the 7-day cleanup are in place; a sound-only event uploads no snapshot (verified).

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.
