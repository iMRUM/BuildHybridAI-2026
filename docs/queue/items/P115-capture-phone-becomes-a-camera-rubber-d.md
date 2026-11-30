# P115 — Capture: phone becomes a camera, rubber-duck rule

Status lives in the index (`../README.md`), not here.

## Why

First showcase of the new demo video (spec §12): any phone becomes a camera, and you tell it what to watch for in plain words. The rule comes from the live caption suggestion (P85), so the viewer sees on-device Nano describe the scene and the rule fire.

## Sources

- Spec `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §12 (showcase 1), §5 (camera nodes, rules)
- `web/src/ui/hub/rules/useLiveExample.ts` (P85 live caption suggestion), `web/src/ui/hub/rules/CustomEditor.tsx`
- Android emulator AVD `Pixel_9_API_35` (`~/.android/avd/`)
- P19's parked spec on its branch: `.worktrees/P19/docs/superpowers/specs/2026-11-29-p19-demo-video-design.md` (recording plan, Remotion edit in `video/`)

## Decided

- The owner records the Android part in the emulator. The emulator's camera shows the owner's rubber-duck video (the owner supplies the clip).
- Claude records the hub screen (Playwright or ffmpeg x11grab, with app audio), and the narration is an AI voice: Claude writes the timed transcript and renders it with Gemini TTS (`tools/clipgen` `tts` kind, `gemini-3.8-flash-lite-tts`, one prebuilt voice for the whole video), then lines it up with the take.
- The new rule is the rubber duck, chosen from the live caption suggestion. If the suggestion does not name it, type it, or use a trivial condition such as "a person in a black shirt".
- Outputs: `video/transcripts/P115.md` (timed narration and shot list), raw takes in `video/takes/P115/` (large media gitignored).
- Filmed on P114's wording. No real names or emails on screen.

## Open question

How is the emulator's camera fed the rubber-duck video (virtual webcam via v4l2loopback, or the emulator's virtual scene), and how does the phone join (QR/invite link in the emulator's Chrome)?

## Done when

- The owner has the rubber-duck clip in place and the emulator joins the hub as a camera.
- One clean take: the phone joins, the new-rule box shows a live suggestion, the rule is saved, and it fires on the duck.
- The transcript exists with per-shot timings, and the AI voice track is rendered and lined up with the take.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.
- 2026-11-30: added by `/superbrainstorming`. Owner owes the rubber-duck video.
- 2026-11-30: amended by `/superbrainstorming`: the owner has no time to record narration, so the voice is AI (Gemini TTS via `tools/clipgen`, one voice for the whole video, listed as synthetic in `assets/generated/LICENSES.md`). The owner no longer records anything for the voice track.
