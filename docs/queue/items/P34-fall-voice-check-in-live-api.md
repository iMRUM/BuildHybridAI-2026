# P34 — Fall voice check-in (Live API)

Status lives in the index (`../README.md`), not here.

## Why

A fall alert alone tells a caregiver something happened but not whether the person is OK. A spoken check-in on the device that saw the fall answers that in 15 s, and escalates at once when nobody answers. It is the most specific Potential Impact story we can add, and it uses the Live API that the organizers highlight.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §10.1 (fall voice check-in)
- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.4 (escalation, acknowledgement)
- `web/src/inference/router/` (where `person-fallen` is cloud-confirmed)
- `functions/` (the escalation sweep, from P13)
- Firebase AI Logic docs: Live API for web (`gemini-3.1-flash-live-preview`, billing not required)

## Decided

- Owner, 2026-11-21: alert now, the check-in refines. Primary contacts are pushed at once. "I'm fine" resolves the event and cancels escalation; silence or "help" escalates to secondary immediately.
- Live API runs in the cloud only; the session opens only after a confirmed fall.

## Open question

Which device runs the session when the fall is seen by a phone node (the node itself, or the hub through the node's audio)? How is the answer classified (Live API function calling, or a transcript check)? How does an immediate escalation reach the Functions sweep?

## Done when

- On the hub camera and on the Pixel 7a node, a confirmed fall makes that device speak the check-in and listen.
- "I'm fine" sets the event outcome to `ok` and no secondary push follows. Silence for 15 s, or "help", pushes secondary contacts within 10 s, without waiting 60 s.
- The alert view shows the outcome and a one-line transcript.
- Tests cover the three outcomes, and it is verified on the hosted app with the emulators or the real project.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-21: added by `/superbrainstorming` after a review of the Devpost site (spec §10).
