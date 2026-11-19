# P26 — Escalation clip upload

Status lives in the index (`../README.md`), not here.

## Why

Spec §5.4 says escalated events also upload the short clip. P13 shipped escalation with the snapshot only (P24). A backup contact deciding whether to act sees a single frame, not a few seconds of what happened.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.4 (escalated events upload the short clip, 7-day retention)
- `docs/superpowers/specs/2026-11-18-p13-escalation-and-second-contact-design.md` (non-goal: clip, recorded as new work)
- `docs/queue/knowledge-log.md`, entries "P10 push alerts and alerts view" (Storage rules, `clip.webm`) and "P24 hub uploads event snapshots"
- `web/src/alerts/snapshots.ts`, `storage.rules`, `web/src/inference/router/`

## Decided

- The clip is about 5 s of video, uploaded as `households/{hid}/events/{eventId}/clip.webm` and referenced by the event's `clipPath`. It is uploaded only for events with an `escalate` action (privacy promise). It counts in "frames that left the home".

## Open question

Should the hub keep a rolling buffer per source, so the clip includes the seconds before the trigger, or record forward from the trigger? How does the alert detail screen play it, and what is the size cap?

## Done when

- An unattended-fire event on the hub uploads `clip.webm`. Storage rules allow it only for push/escalate events, once, under the size cap.
- The alert detail screen on the Pixel plays the clip.
- Sound-only and push-only rules upload no clip.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.
