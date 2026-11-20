# P26 — Escalation clip upload (design)

Queue item: `docs/queue/items/P26-escalation-clip-upload.md`. Size: a small feature (one branch).

## Intent

Spec §5.4: escalated events also upload a short clip. A backup contact deciding whether to act should see a few seconds of what happened, not one frame. Today (P13/P24) escalation carries the snapshot only, and `clipPath` is always `null`.

## Goals

- An event whose rule has an `escalate` action uploads about 5 s of video as `households/{hid}/events/{eventId}/clip.webm` and sets the event's `clipPath`.
- The alert detail screen (`/alerts/<hid>/<eventId>`, on the Pixel) plays it.
- Storage rules accept the clip only for escalate events, once, under a size cap.

## Non-goals

- No continuous recording or pre-trigger rolling buffer (approach A, rejected below).
- No clip for push-only or sound-only rules.
- No change to snapshots, push or escalation functions.

## Anti-goals

- Video leaving the home for an event that the cloud dismissed. That would break the privacy promise.
- Clip work delaying the alert. The event and push must never wait on recording or upload.

## Constraints

- Chrome only. `MediaRecorder` with `video/webm` (VP8/VP9) is available on the hub and plays in Chrome on Android.
- Develop against the emulators. Deploy Storage rules + hosting to hearthguard-2026 only for the live check (`hosted:firebase`).
- Emulator tests: `getBlob` does not run in Node; use `getMetadata`. Ports come from `web/test/emulatorHosts.ts`.

## Approaches

- **A. Rolling buffer per camera.** Every camera records all the time and keeps the last ~5 s, so the clip includes the seconds before the trigger (for example, the fall itself). Rejected: constant encoding on the hub next to Nano, and cutting WebM at arbitrary points needs fiddly two-recorder splicing.
- **B. Record from the trigger (chosen; the owner said to go with the recommendation).** Recording starts when a trigger arrives on a source that an enabled escalate rule covers. It runs 5 s and is kept only if that source produces an escalate event that ends up confirmed. Nothing is encoded while idle, and nothing leaves the home for dismissed events.
- **C. Record from event creation.** Simplest, but the clip starts about 10 s late (after the Nano check and the cloud confirmation).

## Design

### Recording (hub, `web/src/inference/router/`)

- A new `ClipRecorder` module owns at most one in-flight recording per source. It records the source's `MediaStream` (`LiveSource.start()` is idempotent and returns it) with `MediaRecorder`, `mimeType: "video/webm"`, `videoBitsPerSecond: 1_000_000`, for `CLIP_MS = 5000`. Audio tracks are included when the source has them ("Someone calling for help" is an audio rule).
- **When it starts:**
  - Visual: when the on-device check (or cloud vision) matches a rule with `escalate` on the source, before the event is written. *Amended 2026-11-20 after the final review:* starting on every queued `frame-candidate` would encode every 20–30 s on idle heartbeats (Unattended fire covers all cameras), which contradicts the reason for approach B. The clip starts about 1–6 s after the trigger.
  - Audio: on each `audio-event`, if an enabled audio rule with `escalate` covers the source and the source has video.
  - If an unclaimed recording for that source is still running, it is reused, not restarted (a finished one would show an earlier moment).
- **Kept or dropped:** the event takes (claims) the recording when it is written, before any cloud call, so a slow confirmation cannot outlast it. An unclaimed recording is dropped from memory 30 s (`CLIP_KEEP_MS`) after it started. Each recording is claimed at most once. A claim with no recording is logged as a skipped `clip` decision.
- Injected into the router as a dependency (like `uploadSnapshot`), so router tests use a fake. With no recorder injected, nothing changes.

### Upload

- `web/src/alerts/clips.ts`, mirroring `snapshots.ts`: `shouldUploadClip(actions)` (true only when `escalate` is present), `clipPath(hid, eventId)`, `uploadEventClip(deps, hid, eventId, actions, blob)` (uploads with `contentType: "video/webm"`, then sets `clipPath`), and `loadClip(storage, path)`.
- **When:** only once the event is `confirmed`: right after `createEvent` for events created confirmed, after `recordCloudVerdict(..., "confirmed")`, or after `failOpenEvent` (a fail-open event is treated as confirmed, which matches how it alerts). Never for `dismissed`. Waiting for the recording to finish is fire-and-forget, like the snapshot. A failure is logged as a `clip` decision and never retried.
- **Counting:** each uploaded clip increments a new `clipsUploaded` counter, which sits next to the existing `audioClipsUploaded` and appears in the hub's "left the home" breakdown. The builder picks the wording. Clips count once each, not per frame.

### Storage rules (`storage.rules`)

- Add a second `create` branch for `file == 'clip.webm'`. Like the snapshot branch, it requires the primary, `resource == null` (once), `request.resource.contentType.matches('video/webm.*')`, and `request.resource.size < 5 * 1024 * 1024`. It also requires the event's actions to contain `{"type": "escalate"}`, which is stricter than the snapshot's push-or-escalate check. The Done-when text says "push/escalate", but the queue item's Decided section says escalate only, so we enforce escalate only.
- No Firestore rules change: `clipPath` is already in the allowed update keys and validated by `isScopedMediaPath`.
- Retention: `storage.lifecycle.json` already deletes everything under `households/` after 7 days.

### Alert detail (`web/src/ui/alerts/AlertDetail.tsx`)

- When `clipPath` is set, show `<video controls playsInline muted loop>` under the snapshot, with the snapshot as the poster. It loads through `getBlob` and an object URL, the same way as the snapshot, since the bucket's CORS already allows GET.
- When `shouldUploadClip(actions)` is true and `clipPath` is still `null` on a fresh event, show "Clip uploading…" (the same 30 s freshness rule as the snapshot). Otherwise show nothing.
- If the clip has expired, show "Clip expired".

## Verification (Done when)

1. Unit: the router starts a recording on a trigger only for sources covered by an escalate rule, uploads the clip only on confirmed or fail-open, never on dismissed, and never for push-only or sound-only rules.
2. Emulator: the Storage rules allow `clip.webm` for an escalate event as the primary, once. They refuse a second write, a push-only event, a non-member, a wrong content type, and anything 5 MB or larger.
3. Live: an unattended-fire event on the hub (lighter or demo clip) uploads `clip.webm`, and the Pixel's alert detail plays it. Deploy Storage rules + hosting to hearthguard-2026 for this check.

## Left to the builder

- The exact hook point in `pipeline` versus the router for starting recordings. The router already sees both candidates and audio events, so it is preferred there.
- Whether to stop the recorder early when the source ends.
- Counter label text.

## Chain instructions

- When the chain reaches `superpowers:finishing-a-development-branch`, run `/pick done P26` first, which closes the item and then finishes the branch.
- You are already in this item's isolated worktree (`/home/imry/Desktop/Imry/hackathons/BuildHybridAI-2026/.worktrees/P26`). Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.
