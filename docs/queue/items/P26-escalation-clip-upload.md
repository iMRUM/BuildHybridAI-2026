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

### 2026-11-20 — done

- **Spec:** `docs/superpowers/specs/2026-11-20-p26-escalation-clip-upload-design.md` (amended after the final review). **Plan:** `docs/superpowers/plans/2026-11-20-p26-escalation-clip-upload.md`.
- **Changed:**
  - `web/src/inference/router/clipRecorder.ts` (new): one MediaRecorder per source records 5 s of WebM at 1 Mbps. It reuses a recording only while it is still running. An unclaimed recording is dropped after 30 s; nothing is encoded while idle.
  - Router: visual rules start recording when the on-device check (or cloud vision) matches an `escalate` rule. Audio `escalate` rules start on the sound, for sources with video. The event takes the recording when it is written, and uploads it only once it is confirmed or fails open, never when dismissed. A missing recording is logged as a skipped `clip` decision.
  - `web/src/alerts/clips.ts` (new): `uploadEventClip` sets `clipPath`. The client also refuses clips of 5 MB or more.
  - `storage.rules`: `clip.webm` is allowed only for `escalate` events, primary only, once, `video/webm*`, under 5 MB. This is stricter than snapshots, which push events may also upload.
  - Hub strip: "N video clips left the home" (`videoClipsUploaded`), plus a details row.
  - Alert detail: a looping, muted video with controls, the snapshot as its poster, and uploading/expired states.
- **Tests:** `cd web && npm test`: 840 passed (78 files). `npm run test:rules`: 138 passed (7 files). `npm run build`: OK.
- **Live (hearthguard-2026; storage rules + hosting deployed from this branch):**
  - A video-file source playing `assets/demo/fire-unattended.mp4` raised Unattended fire event `d6RzjL5zCjKHuGaLJsEk` at 12:46 UTC: confirmed, `unattended: true`, `clipPath` set. The `clip.webm` is 731,114 bytes, 5.37 s, 796×448.
  - It plays and loops in the alert detail on desktop Chrome and on the **Pixel 7a** (Android Chrome, checked over adb + CDP: readyState 4, looping, no error).
  - The push-only "Fire or smoke (people present)" events `4yNiazp8NnWfA8k2xwrV` and `xzF3TzgV700AIGSsHYXE` have `clipPath: null`.
- **Review:** a fresh opus reviewer found 0 Critical, 3 Important (all fixed RED→GREEN) and 4 Minor (deferred, listed in the knowledge log).
- **Session:** `claude --resume 658c10dd-c7b7-4b6c-bccb-41becda83be4`.
