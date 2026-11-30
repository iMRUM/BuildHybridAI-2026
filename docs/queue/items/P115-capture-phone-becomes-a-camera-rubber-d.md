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

- Claude records the Android part in the emulator too (amended 2026-11-30). The emulator's camera shows the owner's rubber-duck clip `rubber_duck_demo.mp4`.
- Claude records the hub screen (Playwright or ffmpeg x11grab, with app audio), and the narration is an AI voice: Claude writes the timed transcript and renders it with Gemini TTS (`tools/clipgen` `tts` kind, `gemini-3.8-flash-lite-tts`, one prebuilt voice for the whole video), then lines it up with the take.
- The new rule is the rubber duck, chosen from the live caption suggestion. If the suggestion does not name it, type it, or use a trivial condition such as "a person in a black shirt".
- Outputs: `video/transcripts/P115.md` (timed narration and shot list), raw takes in `video/takes/P115/` (large media gitignored).
- Filmed on P114's wording. No real names or emails on screen.

## Open question

How is the emulator's camera fed the rubber-duck video (virtual webcam via v4l2loopback, or the emulator's virtual scene), and how does the phone join (QR/invite link in the emulator's Chrome)?

## Done when

- The duck rule fires locally on the owner's clip (checked first; if it does not, stop and report before any filming).
- The emulator joins the hub as a camera, fed the owner's rubber-duck clip.
- One clean take: the phone joins, the new-rule box shows a live suggestion, the rule is saved, and it fires on the duck.
- The transcript exists with per-shot timings, and the AI voice track is rendered and lined up with the take.
- The take is the clip P19 uses for its "add your phone as a camera" showcase.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.
- 2026-11-30: added by `/superbrainstorming`. Owner owes the rubber-duck video.
- 2026-11-30: amended by `/superbrainstorming`: the owner has no time to record narration, so the voice is AI (Gemini TTS via `tools/clipgen`, one voice for the whole video, listed as synthetic in `assets/generated/LICENSES.md`). The owner no longer records anything for the voice track.
- 2026-11-30: amended by `/add` (owner): the owner supplied the clip, `rubber_duck_demo.mp4` in the root (38 s, 1080p, silent; a duck on a floor, a hand picks it up from about 27 s). It moves to `video/takes/P115/` (gitignored). The owner has no time to film, so Claude does the whole capture, the emulator's Android part included. The first step is to check that the duck rule fires locally on this clip. The finished take is the clip P19 uses for its "add your phone as a camera" showcase. Owner chose to start it despite the overlap with the parked P19 in `video/`.
- 2026-11-30: done (session 50bec396-bd50-4a80-9fc1-d65f5c7c9c9b). Design `docs/superpowers/specs/2026-11-30-p115-duck-showcase-design.md`; shot list `video/transcripts/P115.md`; takes in `video/takes/P115/` (gitignored: `hub_raw.mkv`, `phone_raw.mkv`, review cut `showcase1.mp4`, 2:13, 1080p).
  - Gate: throwaway harness run (cloud, prompt v5, gemini-3.5-flash-lite), rule "A rubber duck is on the floor": 4/4 duck windows matched (0.99-1.0), 3/3 non-duck clips quiet, $0.0103. Spike reverted.
  - Take: on master after P129 (merged into this branch), run locally against the emulators (auth, Firestore, storage) with real AI Logic calls. A phone-sized Chrome (owner's choice after the emulator camera proved flaky) used the clip as its camera, joined as "Duck cam" in the Hallway; the rule was typed (P85's live suggestion needs Nano), drafted in the cloud, saved at 6:59 raw, and fired at 7:12 raw ("Checked in the cloud").
  - Changed from *Done when*, with the owner: no Android emulator (its v4l2loopback camera swapped colours, cropped, garbled on format changes and lost the picture on rotation); cloud checks, not Nano (Chrome 158 reported Nano unavailable, then downloading with no bytes; turning on the on-device flags made Chrome delete the old 4 GB model in P19's hub profile); local build, not hosted; the AI voice moved to P132; P19 was dropped, so P131 decides whether to reuse this take.
  - App nits seen: the rule draft card says "On this laptop" while the hub checks in the cloud; a hosted Sunday "Person fallen" alarm in the owner's household could not be acknowledged from P19's hub profile (`Missing or insufficient permissions`).

