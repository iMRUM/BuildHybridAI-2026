# P85 — Live example in the rule box

Status lives in the index (`../README.md`), not here.

## Why

The "What should Hearthguard watch for?" box in the new-rule editor always shows the same example, "Tell me if the dog gets on the sofa…". The owner (2026-11-29) wants it to show a short description of what one of the cameras sees right now, refreshing every 6 seconds. The box would show that the hub is watching your actual home, suggest a rule you might want, and make a good moment for the demo video (P19).

## Sources

- `web/src/ui/hub/rules/CustomEditor.tsx` (the `rule-describe` textarea and its placeholder) and `CustomEditor.test.tsx`
- `web/src/inference/router` (on-device Nano calls and their scheduling against the safety checks)
- Design spec §5 (escalation steps, on-device limits) and the privacy constraint in the queue README

## Decided

- The example comes from on-device Nano, so no frames leave the home. If Nano isn't available, the box keeps the current fixed example.
- It refreshes every 6 seconds only while the new-rule box is open and empty, and it stops when the user starts typing.
- Placed before P19 so it can appear in the video.

## Open question

Should it describe a scene ("A mug on the kitchen counter") or phrase it as a rule you could write ("Tell me if the mug is left on the counter")? Which camera should it use, and how do we keep the 6-second refresh from slowing down the safety checks?

## Done when

- In the demo and in a signed-in household with a live camera, the example changes about every 6 seconds to match what the camera shows.
- It falls back to the fixed example when Nano is unavailable, and it never sends anything to the cloud.
- The `web/` tests pass, and it has been checked in Chrome on the hosted demo.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.

- 2026-11-29: added via /add from an owner request.
- 2026-11-29: done. Spec `docs/superpowers/specs/2026-11-29-p85-live-example-in-the-rule-box-design.md`, plan `docs/superpowers/plans/2026-11-29-p85-live-example-in-the-rule-box.md`.
  - **What changed:**
    - The router has `describeScene()`. It runs one on-device Nano call (`ONLY_ON_DEVICE`, own `{scene}` schema, `scenePrompt.ts`) on a frame grabbed now from the next video camera, round robin (`triggers/grabFrame.ts`, moved from `useRuleTest`). It falls back to the camera's newest pipeline frame.
    - It never runs in cloud-vision or paused mode, and it records, writes and uploads nothing.
    - On a busy hub it gets a fair turn (owner, 2026-11-29): it waits for the running check, then goes before queued frames, so a safety frame waits at most one scene call. A waiting scene gives up after 15 s or on stop. A timed-out scene call blocks the next scene until Nano answers.
    - The new-rule box asks every 6 s while it is open and empty (`useLiveExample`), and stops when the user types. It shows the scene alone, capitalised, with no camera name (owner, mid-run). It falls back to "Tell me if the dog gets on the sofa…".
  - **Tests:** `cd web && npm test` → 165 files, 2136 passed, 1 expected fail. `tsc -b` is clean.
  - **Hosted check** (Hosting deployed from this branch with the owner's OK, last at 76ad401):
    - Signed-in lab household, laptop webcam: the example changed about every 7 s to match the camera ("A man drinking from a glass of liquid.").
    - Guest demo, 4 clip cameras with 4 camera rules on: the example changed every 8–10 s and followed the clips ("Burning Christmas tree with decorative candle on stand."). Checks ran at 0.33/s with the box closed and 0.27/s with it open. No failed checks.
    - A locked-out tab (hub running in another tab) kept the fixed example.
  - **Reviews:** a fresh whole-branch review gave "With fixes". The timed-out-call overlap and the acronym casing were fixed test-first, and the casing was later superseded by the no-prefix change. A second fresh review covered the grab and fair-turn delta ("With fixes"). Its Important finding, that a grab could reopen an ended camera behind its pipeline, now has a live-status guard and the test "never grabs (reopens) a camera that is not live" (RED→GREEN). Its minors are deferred: a theoretical back-to-back scene turn with a second caller, no abort when the box closes, a dead cache with grabs, no retry on another camera after a failed grab, queue depth not updated in the scene branch, and test gaps (slot recovery after give-up, grab timeout, mode change while waiting).
  - **Not reproduced:** once, right after the owner closed two hub tabs, Nano stopped answering tab-wide (scene and safety checks failed) until a reload. It did not recur in 4 later runs (about 8 min in total, 0 failed checks).
  - **Not a bug:** the guest demo had every rule off when reopened ("0 on, 9 off"); the owner had switched them off by hand. I turned 4 camera rules back on for the busy-hub check.
  - Session: `claude --resume d9dff0d0-c46c-43e6-8365-28f4097c1729`.
