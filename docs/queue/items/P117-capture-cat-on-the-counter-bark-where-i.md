# P117 — Capture: cat on the counter, bark where it was seen

Status lives in the index (`../README.md`), not here.

## Why

Third showcase of the new demo video (spec §12): the owner's own story, a rule that acts. The bark plays on the device that saw the cat.

## Sources

- Spec `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §12 (showcase 3), §5 (rule actions: sound on the detecting device)
- `web/src/demo/` (cat card), `assets/sounds/bark.mp3`; P19's parked spec (cat clip that leaves the counter, audio capture from the PulseAudio monitor)

## Decided

- Claude records the hub screen with app audio (the bark); the narration is an AI voice: Claude writes the timed transcript and renders it with Gemini TTS (`tools/clipgen` `tts` kind, `gemini-3.8-flash-lite-tts`, one prebuilt voice for the whole video), then lines it up with the take.
- Outputs: `video/transcripts/P117.md`, raw takes in `video/takes/P117/` (large media gitignored).
- The narration says the bark plays; it does not claim the bark made the cat leave unless the footage shows it.
- Filmed on P114's wording.

## Open question

Demo cat card or the rule written live ("When the cat is on the kitchen counter, bark"), and which cat clip?

## Done when

- One clean take: the cat on the counter is detected, the rule chip lights, and the bark is heard.
- The transcript exists with per-shot timings, and the AI voice track is rendered and lined up with the take.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.
- 2026-11-30: added by `/superbrainstorming`.
- 2026-11-30: amended by `/superbrainstorming`: the owner has no time to record narration, so the voice is AI (Gemini TTS via `tools/clipgen`, one voice for the whole video, listed as synthetic in `assets/generated/LICENSES.md`). The owner no longer records anything for the voice track.
- 2026-11-30: dropped by `/add` (owner): superseded by P131, which records all three takes on the submission build.
