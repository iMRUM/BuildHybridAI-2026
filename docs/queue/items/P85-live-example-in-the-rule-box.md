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
