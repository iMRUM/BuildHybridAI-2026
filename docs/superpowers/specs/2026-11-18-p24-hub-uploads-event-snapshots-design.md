# P24 — Hub uploads event snapshots (short design)

Queue item: `docs/queue/items/P24-hub-uploads-event-snapshots.md`. Size: a small change.

## Intent

P10 built `uploadEventSnapshot` and the Storage rules, but the hub never calls them, so real push alerts show "No snapshot" on the phone. The caregiver should see what the hub saw: the fire on the stove, and the crib when the baby cries.

## Goals, non-goals, anti-goals

- **Goal:** every event whose rule has `push` or `escalate` gets its triggering frame in Storage, and `snapshotPath` is set on the event.
- **Goal:** the dashboard's "frames that left the home" counter includes uploaded snapshots, so its claim stays true.
- **Non-goal:** escalation clips (P13), retention changes, alerts-view UI changes.
- **Anti-goal:** delaying or blocking an alert on the upload. Uploading anything for a sound-only rule, or working around the helper or Storage rules that refuse it.

## Constraints (from the item, the README and P10)

- Write order: `createEvent`, then `uploadEventSnapshot(deps, hid, eventId, rule.actions, blob)`, which sets `snapshotPath` itself.
- A JPEG under 2 MiB. The pipeline's frames are 640 px, quality 0.8 (about 50–100 KB).
- Video leaves the home only for rules with push or escalate. The helper and `storage.rules` enforce this.

## Approaches

- **Audio events (decided by the owner, 2026-11-18): A, a camera frame from the same source.** When the mic belongs to a source that also has a camera (the laptop, a phone node), the snapshot is that camera's frame nearest the sound. Picked because "baby crying" then shows the crib, and all four built-in audio rules push. B, no image for audio events, was rejected: those alerts would stay text-only.
- **Where the frame is held (builder's call):** with the work already in flight, not in a separate per-source cache in the router. Visual paths already carry `FrameCandidate.jpeg` from the check through `write()`. Audio events get a frame captured when the pipeline emits them, because the 6 s ring would have rolled by the time the cloud classifies the clip. A router-side "last candidate frame" cache was rejected: heartbeats are 20–30 s apart, so that frame can be stale.

## Design

1. **Triggering frame per path**
   - Nano match, no cloud confirm (`confirmed` at once): `c.jpeg`, the frame Nano checked.
   - Nano match with cloud confirm (`pending`, then confirmed or dismissed): `c.jpeg`. The upload starts right after `createEvent` and runs alongside the cloud check, so it usually lands before the push. A dismissed event keeps its snapshot, because its rule asked for one. *(Builder's call: matches the P10 rules, which allow the upload once the event exists with push or escalate.)*
   - Cloud vision: `c.jpeg`, the frame the cloud judged.
   - Audio: `AudioTriggerEvent` gains `frame: Blob | null`, the ring frame nearest `at` (ties go to the earlier one). The pipeline fills it in at emit time for sources with video, and leaves it `null` otherwise. The audio write uploads it when it is non-null.
2. **Router dependency:** `RouterDeps` gains an optional `uploadSnapshot(eventId, actions, blob): Promise<string | null>`. After each `createEvent` that returns an id, the router calls it without awaiting. It skips the call when `shouldUploadSnapshot(rule.actions)` is false or there is no frame. The helper refuses those cases anyway. Checking first avoids a pointless call and a false counter bump.
3. **Failures:** a rejected upload is recorded as a `Decision` with the new kind `snapshot`, outcome `error`, and reason `snapshot: <message>`. The event and its push are untouched. Nothing is retried.
4. **Counter:**
   - A successful upload is recorded as kind `snapshot`, outcome `confirmed`, `framesSent: 1`.
   - `framesUploaded` gains `snapshot`, and `HybridStrip` sums all three.
   - The debug screen shows the new rows like any other.
5. **Wiring:** `createFirebaseRouter(hid)` passes `uploadSnapshot: (id, actions, blob) => uploadEventSnapshot({ db, storage }, hid, id, actions, blob)`.

## Tests

- Unit (router): for each visual path and the audio path, `uploadSnapshot` is called once, after `createEvent`, with that event's id and frame. It is not called for a sound-only rule, or for an audio event without a frame. A rejecting `uploadSnapshot` leaves the event written (and confirmed or fail-opened as before), and logs one `snapshot`/`error` decision. The counter counts successful uploads only.
- Unit (pipeline): an audio event from a source with video carries the ring frame nearest `at`; one without video carries `null`.
- Emulator: the router wired to the real `uploadEventSnapshot` against the Storage and Firestore emulators. A push rule ends with an object at `snapshotPath`. A cat → bark (sound-only) event ends with `snapshotPath == null` and no object.
- Live: a real hub event from a push rule shows its snapshot on the Pixel alert detail. This needs the hosted app to carry this code. P24 has no `hosted:firebase`, so the owner deploys hosting, or the check runs at the next deploy. *(To confirm at close.)*

## Left to the builder

Names, file placement, and how the fake router (`web/src/ui/hub/fakeRouter.ts`) and `routerPort` pick up the new counter field.

## Session notes (for the chain)

- When you reach `superpowers:finishing-a-development-branch`, run `/pick done P24` first, which closes the item and then finishes the branch.
- You are already in this item's isolated worktree (`.worktrees/P24`). Do not create another worktree (skip `superpowers:using-git-worktrees`).
- Turbo: once the user approves the spec, invoke `super2powers:plan-execute <spec path>` in place of `superpowers:writing-plans`.
