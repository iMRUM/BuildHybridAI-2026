# P13 — Escalation and second contact

Status lives in the index (`../README.md`), not here.

## Why

Unattended fire needs a backup person when the first one does not respond. This must keep working if the hub dies.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.4 (escalation, roles)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.6 (members by email)

## Decided

- A scheduled Cloud Function runs every minute and escalates unacknowledged critical events after 60 s (configurable) to secondary members.

## Open question

What is the invite and accept flow? Should it use a scheduled sweep or Cloud Tasks? How is a member's role edited?

## Done when

- A second Google account accepts an invite as secondary.
- A critical event left unacknowledged reaches the secondary member's device by push after about 60 s; acknowledging before then prevents it.
- This works with the hub tab closed.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.
