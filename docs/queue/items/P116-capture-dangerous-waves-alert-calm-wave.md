# P116 — Capture: dangerous waves alert, calm waves quiet

Status lives in the index (`../README.md`), not here.

## Why

Second showcase of the new demo video (spec §12): a place beyond the home, and one rule that tells danger from calm. P87's waves pair shows "Dangerous waves" alerting while "Calm waves" stays quiet.

## Sources

- Spec `docs/superpowers/specs/2026-11-17-hearthguard-design.md` §12 (showcase 2)
- `web/src/demo/` (picker cards, waves pair); P87 and P53 in `../knowledge-log.md`
- P19's parked spec on its branch (recording plan, edit tooling in `video/`)

## Decided

- Claude records the hub screen through Try the demo → pick the two waves cards → Start; the narration is an AI voice: Claude writes the timed transcript and renders it with Gemini TTS (`tools/clipgen` `tts` kind, `gemini-3.8-flash-lite-tts`, one prebuilt voice for the whole video), then lines it up with the take.
- Outputs: `video/transcripts/P116.md`, raw takes in `video/takes/P116/` (large media gitignored).
- Filmed on P114's wording.

## Open question

Does the take show the rule's sentence and the cloud check (where each decision ran), and how long does it wait for the alert?

## Done when

- One clean take: Dangerous waves alerts and Calm waves stays quiet under the same rule, readable at 1080p.
- The transcript exists with per-shot timings, and the AI voice track is rendered and lined up with the take.

## Log

Append-only, newest last. Dated entries: spec and plan paths, verified results,
amendments, "premise wrong" corrections.
- 2026-11-30: added by `/superbrainstorming`.
- 2026-11-30: amended by `/superbrainstorming`: the owner has no time to record narration, so the voice is AI (Gemini TTS via `tools/clipgen`, one voice for the whole video, listed as synthetic in `assets/generated/LICENSES.md`). The owner no longer records anything for the voice track.
- 2026-11-30: dropped by `/add` (owner): superseded by P131, which records all three takes on the submission build.
