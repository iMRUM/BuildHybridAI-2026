# P24 — Hub uploads event snapshots

Status lives in the index (`../README.md`), not here.

## Why

P10 built `uploadEventSnapshot` and the Storage rules, but nothing in the hub calls them. Real push alerts therefore show "No snapshot" on the phone. The caregiver can't see what the hub saw, which weakens both the fire story and the demo.

## Sources

- `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §5.4 (the snapshot rule)
- `docs/superpowers/specs/2026-11-18-p10-push-alerts-and-alerts-view-design.md` (write order, Storage rules)
- `web/src/alerts/snapshots.ts` (`uploadEventSnapshot`, `shouldUploadSnapshot`)
- `web/src/inference/router/firebaseRouter.ts` (where events are created)
- `docs/queue/knowledge-log.md`: the 2026-11-18 P10 entry

## Decided

- **Write order:** first `createEvent`, then `uploadEventSnapshot(deps, hid, eventId, rule.actions, jpegBlob)`. The helper sets `snapshotPath` itself.
- **Image:** the snapshot is the frame that triggered the event, as a JPEG under 2 MiB.
- **Sound-only events:** the helper and the Storage rules both refuse them. The hub must not try to work around that.
- **Failures:** an upload failure never blocks or delays the alert; the push goes out without the image.

## Open question

Which frame is the "triggering" one for each path (on-device Nano, cloud confirmation, audio-only)? Where does the router keep it until the event id exists?

## Done when

- A real hub event from a rule with a push action shows its snapshot on the Pixel alert detail.
- A sound-only event (for example, the cat → bark rule) uploads nothing. Verify there is no Storage object and `snapshotPath` is null.
- An upload failure is logged and the event and push still go through (test).

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-18: Added during P10 (new work found). The item was added in P10's branch because that session could not write to the root checkout; it reaches master with P10's merge.
- 2026-11-18: **Done.**
  - **Spec:** `docs/superpowers/specs/2026-11-18-p24-hub-uploads-event-snapshots-design.md`
  - **Plan:** `docs/superpowers/plans/2026-11-18-p24-hub-uploads-event-snapshots.md`
  - **Changed:** the router (`createRouter`) gained an optional `uploadSnapshot` dependency. It is called fire-and-forget right after `createEvent`, on every path: on-device only, on-device then cloud confirm (`pending`), cloud vision, and audio. It runs only when `shouldUploadSnapshot(rule.actions)` holds and a frame exists.
  - **Which frame:**
    - Visual events: `FrameCandidate.jpeg`, the frame that was checked.
    - Audio events (owner's choice A): the new `AudioTriggerEvent.frame`, the camera ring frame nearest the sound. It is `null` without video, or when the nearest frame is more than 6 s away (a stalled camera).
  - **Recording:**
    - Each upload is recorded as a decision of kind `snapshot`: `confirmed`/1 frame, or `error` with the reason `snapshot: …` and no retry.
    - It adds to `framesUploaded.snapshot`, which is part of "frames that left the home" (headline and Details row "Alert snapshots sent to phones").
    - Tile verdicts ignore it.
  - **Wiring:** `createFirebaseRouter` wires it to `uploadEventSnapshot`.
  - **Done when, verified:**
    1. **Pixel 7a:** a real hub event ("Fire or smoke (people present)", a lighter, on-device match 98%, cloud confirmed 99%) shows its snapshot on the alert detail. Hosting was deployed from this branch to hearthguard-2026 for the check.
    2. **Sound-only:** the emulator test "a cat → bark event uploads nothing" passes: `snapshotPath` is null and there is no Storage object.
    3. **Upload failure:** the unit tests "upload failure is logged and the event still confirms" and "a pending event's upload failure does not stop the cloud verdict" pass.
  - **Tests:**
    - `cd web && npm test`: 57 files, 499 tests passed.
    - `cd web && npm run test:rules`: 5 files, 92 tests passed. The push test was checked to fail without `uploadSnapshot`.
    - `npm run build`: OK.
  - **Final review (fresh reviewer):** no Critical or Important findings.
    - Fixed two minors with tests: the Details rows now add up, and a stalled camera no longer sends a stale frame.
    - Deferred: an injected `uploadSnapshot` that throws synchronously would skip the cloud confirm. The real helper is async.

