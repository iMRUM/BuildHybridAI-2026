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

### 2026-11-18: built and deployed; live check pending

- Spec: `docs/superpowers/specs/2026-11-18-p13-escalation-and-second-contact-design.md`. Plan: `docs/superpowers/plans/2026-11-18-p13-escalation-and-second-contact.md`.
- All 8 code tasks done, reviewed per task and as a whole branch (final fix wave clean).
- Tests at 8837b60: functions unit 77/77, functions emulator 70/70, web 590/590, rules 103/103; functions and web builds pass.
- Deployed to hearthguard-2026: functions (7 new + onEventWritten), Firestore rules and indexes, hosting. Remote Config and Storage not deployed. The escalation index is READY. A manually triggered `escalateSweep` ran cleanly at 2026-11-18T20:04Z (0 events, 0 errors).
- **Not done yet:** the *Done when* live check with the owner's second Google account (invite → accept → backup push about 60 s after an unacknowledged fire with the hub closed; "Seen it" within 60 s prevents it). The status stays `todo` until that passes; then run `/pick done P13`.
- Session: resume with `claude --resume 8249511f-9252-4841-ba33-8c4d23e06ab8`.
